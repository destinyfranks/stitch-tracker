# Pattern Parser 🧶

Turn a knitting pattern PDF into an interactive progress tracker. Pick your size,
and every `80 (88, 96, 104)` in the pattern becomes just *your* number.

Runs as a **web app** (any modern browser, works offline after first load) and a
**desktop app** (Electron, for macOS / Windows / Linux) from the same code.

## What it does

- **Understands the common ways designers write sizes:** `80 (88, 96)`, `80 [88, 96]`,
  `80 (88) 96 (104) 112` (alternating), `80-88-96-104` (dash), and measurement
  **tables** with one column per size, including cells that wrap onto two lines.
- **Introduction section** (opens first): the designer's intro text, a *What you'll need*
  checklist (yarn, needles, notions, resolved for your size), gauge, and a sizes &
  measurements table with your column highlighted. Intro text never appears in the
  knitting checklist.
- **Reads the PDF** in your browser (nothing is uploaded anywhere) and finds:
  - title and designer
  - the size list (`Sizes: XS (S, M, L)`, `To fit: 18 [20, 22] in`, …), or infers the
    number of sizes from the size groups in the text
  - materials, yarn, needles, gauge, finished measurements, abbreviations
  - sections (Yoke, Body, Sleeves…), sub-headings, and every row/round/instruction
- **Size picker**: choose your size in the dropdown or by clicking its column in the Sizing table and every number becomes yours (highlighted). Hover a
  highlighted number to see all sizes.
- **Centimeters / Inches**: where the pattern gives both (`92 / 37`, `700g (24.7 oz)`,
  `8mm / US 11`, or a line per system), show only the system you knit in.
- **One scrolling page**: Introduction, Sizing (measurement table, your size highlighted),
  Required Materials (checklist + gauge), every instruction section and your notes. The
  side menu (a pinned tab strip on phones) jumps to each part and highlights where you are.
- **Hides steps that aren't for your size**, like "For sizes XL and 2XL only", or steps where
  your size reads `–` / `0`.
- **Progress tracking**: check off steps, “You are here” marker, per-section and overall
  progress rings, and repeat tallies (`Rep rows 1–2 27 more times` → 0 / 27) that
  auto-complete the step when you hit the target.
- **Abbreviation tooltips** (k2tog, ssk, M1L, …), merged with the pattern's own glossary.
- **Original PDF side-by-side**: click `p.3` on any step to jump to that page (charts, photos).
- **Edit mode** to fix anything the parser got wrong: rename sizes, edit/move/delete/add
  steps and sections.
- **Notes** and multiple projects. Everything is saved locally
  (IndexedDB) automatically.
- Keyboard: <kbd>Space</kbd> finishes the current step.

**Live website:** https://destinyfranks.github.io/stitch-tracker/ — rebuilt automatically
(tests, then build) on every push to `main` by `.github/workflows/deploy.yml`.

## Run it

Requires Node.js 18+.

```bash
npm install
npm run dev            # web app at http://localhost:5173
npm run electron:dev   # desktop app with hot reload
npm test               # parser tests
```

### Build

```bash
npm run build          # static web app in dist/ — host anywhere (Netlify, GitHub Pages, …)
npm run dist:mac       # .dmg   (run on a Mac)
npm run dist:win       # .exe installer (run on Windows)
npm run dist:linux     # .AppImage
```

The desktop build also adds “Open with Stitch Tracker” for PDFs and a
**File › Open Pattern PDF…** menu (Ctrl/Cmd+O).

## How the parser works

| File | Job |
| --- | --- |
| `src/lib/extract.ts` | Rebuilds reading-order lines from pdf.js text items (font size, bold, spacing, two-column pages), and strips page numbers and repeated headers/footers. |
| `src/lib/parse.ts` | Detects headings by size/weight/caps, splits front-matter (materials, gauge…) from sections, and turns paragraphs into steps (`Row 3 (WS):`, `Rnds 5–8:`, `Next rnd:`, repeats). |
| `src/lib/sizes.ts` | Finds size groups `V (V, V…)` / `V [V, V…]` with the right number of values and resolves them per size. |
| `src/lib/progress.ts` | Progress math, repeat targets, “current step”. |

Debug a PDF from the command line:

```bash
npm run parse -- path/to/pattern.pdf
```

### Limitations

- Scanned (image-only) PDFs have no text to read. Use a PDF with selectable text.
- Charts are not converted into rows. Use the PDF panel next to the steps.
- Unusual layouts may need a few fixes in **Edit** mode.
- After updating the app, use **••• › Re-read PDF** on older projects to get the
  improved reading (keeps your size and notes; resets checkmarks).
