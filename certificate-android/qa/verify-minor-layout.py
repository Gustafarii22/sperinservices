#!/usr/bin/env python3
"""Validate and rasterize PDFs made by the real Minor Works renderer.

Poppler derives geometry/text from actual PDF draws, not renderer source, CSS,
or layout instrumentation. Invoke after minor-layout-fixtures.mjs.
"""
import pathlib
import re
import subprocess
import sys
import unicodedata
import xml.etree.ElementTree as ET
from dataclasses import dataclass

NS = {"x": "http://www.w3.org/1999/xhtml"}
PT_PER_MM = 72 / 25.4
GUIDANCE = "GUIDANCE FOR RECIPIENTS"


@dataclass(frozen=True)
class Word:
    text: str
    x0: float
    y0: float
    x1: float
    y1: float

    @property
    def height(self):
        return self.y1 - self.y0


def run(*args):
    return subprocess.check_output(args)


def normal(text):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text)).strip()


def assert_has(text, phrases, pdf):
    missing = [phrase for phrase in phrases if phrase not in text]
    assert not missing, f"{pdf.name} missing printed text: {missing!r}"


def extract(pdf):
    xml = ET.fromstring(run("pdftotext", "-bbox-layout", str(pdf), "-"))
    pages = xml.findall(".//x:page", NS)
    assert pages, f"{pdf.name}: no PDF pages"
    for i, page in enumerate(pages, 1):
        width, height = float(page.get("width")), float(page.get("height"))
        assert abs(width - 210 * PT_PER_MM) < 0.15 and abs(height - 297 * PT_PER_MM) < 0.15, (
            f"{pdf.name} page {i}: not portrait A4"
        )
        words = [Word(el.text, *(float(el.get(k)) for k in ("xMin", "yMin", "xMax", "yMax")))
                 for el in page.findall(".//x:word", NS) if el.text and el.text.strip()]
        assert words, f"{pdf.name} page {i}: no printed text"
        margin = 5 * PT_PER_MM
        for word in words:
            assert margin <= word.x0 < word.x1 <= width - margin and margin <= word.y0 < word.y1 <= height - margin, (
                f"{pdf.name} page {i}: outside printable A4 margin: {word}"
            )

        # Word bounds include small side bearings, so allow fractional-pixel
        # contact. Substantial intersection on both axes indicates a collision.
        words.sort(key=lambda w: w.y0)
        for index, a in enumerate(words):
            for b in words[index + 1:]:
                if b.y0 >= a.y1:
                    break
                x_overlap = min(a.x1, b.x1) - max(a.x0, b.x0)
                y_overlap = min(a.y1, b.y1) - max(a.y0, b.y0)
                assert not (x_overlap > 0.85 and y_overlap > 0.30 * min(a.height, b.height)), (
                    f"{pdf.name} page {i}: overlapping words: {a} / {b}"
                )
    body = run("pdftotext", "-layout", str(pdf), "-").decode("utf-8")
    texts = [part for part in body.split("\f") if part.strip()]
    assert len(texts) == len(pages), f"{pdf.name}: page missing from text extraction"
    return texts


def validate(out):
    cases = {name: out / (name + ".pdf") for name in ("blank", "completed", "long", "nonnumeric", "approved-signature")}
    preview_dir = out / "rendered-pages"
    preview_dir.mkdir(exist_ok=True)
    for name, pdf in cases.items():
        # At 160 dpi each A4 page is roughly 1323 × 1871 pixels. Save every page
        # independently for actual visual review, including guidance/continuations.
        run("pdftoppm", "-r", "160", "-png", str(pdf), str(preview_dir / name))
    for name, pdf in cases.items():
        pages = extract(pdf)
        if name == "long":
            assert len(pages) > 2, f"{pdf.name}: no continuation pages for oversized fields"
        elif name == "approved-signature":
            assert 2 <= len(pages) <= 3, f"{pdf.name}: unexpected pagination for approved signature"
        else:
            assert len(pages) == 2, f"{pdf.name}: standard issue must be certificate and guidance pages"
        assert all(GUIDANCE not in text for text in pages[:-1]), f"{pdf.name}: guidance precedes end of form"
        assert GUIDANCE in pages[-1], f"{pdf.name}: recipient page missing"
        assert re.findall(r"^\s*([1-9])\.\s+\S", pages[-1], flags=re.M) == list("123456789"), (
            f"{pdf.name}: recipient guidance numbering incomplete"
        )
        for number, text in enumerate(pages, 1):
            assert f"Page {number} of {len(pages)}" in normal(text), f"{pdf.name}: wrong page numbering"
        raw_pages = run("pdftotext", "-raw", str(pdf), "-").decode("utf-8").split("\f")
        assert len(raw_pages) >= len(pages)
        body = normal(" ".join(raw_pages[:len(pages)-1]))
        labels = [
            "Installation location/address", "Description of the minor works",
            "Comments / defects in the existing installation",
            "Earth fault loop impedance", "Zdb", "AFDD BS (EN)", "AFDD rating (A)",
            "(R1 + R2) (Ω)", "MΩ", "IΔn", "Signature", "For/on behalf of",
            "Risk assessment attached", "Position", "Nominal U0 (V)", "Maximum permitted Zs (Ω)",
        ]
        assert_has(body, labels, pdf)
        assert all(body.count(label) == 1 for label in (
            "Installation location/address", "AFDD BS (EN)", "AFDD rating (A)"
        )), f"{pdf.name}: duplicate form field"
        starts = [body.find("SECTION " + section + ":") for section in "ABCDE"]
        assert all(position >= 0 for position in starts) and sorted(starts) == starts, (
            f"{pdf.name}: missing or out-of-order Sections A to E"
        )
        assert "N/A N/A" not in re.sub(r"[ \t]+", " ", " ".join(
            ln.strip() for ln in pages[0].splitlines() if "AFDD BS" in ln
        )), f"{pdf.name}: AFDD has combined N/A values instead of separate cells"
        # The synthetic saved signature is 241x79 and cannot be confused
        # with the independently embedded logo, text or a copied typed name.
        image_rows = [row.split() for row in run("pdfimages", "-list", str(pdf)).decode().splitlines()[2:]]
        signatures = [int(row[0]) for row in image_rows if row[2:5] == ["image", "241", "79"]]
        if name == "approved-signature":
            assert len(signatures) == 1 and signatures[0] < len(pages), (
                f"{pdf.name}: approved signature missing or on guidance instead of certificate"
            )
            signed_page = normal(raw_pages[signatures[0] - 1])
            assert "SECTION E:" in signed_page and "Signature" in signed_page, (
                f"{pdf.name}: approved signature not in declaration"
            )
            assert "AUTHORISED SIGNATURE ATTACHMENT" not in body
        else:
            assert not signatures, f"{pdf.name}: signature image embedded without approval"
        if name == "completed":
            assert_has(body, ("AFDD BS (EN): N/A AFDD rating (A): N/A", "DB reference no.: DB-DEMO-A",
                              "Name: Avery Sample", "Circuit no.: 4"), pdf)
            assert_has(body, ("ZZ1 1ZZ", "ZZ2 2ZZ", "DB-DEMO-A", "0.19", "0.38", "0.54",
                              "26.2", "231", "278", "2.19", "EXAMPLE TYPED SIGNATURE (NOT SIGNED)"), pdf)
            assert body.count("Avery Sample") == 1, "Name reproduced as signature"
            assert body.count("15/04/2026") == 2, "Recorded date split, clipped, or missing (including declaration fallback)"
        elif name == "blank":
            assert "Avery Sample" not in body and "0.38" not in body, "Fictional answers leaked onto blank"
        elif name == "nonnumeric":
            assert_has(body, ("N/A", "None", "LIM", "Not tested - no access",
                              "Continuity checked; see recorded limitation"), pdf)
            assert body.count("Avery Sample") == 1, "A typed name alone must not populate the signature"
            assert body.count("15/04/2026") == 1 and body.count("15/10/2026") == 1, (
                "Two independent amendment dates must print without splitting"
            )
            assert "EXAMPLE TYPED SIGNATURE" not in body, "Blank signature gained a signature"
        elif name == "long":
            assert_has(body, ("ADDRESS-BEGIN", "ADDRESS-END", "EXCEPTION-END",
                              "CIRCUIT-BEGIN", "CIRCUIT-END", "DB-END",
                              "DECLARATION-ADDRESS-BEGIN", "DECLARATION-ADDRESS-END",
                              "TYPED-SIGNATURE-BEGIN", "TYPED-SIGNATURE-END"), pdf)
            # Each numbered line must survive; also verify the full unbroken
            # value survives physical wrapping, irrespective of column order.
            for prefix, count in (("DESCRIPTION", 37), ("OBSERVATION", 34), ("OFFICE", 14)):
                assert_has(body, [f"{prefix}{i:03d}" for i in range(1, count + 1)], pdf)
            flat = re.sub(r"\s+", "", body)
            assert "UnbrokenIdentifier" * 25 in flat, "Unbroken circuit identifier clipped or changed"

        print(f"{pdf.name}: PDF geometry, field text and pagination passed ({len(pages)} pages)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: verify-minor-layout.py directory-containing-fixture-pdfs")
    validate(pathlib.Path(sys.argv[1]))
