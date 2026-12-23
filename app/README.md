# Split Pay — the app

An installable web app. Rust does the money maths; the screens are plain web code with no framework and no build step.

```mermaid
flowchart LR
    UI[Screens: web/app.js] --> GLUE[web/core.js]
    GLUE --> WASM[web/core.wasm, built from Rust]
    UI --> DB[Storage on the device]
    SW[web/sw.js] --> OFF[Works offline]
```

## Folders

| Path | What it is |
|---|---|
| `core/src/lib.rs` | Rust: split methods, balances, simplify debts, currency conversion, plus tests |
| `core/src/receipt.rs`, `core/src/receipt_text.rs` | Rust: split a receipt by item, and read OCR text into items |
| `web/app.js` | All screens and actions |
| `web/media.js` | On-device storage, photos, the share picture, file sharing |
| `web/ocr.js`, `web/vendor/tesseract/` | Reads receipt photos on the phone (Tesseract.js) |
| `web/core.js` | Loads the Rust core and calls it |
| `web/sync.js` | 2.0: log-in, listens to Firebase (the one database), writes changes, invite links (group and slot), photos |
| `web/model.js` | 2.0: turns what Firebase holds into the app's view, finds what still has to go online (no Firebase inside, testable alone) |
| `dev/fake-firebase.js` | A pretend Firebase for testing on this PC only (`http://localhost:8767/web/?fake`); never used on the real site |
| `web/firebase-config.js` | Public Firebase project settings |
| `../firestore.rules` | Who may read or change what (published in the Firebase console) |
| `dev/model.test.mjs`, `dev/core.test.mjs` | JavaScript tests for the data logic and the built `core.wasm` |
| `web/core.wasm` | The built Rust core (made by `build.ps1`, do not edit) |
| `web/styles.css` | Style A (Ink & Lime), dark and light |
| `web/sw.js`, `web/manifest.webmanifest`, `web/icons/` | Offline support and the home-screen icon |
| `build.ps1` | Runs the Rust tests, then rebuilds `web/core.wasm` |
| `package.ps1` | Zips `web/` into `dist/split-pay-web.zip` for upload |

## Run it on this PC

In Claude Code: start the preview named `split-pay` (defined in `C:\Claude\.claude\launch.json`). It serves `web/` at `http://localhost:8765`.

Or by hand:

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory "C:\Claude\split-pay\app\web"
```

To test without the real Firebase (two tabs = two phones), serve `app/` instead and open `http://localhost:8767/web/?fake`:

```powershell
python -m http.server 8767 --bind 127.0.0.1 --directory "C:\Claude\split-pay\app"
```

## After changing the Rust code

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Claude\split-pay\app\build.ps1"
```

Changes to `web/` files need no build: just reload the page.

## Put it on a phone

Host: **GitHub Pages**, from the repo `github.com/Raymondgio/split-pay`. Address: `https://raymondgio.github.io/split-pay/`.

How it works: every push to `main` runs `.github/workflows/pages.yml`, which publishes the `app/web` folder. No zip, no upload page.

First time only (on github.com, repo → Settings → Pages): set **Source** to **GitHub Actions**. The free plan only publishes **public** repos.

Updating later: commit and push to `main`. The phone picks up the new version the next time the app opens with internet. Groups and expenses live in Firestore, so an update does not touch them.

On the phone: open the address in Chrome → menu (⋮) → "Add to Home screen" (or "Install app").

What is public: the code and docs in the repo, and the empty app at the address. Groups, expenses and photos are stored in Firebase (Firestore), readable only as [`firestore.rules`](../firestore.rules) allows. Receipt scanning itself runs on the phone.

Other hosts: `package.ps1` makes `dist/split-pay-web.zip` for drag-and-drop hosts such as Netlify or Cloudflare Pages.

## Changing the icon

Replace `web/icons/icon.svg`, `icon-192.png` and `icon-512.png`. Nothing else refers to the artwork.
