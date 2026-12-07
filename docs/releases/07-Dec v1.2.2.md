# 07-Dec v1.2.2

Pushed: 7 Dec 2026 · Live at `https://raymondgio.github.io/split-pay/` · Fixes from the 7 Dec code review (findings a and b)

## What changed in the app

- **Refused sync uploads are sent again.** Before: when Firebase refused an upload (for example "permission denied" or the daily free limit), the change was still marked as sent and never went up again, so friends never saw it. Now the mark is taken back and the change is re-sent on the next save or the next app start. A late refusal of an older version never undoes a newer one that was already sent.
- Normal offline use is unchanged: Firebase still queues changes while offline and sends them when the phone is back online.
- Offline cache renamed to `split-pay-v6`.

## Publishing

- **Rust tests now run before every publish.** `.github/workflows/pages.yml` has a `test` job (`cargo test --locked`) and the publish job waits for it. If a money test fails, nothing is published and the live app stays as it was.

## Checked

- Retry logic: scenario test with the real `dirty()` from `syncmerge.js` (5 checks: waiting, marked, refused → waiting again, retry clears it, late refusal keeps the newer version). All passed.
- `sync.js` syntax check passed; app loads in the browser preview with no new console errors.
- Rust: `cargo test --locked` 21 passed, so the lock file is up to date for the publish test.
- Not checked: a real refusal from Firebase (needs a log-in and a group you were removed from).
- Later (7 Dec): the new test job on GitHub ran on this push and passed; the app was published.
