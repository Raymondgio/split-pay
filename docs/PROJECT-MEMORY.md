# Split Pay: project memory

Facts and decisions saved by AI sessions (first in a Claude project), so any AI tool can pick up where the last one stopped.
Newest state first. Update this file when a decision is made; keep it short. Current status and open items: [HANDOFF.md](HANDOFF.md).

## Where things live
- Local folder on Ray's PC: `C:\Claude\split-pay`. GitHub: `Raymondgio/split-pay`, branch `main`. Live: https://raymondgio.github.io/split-pay/
- `C:\Claude\ai-export-2026-11-21\project-export\split-pay` is an old 21 Nov snapshot of some docs: outdated, don't use.
- `_private\reference-screens\` (14 screenshots) exists on the PC only, never in git.

## Current state (24 Dec 2026)
- Live version **2.4.3** once its PR is merged, offline cache `split-pay-v15`.
- Open for Ray: publish the updated `firestore.rules` in the Firebase console (Firestore → Rules → paste whole file → Publish).

## Decisions log
- 24 Dec 2026, 2.4.2: reload stays on group page until groups snapshot loads; payment view mode (`#/payment/view`, pencil opens Edit payment, save returns to view, delete returns to group); Recent Activity derived from synced expenses and payments plus local group events (Option 1), showing personal paid/owed/received amounts and tap-to-view.
- 25 Dec 2026, 2.4.3: anything from Firestore goes into HTML only through `esc` / `photoSrc` (`model.js`); a test in `model.test.mjs` guards this. Next hardening idea: a Content-Security-Policy, to be tested with real log-in and receipt scan first.
- 23 Dec 2026, 2.4.1: expense view mode (tap expense = read-only details, payer and shares by name; pencil = existing edit form). Mockup approved by Ray; verified on fake Firebase with two accounts before push.
- 11 Dec 2026, 2.4.0 (PR #3, merged to main 15 Dec 2026 on Ray's go; Gemini reader later): mockup approved ("lanjutkan"); screens built. Tesseract.js 7.0.0 self-hosted in `app/web/vendor/tesseract/` with its own SW cache that survives releases. Tax/service spread in proportion; receipt photo kept as photo 1. Amount input now parsed by Rust (`45.000` = 45,000).
- 11 Dec 2026: receipt reader = **Tesseract.js on the phone** + Rust text parser (core op 8), free and offline. Must stay swappable: every reader returns the same `Receipt` JSON; a cloud reader (Gemini via Google AI Pro credits, or Claude) can be added later through a Rust Worker. Screens still wait for Ray's mockup approval.
- 10 Dec 2026 (proposal): scan a receipt and split it by item. Plan in [09-receipt-scan.md](09-receipt-scan.md): phase 1 = split by receipt items in the Rust core (ops 5–7, offline, no cost); phase 2 = Claude vision through a small Rust service on Cloudflare Workers (API key only as a Worker secret, Firebase ID token check, 20 scans a day). Mockup: https://claude.ai/artifact/DNDWGLmHoaLErURjBFbnVc. Waiting for Ray: reader option, model, mockup approval. No accounts or keys until Ray says go.
- 9 Dec 2026, 2.3.0: "Adjust split" (`vSplit` in `app/web/app.js`) gets a tri-state Select all / Deselect all row; pending invite slots are not ticked by default on new expenses; own row reads "You (name)" and is first; Done is disabled when nobody is ticked; unticked rows show "–". Mockup approved by Ray before coding; merged as PR #1.
- 8 Dec 2026, 2.2.0: up to 3 photos per expense or payment, 900 px WebP, deleted online when removed, with the item, or after 12 months.
- 8 Dec 2026, 2.1.0: group = name + type only; join by one group link; email verification for new accounts.
- 7 Dec 2026: stay on **Firebase**, not Supabase (free projects pause after a week idle, no offline write queue, a second rebuild). Revisit only if Ray wants SQL reports or will pay.
- 7 Dec 2026, 2.0.0: Firestore is the only source of truth; accounts for everyone; invite links only (no search); fresh start (1.x data kept as an online backup); non-group expenses removed. Design: [08-central-db.md](08-central-db.md).
- 17 Nov 2026: renamed from "Split Pro" to **Split Pay**; hosting on GitHub Pages.
- 16 Nov 2026: design Style A (Ink & Lime), icon 1. 15 Nov 2026: requirements signed off ([03-requirements.md](03-requirements.md)).

## Working agreements with Ray
See "How Ray wants to work" in [../AGENTS.md](../AGENTS.md): mockup first, push only after Ray says go, one question at a time with a recommendation, no new connectors until Ray says go.
