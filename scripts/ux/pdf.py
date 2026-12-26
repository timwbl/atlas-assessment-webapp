"""Run after public.cjs --after. Uses pdfplumber and pypdfium2 on synthetic case files only."""
import json
import os
from pathlib import Path
import re
import pdfplumber
import pypdfium2

out = Path(os.getenv("UX_OUTPUT", "../outputs/ATLAS-UX"))
root = out / "protokolle" / "pdf"
stats = json.loads((out / "messungen" / "nachher-integritaet.json").read_text())
records = []

def flat(text):
    return re.sub(r"\s+", "", text)

for record in stats["pdf"]:
    path = root / record["file"]
    print(path.name)
    renders = pypdfium2.PdfDocument(path)
    pages, images, text = [], 0, ""
    with pdfplumber.open(path) as doc:
        for n, page in enumerate(doc.pages, 1):
            label = (path.name, n)
            assert abs(page.width - 595.28) < .1 and abs(page.height - 841.89) < .1, label
            string = page.extract_text()
            assert "Seite %s / %s" % (n, len(doc.pages)) in string, label
            assert "Abbildung nur in ATLAS" not in string and "Untertitel" not in string, label
            text += string
            for item in page.chars + page.images:
                assert 0 <= item["x0"] <= item["x1"] <= page.width, (label, item["x0"], item["x1"])
                assert 0 <= item["top"] < item["bottom"] <= page.height, label
            body = [i for i in page.chars + page.images if 68 < i["top"] < 798]
            assert body and max(i["bottom"] for i in body) < 781, label
            images += len(page.images)
            pages.append({"page": n, "bottom": round(max(i["bottom"] for i in body), 1), "images": len(page.images)})
            render = renders[n - 1].render(scale=1.25)
            render.to_pil().save(root / (path.stem + "-" + str(n) + ".png"))
            render.close()
    renders.close()
    assert images == record["diagrams"], (path.name, images, record["diagrams"])
    assert flat(record["source"]) in flat(text), path.name
    if path.stem.endswith("-questions"):
        for word in ["Richtige Lösung", "Richtige Antworten", "Dein Entscheid", "Lösung:", "Deine Antwort", "Lernfokus"]:
            assert word not in text, (path.name, word)
    else:
        for note in record["notes"]:
            assert flat(note) in flat(text), (path.name, note)
    records.append({"file": path.name, "images": images, "pages": pages})
print("A4, Seitenzahl, Druckbereich, Abbildungen, Quellen und Trennung geprüft", sum(len(r["pages"]) for r in records))
(out / "messungen" / "nachher-pdf.json").write_text(json.dumps(records, indent=2))
