#!/usr/bin/env python3
"""PDFs FICTÍCIOS para os testes da assinatura, de geradores diferentes (nenhum dado real).
    gdocs.pdf          texto, tabela clássica (como o "Skia/PDF" do Google Docs)
    word.pdf           LibreOffice (como um .docx exportado), depois com object streams e xref stream (como o Word)
    escaneado.pdf      só imagem (scanner)
    pje.pdf            várias páginas com rodapé do PJe e JÁ ASSINADO (pyHanko, com o certificado de teste)
    rotacionado.pdf    páginas com /Rotate 90, 180 e 270 e CropBox deslocada
    formulario.pdf     com um AcroForm (campos de texto) já existente
    linearizado.pdf    linearizado (qpdf)
    senha.pdf          protegido por senha (tem de ser recusado)
Uso: python3 testes/assinatura/gerar_pdfs.py <pasta> <pasta da PKI de teste>
(precisa de reportlab, Pillow, pikepdf, img2pdf e pyhanko; o LibreOffice, se houver, faz o word.pdf)
"""
import io, os, shutil, subprocess, sys
import pikepdf
from PIL import Image, ImageDraw
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

PASTA, PKI = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
os.makedirs(PASTA, exist_ok=True)
p = lambda n: os.path.join(PASTA, n)

def texto(c, linhas, y=780):
    for l in linhas:
        c.drawString(60, y, l); y -= 16

def gdocs():
    c = canvas.Canvas(p("gdocs.pdf"), pagesize=A4); c.setAuthor("Teste"); c.setProducer("Skia/PDF m120 Google Docs Renderer")
    for i in range(3):
        texto(c, [f"Documento de teste do Incognitus — página {i+1}", "Despacho fictício: certifique-se o decurso do prazo.", "Ação civil pública de teste n. 0000000-00.2026"])
        c.showPage()
    c.save()

def word():
    texto_word = "MINUTA DE TESTE\n\nExcelentíssimo Senhor Juiz de Direito fictício,\n\nTexto de teste com acentuação: ação, coração, órgão.\n" * 30
    if shutil.which("soffice"):
        odt = p("word.txt")
        open(odt, "w").write(texto_word)
        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", PASTA, odt], check=True, capture_output=True)
        os.remove(odt)
    else:   # sem o LibreOffice (CI): o mesmo texto pelo reportlab
        c = canvas.Canvas(p("word.pdf"), pagesize=A4)
        texto(c, texto_word.splitlines()[:40]); c.showPage(); c.save()
    # como o Word: object streams e a tabela de referências como objeto (xref stream)
    pdf = pikepdf.open(p("word.pdf"), allow_overwriting_input=True)
    pdf.save(p("word.pdf"), object_stream_mode=pikepdf.ObjectStreamMode.generate)

def escaneado():
    img = Image.new("L", (1654, 2339), 250); d = ImageDraw.Draw(img)
    for k in range(40): d.line((150, 200 + k * 50, 1500, 200 + k * 50), fill=90, width=3)
    b = io.BytesIO(); img.save(b, "PNG"); open(p("escaneado.png"), "wb").write(b.getvalue())
    subprocess.run(["img2pdf", p("escaneado.png"), p("escaneado.png"), "-o", p("escaneado.pdf")], check=True)
    os.remove(p("escaneado.png"))

def pje():
    c = canvas.Canvas(p("pje_sem.pdf"), pagesize=A4)
    for i in range(4):
        texto(c, [f"PODER JUDICIÁRIO — página {i+1}", "Processo fictício 1000000-00.2026.8.11.0000"])
        c.setFont("Helvetica", 7); c.drawString(40, 20, "Assinado eletronicamente por: TESTEJUIZA FICTICIA - 15/03/2026 17:21:45 Num. 1234567 - Pág. %d" % (i + 1))
        c.setFont("Helvetica", 12); c.showPage()
    c.save()
    from pyhanko.sign import signers, fields
    from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
    s = signers.SimpleSigner.load_pkcs12(os.path.join(PKI, "teste_moderno.pfx"), passphrase=open(os.path.join(PKI, "senha.txt"), "rb").read())
    with open(p("pje_sem.pdf"), "rb") as f, open(p("pje.pdf"), "wb") as out:
        w = IncrementalPdfFileWriter(f)
        fields.append_signature_field(w, fields.SigFieldSpec("AssinaturaAnterior", on_page=0, box=(40, 40, 200, 80)))
        signers.sign_pdf(w, signers.PdfSignatureMetadata(field_name="AssinaturaAnterior"), signer=s, output=out)
    os.remove(p("pje_sem.pdf"))

def rotacionado():
    c = canvas.Canvas(p("rot_base.pdf"), pagesize=A4)
    for i, rot in enumerate([0, 90, 180, 270]):
        texto(c, [f"Página {i+1}, girada {rot} graus"]); c.showPage()
    c.save()
    pdf = pikepdf.open(p("rot_base.pdf"))
    for i, rot in enumerate([0, 90, 180, 270]):
        if rot:
            pdf.pages[i].Rotate = rot
    pdf.pages[0].CropBox = [30, 40, 565, 800]   # CropBox deslocada na página 1
    pdf.save(p("rotacionado.pdf")); pdf.close()
    os.remove(p("rot_base.pdf"))

def formulario():
    c = canvas.Canvas(p("formulario.pdf"), pagesize=A4)
    texto(c, ["Formulário de teste"])
    c.acroForm.textfield(name="nome", x=60, y=700, width=300, height=20, value="Fulano de teste")
    c.acroForm.textfield(name="data", x=60, y=660, width=120, height=20, value="01/12/2026")
    c.showPage(); c.save()

def linearizado():
    with pikepdf.open(p("gdocs.pdf")) as pdf:
        pdf.save(p("linearizado.pdf"), linearize=True)

def senha():
    with pikepdf.open(p("gdocs.pdf")) as pdf:
        pdf.save(p("senha.pdf"), encryption=pikepdf.Encryption(user="abc", owner="abc", R=6))

for f in (gdocs, word, escaneado, pje, rotacionado, formulario, linearizado, senha):
    f()
print("\n".join(sorted(os.listdir(PASTA))))
