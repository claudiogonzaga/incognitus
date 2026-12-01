//! A confirmação de quem usa antes de assinar (opcional, desligada por padrão): Touch ID (ou a senha do Mac) no macOS,
//! Windows Hello no Windows. Bloqueia a thread até a resposta; chame fora da thread principal.

/// Há como pedir a confirmação neste computador?
pub fn disponivel() -> bool {
    imp::disponivel()
}

/// Pede a confirmação; Ok(()) se a pessoa confirmou.
pub fn confirmar(motivo: &str) -> Result<(), String> {
    imp::confirmar(motivo)
}

#[cfg(target_os = "macos")]
mod imp {
    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_foundation::{NSError, NSString};
    use objc2_local_authentication::{LAContext, LAPolicy};
    use std::sync::mpsc;

    pub fn disponivel() -> bool {
        unsafe { LAContext::new().canEvaluatePolicy_error(LAPolicy::DeviceOwnerAuthentication).is_ok() }
    }

    pub fn confirmar(motivo: &str) -> Result<(), String> {
        let (tx, rx) = mpsc::channel::<Result<(), String>>();
        let ctx = unsafe { LAContext::new() };
        let bloco = RcBlock::new(move |ok: Bool, erro: *mut NSError| {
            let r = if ok.as_bool() {
                Ok(())
            } else if erro.is_null() {
                Err("a confirmação foi recusada".to_string())
            } else {
                Err(format!("a confirmação não foi feita ({})", unsafe { (*erro).localizedDescription() }))
            };
            let _ = tx.send(r);
        });
        unsafe { ctx.evaluatePolicy_localizedReason_reply(LAPolicy::DeviceOwnerAuthentication, &NSString::from_str(motivo), &bloco) };
        rx.recv_timeout(std::time::Duration::from_secs(120)).map_err(|_| "a confirmação não respondeu".to_string())?
    }
}

#[cfg(target_os = "windows")]
mod imp {
    use windows::core::HSTRING;
    use windows::Security::Credentials::UI::{UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability};

    pub fn disponivel() -> bool {
        UserConsentVerifier::CheckAvailabilityAsync()
            .and_then(|op| op.get())
            .map(|a| a == UserConsentVerifierAvailability::Available)
            .unwrap_or(false)
    }

    pub fn confirmar(motivo: &str) -> Result<(), String> {
        let r = UserConsentVerifier::RequestVerificationAsync(&HSTRING::from(motivo))
            .and_then(|op| op.get())
            .map_err(|e| format!("o Windows Hello não respondeu ({e})"))?;
        if r == UserConsentVerificationResult::Verified { Ok(()) } else { Err("a confirmação do Windows Hello não foi feita".to_string()) }
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod imp {
    pub fn disponivel() -> bool { false }
    pub fn confirmar(_motivo: &str) -> Result<(), String> { Err("confirmação biométrica indisponível neste sistema".to_string()) }
}
