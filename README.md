# Barcode and Card Number Validator Lab

Zero-dependency check-digit workbench for calculating, verifying, and stress-testing real barcodes, bank cards, ISBNs, and ID numbers.

## Supported Schemes

- **Luhn (Mod 10)** — Bank cards, IMEI, NPI, SIN
- **GS1 Barcode (Mod 10)** — EAN-13, UPC-A, EAN-8, GTIN-14, ISBN-13
- **ISBN-10 (Mod 11)** — 10-character book IDs (`0-9` and trailing `X`)
- **Verhoeff (Dihedral D5)** — 12-digit national IDs and banknotes

## Files

- `src/schemes.js` — Check-digit calculation, verification, and step-by-step trace.
- `src/simulator.js` — Deterministic typing-error simulator (`single_digit`, `adjacent_swap`, `jump_swap`, `twin_error`, `phonetic_error`) and blind-spot explainer.
- `src/cli.js` — Node CLI (`verify`, `compute`, `simulate`, `schemes`).
- `index.html`, `styles.css`, `app.js` — Web UI (works directly via `file://`, local HTTP server, or static hosting).
- `test/` — Automated test suite using `node:test`.

## Usage

```bash
npm test
node src/cli.js verify gs1 978-0-13-110362-7
node src/cli.js compute isbn10 013110362
node src/cli.js simulate luhn 79927398713
```
