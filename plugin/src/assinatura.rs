//! Assinar (01/12/2026): o lado do sistema da assinatura digital. A montagem do PDF assinado (PAdES, política ICP-Brasil
//! AD-RB, o carimbo) é do front (modulo/assinatura.js), igual no aplicativo e na web; aqui ficam só o certificado e a
//! chave:
//!   - na configuração (uma vez), o .pfx é lido e conferido com a senha; uma cópia dele vai para a pasta de dados do app
//!     (ele continua cifrado pela própria senha) e a senha vai para o chaveiro do sistema (Keychain no Mac, Gerenciador
//!     de Credenciais no Windows). Nada disso vai a log, a arquivo em claro ou à janela;
//!   - ao assinar, o front manda os atributos assinados do CMS (bytes públicos) e recebe a assinatura RSA (PKCS#1 v1.5,
//!     SHA-256). A chave privada só existe aqui, decifrada na hora, e é guardada na memória por 2 minutos sem uso
//!     (um lote não relê o chaveiro a cada arquivo); depois, some. Os buffers da senha e da chave são zerados.
//!   - opcional (Configurações): Touch ID / Windows Hello antes de cada lote (biometria.rs).
//! Fase 2 (token A3, PKCS#11): o front já só pede `cadeia` e `assinar`; basta outra origem para a chave aqui.
use ring::signature::{KeyPair, RsaKeyPair, RSA_PKCS1_SHA256};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use zeroize::{Zeroize, Zeroizing};

pub const CONTA_SENHA: &str = "certificado-a1";
const PASTA: &str = "assinatura";
const ARQ_PFX: &str = "certificado.pfx";
const ARQ_CFG: &str = "assinatura.json";
const VIDA_DA_CHAVE: Duration = Duration::from_secs(120);
const VIDA_DA_CONFIRMACAO: Duration = Duration::from_secs(90);

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
struct Config {
    titular: String,
    emissor: String,
    valido_ate: String,
    #[serde(default)]
    biometria: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Situacao {
    configurado: bool,
    titular: String,
    emissor: String,
    valido_ate: String,
    biometria: bool,
    biometria_disponivel: bool,
    acao_rapida: Option<bool>,
}

struct Carregado {
    chave: RsaKeyPair,
    cadeia: Vec<Vec<u8>>,
    usado: Instant,
}

pub struct Assinador {
    pasta: PathBuf,
    servico: String,
    carregado: Mutex<Option<Carregado>>,
    confirmado_ate: Mutex<Option<Instant>>,
}

impl Assinador {
    pub fn novo(dados: &Path, servico: &str) -> Self {
        Assinador { pasta: dados.join(PASTA), servico: servico.to_string(), carregado: Mutex::new(None), confirmado_ate: Mutex::new(None) }
    }

    fn config(&self) -> Option<Config> {
        std::fs::read(self.pasta.join(ARQ_CFG)).ok().and_then(|b| serde_json::from_slice(&b).ok())
    }

    fn gravar_config(&self, c: &Config) -> Result<(), String> {
        std::fs::create_dir_all(&self.pasta).map_err(|e| e.to_string())?;
        std::fs::write(self.pasta.join(ARQ_CFG), serde_json::to_vec_pretty(c).unwrap()).map_err(|e| e.to_string())
    }

    pub fn situacao(&self) -> Situacao {
        let c = self.config();
        let configurado = c.is_some() && self.pasta.join(ARQ_PFX).exists();
        let c = c.unwrap_or_default();
        Situacao {
            configurado,
            titular: c.titular,
            emissor: c.emissor,
            valido_ate: c.valido_ate,
            biometria: c.biometria,
            biometria_disponivel: crate::biometria::disponivel(),
            acao_rapida: acao_rapida::instalada(),
        }
    }

    /// Lê o .pfx com a senha; se abrir e tiver chave RSA com o certificado dela, guarda a cópia e a senha.
    pub fn configurar(&self, pfx: &Path, senha: Zeroizing<String>) -> Result<Situacao, String> {
        let bytes = Zeroizing::new(std::fs::read(pfx).map_err(|e| format!("não consegui ler o certificado: {e}"))?);
        let (chave, cadeia) = abrir_pfx(&bytes, &senha)?;
        let info = info_do_certificado(&cadeia[0]);
        std::fs::create_dir_all(&self.pasta).map_err(|e| e.to_string())?;
        crate::chaveiro::guardar(&self.servico, CONTA_SENHA, &senha)?;
        let destino = self.pasta.join(ARQ_PFX);
        std::fs::write(&destino, &*bytes).map_err(|e| format!("não consegui guardar o certificado: {e}"))?;
        restringir(&destino);
        let biometria = self.config().map(|c| c.biometria).unwrap_or(false);
        self.gravar_config(&Config { titular: info.0, emissor: info.1, valido_ate: info.2, biometria })?;
        *self.carregado.lock().unwrap() = Some(Carregado { chave, cadeia, usado: Instant::now() });
        let _ = acao_rapida::instalar();
        Ok(self.situacao())
    }

    /// Esquece tudo: a cópia do .pfx, a senha no chaveiro e a chave na memória.
    pub fn esquecer(&self) -> Result<(), String> {
        *self.carregado.lock().unwrap() = None;
        *self.confirmado_ate.lock().unwrap() = None;
        crate::chaveiro::apagar(&self.servico, CONTA_SENHA)?;
        let p = self.pasta.join(ARQ_PFX);
        if let Ok(mut b) = std::fs::read(&p) {
            // sobrescreve antes de apagar (o arquivo é cifrado, mas não há por que deixá-lo no disco)
            b.zeroize();
            let _ = std::fs::write(&p, &b);
        }
        let _ = std::fs::remove_file(&p);
        let _ = std::fs::remove_file(self.pasta.join(ARQ_CFG));
        Ok(())
    }

    pub fn biometria(&self, ligar: bool) -> Result<Situacao, String> {
        let mut c = self.config().ok_or("configure o certificado primeiro")?;
        if ligar && !crate::biometria::disponivel() {
            return Err("Este computador não tem Touch ID nem Windows Hello configurado.".into());
        }
        c.biometria = ligar;
        self.gravar_config(&c)?;
        Ok(self.situacao())
    }

    /// A chave na memória (relida do .pfx e do chaveiro se passou o tempo); roda `f` com ela.
    fn com_chave<T>(&self, f: impl FnOnce(&Carregado) -> Result<T, String>) -> Result<T, String> {
        let mut g = self.carregado.lock().unwrap();
        if g.as_ref().is_some_and(|c| c.usado.elapsed() > VIDA_DA_CHAVE) {
            *g = None;
        }
        if g.is_none() {
            let senha = Zeroizing::new(
                crate::chaveiro::ler(&self.servico, CONTA_SENHA)?.ok_or("O certificado não está configurado: escolha-o de novo.")?,
            );
            let bytes = Zeroizing::new(
                std::fs::read(self.pasta.join(ARQ_PFX)).map_err(|_| "O certificado não está configurado: escolha-o de novo.".to_string())?,
            );
            let (chave, cadeia) = abrir_pfx(&bytes, &senha)?;
            *g = Some(Carregado { chave, cadeia, usado: Instant::now() });
        }
        let c = g.as_mut().unwrap();
        c.usado = Instant::now();
        f(c)
    }

    /// Antes de um lote: a confirmação (se ligada) e a chave pronta. Devolve a cadeia (DER, o signatário primeiro).
    pub fn preparar(&self) -> Result<Vec<Vec<u8>>, String> {
        let cfg = self.config().ok_or("O certificado não está configurado.")?;
        if cfg.biometria {
            let valida = self.confirmado_ate.lock().unwrap().is_some_and(|t| Instant::now() < t);
            if !valida {
                crate::biometria::confirmar(&format!("assinar documentos com o certificado de {}", cfg.titular))?;
                *self.confirmado_ate.lock().unwrap() = Some(Instant::now() + VIDA_DA_CONFIRMACAO);
            }
        }
        self.com_chave(|c| Ok(c.cadeia.clone()))
    }

    /// A assinatura RSA PKCS#1 v1.5 com SHA-256 dos bytes (os atributos assinados do CMS).
    pub fn assinar(&self, dados: &[u8]) -> Result<Vec<u8>, String> {
        if self.config().is_some_and(|c| c.biometria) && !self.confirmado_ate.lock().unwrap().is_some_and(|t| Instant::now() < t) {
            return Err("a confirmação expirou: assine de novo".into());
        }
        self.com_chave(|c| {
            let mut sig = vec![0u8; c.chave.public().modulus_len()];
            c.chave
                .sign(&RSA_PKCS1_SHA256, &ring::rand::SystemRandom::new(), dados, &mut sig)
                .map_err(|_| "a assinatura falhou".to_string())?;
            Ok(sig)
        })
    }
}

/// O .pfx aberto: a chave RSA e a cadeia, com o certificado da chave primeiro e depois os emissores, em ordem.
fn abrir_pfx(bytes: &[u8], senha: &str) -> Result<(RsaKeyPair, Vec<Vec<u8>>), String> {
    let arq = p12_keystore::Pkcs12Archive::from_pkcs12(bytes, senha).map_err(|e| {
        let t = e.to_string().to_lowercase();
        if t.contains("mac") || t.contains("password") || t.contains("decrypt") || t.contains("padding") {
            "Senha errada para este certificado.".to_string()
        } else {
            format!("Não consegui abrir o certificado ({e}).")
        }
    })?;
    let mut chave = None;
    for k in &arq.keys {
        let mut pk8 = Zeroizing::new(k.key.as_der().to_vec());
        if let Ok(par) = RsaKeyPair::from_pkcs8(&pk8) {
            chave = Some(par);
            pk8.zeroize();
            break;
        }
    }
    let chave = chave.ok_or("O certificado não tem uma chave RSA que o Incognitus saiba usar (fase 1: RSA).")?;
    // o certificado da chave: o que traz a chave pública dela
    let publica = chave.public_key().as_ref().to_vec();
    let certs: Vec<&p12_keystore::Certificate> = arq.certs.iter().map(|c| &c.cert).collect();
    let folha = certs
        .iter()
        .find(|c| c.as_der().windows(publica.len()).any(|w| w == publica.as_slice()))
        .ok_or("O certificado da chave não veio dentro do .pfx.")?;
    let mut cadeia = vec![folha.as_der().to_vec()];
    let mut atual = *folha;
    for _ in 0..8 {
        if atual.issuer() == atual.subject() {
            break;
        }
        match certs.iter().find(|c| c.subject() == atual.issuer() && c.as_der() != atual.as_der()) {
            Some(prox) => {
                cadeia.push(prox.as_der().to_vec());
                atual = prox;
            }
            None => break,
        }
    }
    Ok((chave, cadeia))
}

/// (titular sem o CPF, emissor, validade "AAAA-MM-DD") do certificado, para a janela.
fn info_do_certificado(der: &[u8]) -> (String, String, String) {
    let c = p12_keystore::Certificate::from_der(der).ok();
    let cn = |s: &str| {
        s.split(',').map(str::trim).find_map(|p| p.strip_prefix("CN=")).unwrap_or(s).to_string()
    };
    let titular = c.as_ref().map(|c| cn(c.subject())).unwrap_or_default();
    let titular = match titular.rsplit_once(':') {
        Some((nome, doc)) if doc.chars().all(|ch| ch.is_ascii_digit()) && doc.len() >= 11 => nome.trim().to_string(),
        _ => titular,
    };
    let emissor = c.as_ref().map(|c| cn(c.issuer())).unwrap_or_default();
    (titular, emissor, validade(der).unwrap_or_default())
}

/// O notAfter do certificado (DER), como "AAAA-MM-DD".
fn validade(der: &[u8]) -> Option<String> {
    fn tlv(b: &[u8], i: usize) -> Option<(u8, usize, usize)> {
        let tag = *b.get(i)?;
        let mut n = *b.get(i + 1)? as usize;
        let mut k = i + 2;
        if n & 0x80 != 0 {
            let q = n & 0x7f;
            n = 0;
            for _ in 0..q {
                n = n * 256 + *b.get(k)? as usize;
                k += 1;
            }
        }
        Some((tag, k, k + n))
    }
    let (_, ini, _) = tlv(der, 0)?; // Certificate
    let (_, mut i, fim) = tlv(der, ini)?; // TBSCertificate
    let mut campos = vec![];
    while i < fim {
        let t = tlv(der, i)?;
        campos.push(t);
        i = t.2;
    }
    let k = if campos.first()?.0 == 0xa0 { 1 } else { 0 };
    let (_, vi, _) = *campos.get(k + 3)?; // Validity
    let (_, _, f1) = tlv(der, vi)?; // notBefore
    let (tag, a, b) = tlv(der, f1)?; // notAfter
    let s = std::str::from_utf8(der.get(a..b)?).ok()?;
    let (ano, resto) = if tag == 0x17 {
        let aa: u32 = s.get(0..2)?.parse().ok()?;
        (if aa < 50 { 2000 + aa } else { 1900 + aa }, s.get(2..)?)
    } else {
        (s.get(0..4)?.parse().ok()?, s.get(4..)?)
    };
    Some(format!("{ano:04}-{}-{}", resto.get(0..2)?, resto.get(2..4)?))
}

/// O arquivo só para o dono (no Mac e no Linux; no Windows, a pasta de dados do app já é do usuário).
fn restringir(p: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o600));
    }
    #[cfg(not(unix))]
    let _ = p;
}

/// "<nome> (assinado).pdf" na mesma pasta do original, sem sobrescrever: "(assinado 2)", "(assinado 3)"…
pub fn destino(origem: &Path) -> PathBuf {
    let pasta = origem.parent().map(Path::to_path_buf).unwrap_or_default();
    let base = origem.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "documento".into());
    let mut p = pasta.join(format!("{base} (assinado).pdf"));
    let mut n = 2;
    while p.exists() {
        p = pasta.join(format!("{base} (assinado {n}).pdf"));
        n += 1;
    }
    p
}

/// A Ação Rápida do Finder ("Assinar com o Incognitus") e o item do menu de contexto do Windows. Os dois chamam o
/// executável do app com `--assinar <arquivos>`; com o app aberto, o single-instance entrega os arquivos à janela.
pub mod acao_rapida {
    #[cfg(target_os = "macos")]
    fn pasta() -> Option<std::path::PathBuf> {
        std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join("Library/Services/Assinar com o Incognitus.workflow"))
    }

    /// Some(true/false) onde há ação rápida (Mac, Windows); None nos outros.
    pub fn instalada() -> Option<bool> {
        #[cfg(target_os = "macos")]
        return Some(pasta().is_some_and(|p| p.join("Contents/document.wflow").exists()));
        #[cfg(target_os = "windows")]
        return Some(
            std::process::Command::new("reg")
                .args(["query", r"HKCU\Software\Classes\SystemFileAssociations\.pdf\shell\IncognitusAssinar\command"])
                .output()
                .is_ok_and(|o| o.status.success()),
        );
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        None
    }

    pub fn instalar() -> Result<(), String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        // só o app instalado (não o de desenvolvimento nem o do teste) registra a ação
        if std::env::var_os("SKIA_E2E").is_some() || std::env::var_os("SKIA_DADOS").is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        {
            let p = pasta().ok_or("sem a pasta pessoal")?;
            std::fs::create_dir_all(p.join("Contents")).map_err(|e| e.to_string())?;
            std::fs::write(p.join("Contents/Info.plist"), INFO_PLIST).map_err(|e| e.to_string())?;
            let cmd = format!("\"{}\" --assinar \"$@\" >/dev/null 2>&1 &", exe.display());
            std::fs::write(p.join("Contents/document.wflow"), DOCUMENTO.replace("__COMANDO__", &xml(&cmd))).map_err(|e| e.to_string())?;
            // o macOS relê os serviços
            let _ = std::process::Command::new("/System/Library/CoreServices/pbs").arg("-update").status();
            Ok(())
        }
        #[cfg(target_os = "windows")]
        {
            let chave = r"HKCU\Software\Classes\SystemFileAssociations\.pdf\shell\IncognitusAssinar";
            let e = exe.display().to_string();
            let reg = |args: &[&str]| -> Result<(), String> {
                let st = std::process::Command::new("reg").args(args).output().map_err(|e| e.to_string())?;
                if st.status.success() { Ok(()) } else { Err(String::from_utf8_lossy(&st.stderr).to_string()) }
            };
            reg(&["add", chave, "/ve", "/d", "Assinar com o Incognitus", "/f"])?;
            reg(&["add", chave, "/v", "Icon", "/d", &e, "/f"])?;
            reg(&["add", &format!(r"{chave}\command"), "/ve", "/d", &format!("\"{e}\" --assinar \"%1\""), "/f"])?;
            Ok(())
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            let _ = exe;
            Ok(())
        }
    }

    #[cfg(target_os = "macos")]
    fn xml(s: &str) -> String {
        s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
    }

    #[cfg(target_os = "macos")]
    const INFO_PLIST: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSServices</key>
	<array>
		<dict>
			<key>NSBackgroundColorName</key>
			<string>background</string>
			<key>NSIconName</key>
			<string>NSActionTemplate</string>
			<key>NSMenuItem</key>
			<dict>
				<key>default</key>
				<string>Assinar com o Incognitus</string>
			</dict>
			<key>NSMessage</key>
			<string>runWorkflowAsService</string>
			<key>NSRequiredContext</key>
			<dict>
				<key>NSApplicationIdentifier</key>
				<string>com.apple.finder</string>
			</dict>
			<key>NSSendFileTypes</key>
			<array>
				<string>com.adobe.pdf</string>
			</array>
		</dict>
	</array>
</dict>
</plist>
"#;

    #[cfg(target_os = "macos")]
    const DOCUMENTO: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>AMApplicationBuild</key>
	<string>523</string>
	<key>AMApplicationVersion</key>
	<string>2.10</string>
	<key>AMDocumentVersion</key>
	<string>2</string>
	<key>actions</key>
	<array>
		<dict>
			<key>action</key>
			<dict>
				<key>AMAccepts</key>
				<dict>
					<key>Container</key>
					<string>List</string>
					<key>Optional</key>
					<true/>
					<key>Types</key>
					<array>
						<string>com.apple.cocoa.string</string>
					</array>
				</dict>
				<key>AMActionVersion</key>
				<string>2.0.3</string>
				<key>AMApplication</key>
				<array>
					<string>Automator</string>
				</array>
				<key>AMParameterProperties</key>
				<dict>
					<key>COMMAND_STRING</key>
					<dict/>
					<key>CheckedForUserDefaultShell</key>
					<dict/>
					<key>inputMethod</key>
					<dict/>
					<key>shell</key>
					<dict/>
					<key>source</key>
					<dict/>
				</dict>
				<key>AMProvides</key>
				<dict>
					<key>Container</key>
					<string>List</string>
					<key>Types</key>
					<array>
						<string>com.apple.cocoa.string</string>
					</array>
				</dict>
				<key>ActionBundlePath</key>
				<string>/System/Library/Automator/Run Shell Script.action</string>
				<key>ActionName</key>
				<string>Run Shell Script</string>
				<key>ActionParameters</key>
				<dict>
					<key>COMMAND_STRING</key>
					<string>__COMANDO__</string>
					<key>CheckedForUserDefaultShell</key>
					<true/>
					<key>inputMethod</key>
					<integer>1</integer>
					<key>shell</key>
					<string>/bin/zsh</string>
					<key>source</key>
					<string></string>
				</dict>
				<key>BundleIdentifier</key>
				<string>com.apple.RunShellScript</string>
				<key>CFBundleVersion</key>
				<string>2.0.3</string>
				<key>CanShowSelectedItemsWhenRun</key>
				<false/>
				<key>CanShowWhenRun</key>
				<true/>
				<key>Category</key>
				<array>
					<string>AMCategoryUtilities</string>
				</array>
				<key>Class Name</key>
				<string>RunShellScriptAction</string>
				<key>InputUUID</key>
				<string>6A3C4F55-5D2B-4C8E-9C1E-3E1F2A0B7C11</string>
				<key>Keywords</key>
				<array>
					<string>Shell</string>
					<string>Script</string>
				</array>
				<key>OutputUUID</key>
				<string>2B9D1E6F-7A44-4F0B-8E3C-5D6A7B8C9D01</string>
				<key>UUID</key>
				<string>9E8F7A6B-5C4D-4E3F-8A2B-1C0D9E8F7A6B</string>
				<key>UnlocalizedApplications</key>
				<array>
					<string>Automator</string>
				</array>
				<key>arguments</key>
				<dict>
					<key>0</key>
					<dict>
						<key>default value</key>
						<integer>0</integer>
						<key>name</key>
						<string>inputMethod</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>0</string>
					</dict>
					<key>1</key>
					<dict>
						<key>default value</key>
						<string></string>
						<key>name</key>
						<string>source</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>1</string>
					</dict>
					<key>2</key>
					<dict>
						<key>default value</key>
						<false/>
						<key>name</key>
						<string>CheckedForUserDefaultShell</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>2</string>
					</dict>
					<key>3</key>
					<dict>
						<key>default value</key>
						<string></string>
						<key>name</key>
						<string>COMMAND_STRING</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>3</string>
					</dict>
					<key>4</key>
					<dict>
						<key>default value</key>
						<string>/bin/sh</string>
						<key>name</key>
						<string>shell</string>
						<key>required</key>
						<string>0</string>
						<key>type</key>
						<string>0</string>
						<key>uuid</key>
						<string>4</string>
					</dict>
				</dict>
				<key>isViewVisible</key>
				<integer>1</integer>
				<key>location</key>
				<string>309.000000:253.000000</string>
				<key>nibPath</key>
				<string>/System/Library/Automator/Run Shell Script.action/Contents/Resources/Base.lproj/main.nib</string>
			</dict>
			<key>isViewVisible</key>
			<integer>1</integer>
		</dict>
	</array>
	<key>connectors</key>
	<dict/>
	<key>workflowMetaData</key>
	<dict>
		<key>applicationBundleIDsByPath</key>
		<dict/>
		<key>applicationPaths</key>
		<array/>
		<key>inputTypeIdentifier</key>
		<string>com.apple.Automator.fileSystemObject</string>
		<key>outputTypeIdentifier</key>
		<string>com.apple.Automator.nothing</string>
		<key>presentationMode</key>
		<integer>15</integer>
		<key>processesInput</key>
		<integer>0</integer>
		<key>serviceApplicationBundleID</key>
		<string>com.apple.finder</string>
		<key>serviceApplicationPath</key>
		<string>/System/Library/CoreServices/Finder.app</string>
		<key>serviceInputTypeIdentifier</key>
		<string>com.apple.Automator.fileSystemObject</string>
		<key>serviceOutputTypeIdentifier</key>
		<string>com.apple.Automator.nothing</string>
		<key>serviceProcessesInput</key>
		<integer>0</integer>
		<key>systemImageName</key>
		<string>NSActionTemplate</string>
		<key>useAutomaticInputType</key>
		<integer>0</integer>
		<key>workflowTypeIdentifier</key>
		<string>com.apple.Automator.servicesMenu</string>
	</dict>
</dict>
</plist>
"#;
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn destino_nao_sobrescreve() {
        let d = std::env::temp_dir().join(format!("incognitus-assinar-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let o = d.join("autos.pdf");
        assert_eq!(destino(&o).file_name().unwrap(), "autos (assinado).pdf");
        std::fs::write(d.join("autos (assinado).pdf"), b"x").unwrap();
        assert_eq!(destino(&o).file_name().unwrap(), "autos (assinado 2).pdf");
        let _ = std::fs::remove_dir_all(&d);
    }

    /// O .pfx de teste (testes/assinatura/pki, gerado por gerar_pki.sh), se existir: abre, ordena a cadeia e assina.
    #[test]
    fn abre_o_pfx_de_teste() {
        let pki = Path::new(env!("CARGO_MANIFEST_DIR")).join("../testes/assinatura/pki");
        for nome in ["teste_moderno.pfx", "teste_legado.pfx"] {
            let Ok(b) = std::fs::read(pki.join(nome)) else { return };
            let (chave, cadeia) = abrir_pfx(&b, "senha123").unwrap();
            assert_eq!(cadeia.len(), 3, "{nome}: folha, intermediária e raiz");
            let (titular, emissor, ate) = info_do_certificado(&cadeia[0]);
            assert_eq!(titular, "FULANO DE TESTE DA SILVA");
            assert_eq!(emissor, "AC Intermediaria de Teste");
            assert_eq!(ate.len(), 10);
            let mut sig = vec![0u8; chave.public().modulus_len()];
            chave.sign(&RSA_PKCS1_SHA256, &ring::rand::SystemRandom::new(), b"abc", &mut sig).unwrap();
            assert!(abrir_pfx(&b, "errada").unwrap_err().contains("Senha errada"));
        }
    }
}
