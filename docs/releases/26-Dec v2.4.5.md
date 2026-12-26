# Split Pay 2.4.5 (26 Dec 2026)

## Changed
- Replaced the native "Paid by" dropdown with an Ink & Lime **"Who paid?"** bottom sheet (`<dialog>`) showing avatars, **You (name)** first, `pending` tags, a lime checkmark, and **Multiple people** (with **Amounts paid** also listing **You (name)** first).
- Tapping the **Paid by** chip on **Add expense** now opens **"Who paid?"** directly (1 tap to change payer); **Adjust split** uses a matching tappable **Paid by** row.
- **Recent Activity** now shows a muted `Paid by … · Total …` line whenever an expense's payer differs from its creator/editor, or when multiple people paid, without duplicating `Total` or `You paid`.

## Checked
- JS syntax check (`app/web/*.js`, 8 files), Rust money tests (47 passed), JS model tests (28 passed), built WASM core tests (10 passed).
- Two-account Playwright test in `?fake` mode: verified opening the `<dialog>` from Add expense and Adjust split, `Escape` dismiss, Multiple people order, and Recent Activity output for both creator and payer with zero console errors.

## Firebase rules
No change.
