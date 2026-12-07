import sys
import re
from pdf2docx import Converter
from docx import Document

def clean_private_use_bullets(text: str) -> str:
    if not text:
        return text
    # Replace PDF private-use Unicode bullet glyphs (\uF0B7, \uF0A7, etc.) with standard bullet •
    return re.sub(r'[\uF000-\uF8FF]', '•', text)

def sanitize_docx_runs(docx_path: str):
    doc = Document(docx_path)
    for p in doc.paragraphs:
        for r in p.runs:
            if r.text and re.search(r'[\uF000-\uF8FF]', r.text):
                r.text = clean_private_use_bullets(r.text)
                r.font.name = 'Arial'
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    for r in p.runs:
                        if r.text and re.search(r'[\uF000-\uF8FF]', r.text):
                            r.text = clean_private_use_bullets(r.text)
                            r.font.name = 'Arial'
    doc.save(docx_path)

def main():
    if len(sys.argv) < 4:
        sys.stderr.write("Usage: pdf_to_docx_runner.py <input.pdf> <output.docx> <max_pages>\n")
        sys.exit(1)

    pdf_path = sys.argv[1]
    docx_path = sys.argv[2]
    max_pages = int(sys.argv[3])

    cv = Converter(pdf_path)
    cv.convert(docx_path, start=0, end=max_pages)
    cv.close()

    sanitize_docx_runs(docx_path)

if __name__ == "__main__":
    main()