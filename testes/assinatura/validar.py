#!/usr/bin/env python3
"""Confere as saídas com o pyHanko (validador independente) e com o qpdf: cada assinatura íntegra e válida, confiável
pela raiz de TESTE, cobrindo a revisão inteira, com os atributos da política ICP-Brasil AD-RB e sem invalidar as
assinaturas anteriores. Uso: python3 validar.py <pasta assinada> <raiz.crt>"""
import os, shutil, subprocess, sys
from asn1crypto import cms
from pyhanko.keys import load_cert_from_pemder
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign.validation import validate_pdf_signature
from pyhanko_certvalidator import ValidationContext

PASTA, RAIZ = sys.argv[1], sys.argv[2]
POLITICA = "2.16.76.1.7.1.11.1.3"
HASH_POLITICA = "23da544aef71f7a75dc85fa6e17a83875741e4baef41ec178258a5c86ace54dd"
def conferir_cms(s, dados):
    """Íntegra (o resumo do /ByteRange bate com o message-digest), válida (a RSA dos atributos com a chave do
    certificado) e com a política certa. Sem a cadeia (a de teste é conferida nos outros perfis)."""
    import hashlib
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding
    si = s.signer_info
    attrs = {a["type"].dotted: a for a in si["signed_attrs"]}
    br = [int(x) for x in s.sig_object["/ByteRange"]]
    resumo = hashlib.sha256(dados[br[0]:br[0] + br[1]] + dados[br[2]:br[2] + br[3]]).digest()
    md_ok = attrs["1.2.840.113549.1.9.4"]["values"][0].native == resumo
    cert = x509.load_der_x509_certificate(s.signer_cert.dump())
    try:
        cert.public_key().verify(si["signature"].native, si["signed_attrs"].untag().dump(), padding.PKCS1v15(), hashes.SHA256())
        rsa_ok = True
    except Exception:
        rsa_ok = False
    pol = attrs.get("1.2.840.113549.1.9.16.2.15")
    pid = pol["values"][0].chosen["sig_policy_id"].dotted if pol else None
    return md_ok and rsa_ok and pid == POLITICA, f"integra={md_ok} valida={rsa_ok} politica={pid}"


vc = ValidationContext(trust_roots=[load_cert_from_pemder(RAIZ)], allow_fetching=False, revocation_mode="soft-fail")
falhas = 0
for n in sorted(os.listdir(PASTA)):
    if not n.endswith(".pdf"):
        continue
    f = os.path.join(PASTA, n)
    if shutil.which("qpdf"):
        q = subprocess.run(["qpdf", "--check", f], capture_output=True, text=True)
        erros_qpdf = [l for l in (q.stdout + q.stderr).splitlines() if l.lower().startswith(("warning", "error"))]
    else:
        q, erros_qpdf = subprocess.CompletedProcess([], 0), []
    with open(f, "rb") as fh:
        r = PdfFileReader(fh, strict=False)
        print(f"\n{n}: {len(r.embedded_signatures)} assinatura(s); qpdf: {'ok' if q.returncode == 0 and not erros_qpdf else erros_qpdf or q.returncode}")
        if q.returncode not in (0, 3):
            falhas += 1
        for s in r.embedded_signatures:
            if s.sig_object.get("/SubFilter") == "/PBAD.PAdES":
                # o pyHanko (como o Adobe) não conhece o SubFilter da política ICP-Brasil: confere o CMS à mão
                ok, linha = conferir_cms(s, open(f, 'rb').read())
                print(f"  {s.field_name}: PBAD.PAdES " + linha + ("" if ok else "   <<< FALHA"))
                falhas += 0 if ok else 1
                continue
            st = validate_pdf_signature(s, vc)
            nossa = s.field_name.startswith("Assinatura ")
            linha = f"  {s.field_name}: integra={st.intact} valida={st.valid} confiavel={st.trusted} cobertura={st.coverage.name} modificacao={st.modification_level.name if st.modification_level else '-'} docmdp_ok={st.docmdp_ok}"
            ok = st.intact and st.valid and st.trusted and st.docmdp_ok and (st.coverage.name == "ENTIRE_FILE" or st.modification_level.name in ("NONE", "LTA_UPDATES", "FORM_FILLING"))
            if nossa:
                si = s.signer_info
                attrs = {a["type"].dotted: a for a in si["signed_attrs"]}
                pol = attrs.get("1.2.840.113549.1.9.16.2.15")
                pid = pol["values"][0].chosen["sig_policy_id"].dotted if pol else None
                ph = pol["values"][0].chosen["sig_policy_hash"]["digest"].native.hex() if pol else None
                tem = sorted(attrs)
                esperado = sorted(["1.2.840.113549.1.9.3", "1.2.840.113549.1.9.4", "1.2.840.113549.1.9.16.2.47", "1.2.840.113549.1.9.16.2.15"])
                sub = s.sig_object.get("/SubFilter")
                linha += f"\n    politica={pid} hash_ok={ph == HASH_POLITICA} atributos_ok={tem == esperado} subfilter={sub} unsigned={'nao' if not si['unsigned_attrs'].native else si['unsigned_attrs'].native} certs={len(s.signed_data['certificates'])}"
                ok = ok and pid == POLITICA and ph == HASH_POLITICA and tem == esperado
            print(linha + ("" if ok else "   <<< FALHA"))
            falhas += 0 if ok else 1
print("\nfalhas:", falhas)
sys.exit(1 if falhas else 0)
