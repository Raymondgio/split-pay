# Split Pay design guide

Read this before you change the app. It shows how the parts fit, where the data lives, who can see it, and how the screens are built. Written for version 2.6.1.

**If this page and the code disagree, the code is right.** Please fix this page in the same pull request.

**Read next:** [AGENTS.md](../AGENTS.md) (work rules, run and test, release checklist) and [HANDOFF.md](HANDOFF.md) (live version, open items).

## 1. The idea in one minute

- A shared expense app: groups, expenses, payments, balances, settle up.
- A web app you can install on a phone (PWA). Plain JavaScript, no framework, no build step.
- The money maths is written in Rust and runs in the browser as WebAssembly.
- There is no server of our own. The app talks straight to Firebase (log-in and one Firestore database).
- Every person has an account. It works offline and uploads later.

## 2. Architecture

```mermaid
flowchart LR
    subgraph Phone["Phone or browser"]
        UI["app.js<br>screens and actions"]
        MODEL["model.js<br>pure logic"]
        SYNC["sync.js<br>listen and write"]
        CORE["core.js + core.wasm<br>Rust money core"]
        OCR["ocr.js<br>Tesseract.js"]
        LOCAL[("IndexedDB<br>app state, photos")]
        SW["sw.js<br>offline copy of the app"]
    end
    PAGES["GitHub Pages<br>publishes app/web"]
    AUTH["Firebase Auth<br>Google or email/password"]
    DB[("Cloud Firestore")]

    PAGES --> SW --> UI
    UI --> CORE
    UI --> OCR
    UI --> LOCAL
    UI --> SYNC
    SYNC --> MODEL
    SYNC <--> AUTH
    SYNC <--> DB
    DB -. "firestore.rules decides access" .- SYNC
```

| Part | Job | Keep in mind |
|---|---|---|
| `app/web/app.js` | Draws every screen, handles every tap | The biggest file. No unit tests, CI only checks its syntax |
| `app/web/model.js` | Turns Firestore documents into the app's view, finds unsent changes, pure quad/homography/TSV helpers | No Firebase and no DOM, so it is unit tested |
| `app/web/sync.js` | Log-in, listeners, writes, invite links, photos | The only file that talks to Firebase |
| `app/web/ocr.js` | Pre-scan receipt edge detection, rotate, perspective warp, deskew, flat-field copy, Tesseract TSV + PSM 6 fallback | Saves upright cropped color photo separately; OCR cache survives app releases |
| `app/web/qr.js` | Pure-JS ISO 18004 QR SVG generator (Byte mode, EC M, V1-10) | Runs offline on-device so invite URLs never leave the phone |
| `app/web/media.js` | On-device storage, photo shrinking (File or Canvas), trip recap PNG | |
| `app/core/src/` | Splits, balances, simplify debts, currency conversion, receipts | Rebuild `core.wasm` after a change |
| `firestore.rules` | The only real security boundary | CI does not publish it. It is pasted into the Firebase console by hand |

**The security rule to remember:** hiding a button is not security. Anyone can call Firestore directly, so every permission must be enforced in `firestore.rules`.

### What happens when you save an expense

```mermaid
sequenceDiagram
    participant U as You
    participant A as app.js
    participant R as Rust core
    participant S as sync.js
    participant F as Firestore
    participant M as Friend's phone
    U->>A: tap Save
    A->>R: split the amount
    R-->>A: shares that add up exactly
    A->>S: change the view, then push
    S->>F: write the item (queued if offline)
    F->>F: check the rules
    F-->>M: live update
    M->>M: model.js rebuilds the view, screen redraws
```

### Deploy

Pull request → tests (`test.yml`) → merge to `main` → tests again → GitHub Pages publishes `app/web`. **A merge to `main` goes live**, so merge only when the owner says so.

## 3. Database

Cloud Firestore is a document database, not SQL. "Tables" below are collections, and the lines are not enforced foreign keys. More background and reasons: [08-central-db.md](08-central-db.md). [06-data-model.md](06-data-model.md) describes the old 1.x data on the phone: its money rules still help, its storage does not apply now.

### 3.1 Diagram

🔒 marks personal data (PII) or private content. 🔑 marks a secret that gives access.

```mermaid
erDiagram
    AUTH_ACCOUNT ||--o| PROFILE : "has"
    AUTH_ACCOUNT ||--o{ HINT : "owns"
    AUTH_ACCOUNT ||--o{ BACKUP : "owns"
    PROFILE }o--o{ GROUP : "memberUids"
    GROUP ||--o{ ITEM : "contains"
    GROUP ||--o{ PHOTO : "contains"
    ITEM ||--o{ PHOTO : "up to 3"
    BACKUP ||--|{ PART : "split into"

    AUTH_ACCOUNT {
        string uid PK
        string email "🔒 PII, Firebase Auth only"
        string password "🔒 kept hashed by Firebase"
    }
    PROFILE {
        string uid PK
        string name "🔒 PII"
        string color
        time updatedAt
    }
    GROUP {
        string gid PK
        string name "🔒 free text"
        string type
        bool simplify
        string whiteboard "🔒 free text"
        string tripStart
        string tripEnd
        string ownerUid FK
        list memberUids
        list pastUids
        map leftAt "when departed members left"
        map slots "🔑 one code per invite"
        map claims "slot to uid"
        map joins "proof of each join"
        string inviteCode "🔑 group link"
        time inviteRotatedAt "when owner reset link"
        bool deleted
    }
    ITEM {
        string id PK
        string kind "expense or payment"
        string desc "🔒 free text"
        string note "🔒 free text"
        string category
        int amount "🔒 money, smallest unit"
        string currency
        string date
        list payers "expense: who paid"
        list shares "expense: who owes"
        string from "payment: sender"
        string to "payment: receiver"
        map receipt "🔒 receipt item lines"
        map input "how the split was typed"
        list photos "photo ids"
        list ids "everyone named"
        string createdBy FK
        string updatedBy FK
        time updatedAt "server time"
        bool deleted
    }
    PHOTO {
        string photoId PK
        string data "🔒 image, may show bank or card details"
        string itemId FK
        string by FK
    }
    HINT {
        string slotId PK
        string text "🔒 private note, often a name"
    }
    BACKUP {
        string id PK
        time createdAt
        int parts
    }
    PART {
        string n PK
        string data "🔒 full 1.x data export"
    }
```

### 3.2 Paths and who can access them

| Path | Holds | Who can read | Who can write |
|---|---|---|---|
| Firebase Auth | 🔒 email, password | Firebase and the project owner (email in the console) | The person |
| `profiles/{uid}` | 🔒 name, colour | Any signed-in user who knows the uid. No listing | Only that person |
| `users/{uid}/hints/{slotId}` | 🔒 private notes | Only that person | Only that person |
| `users/{uid}/backups/{id}` and `/parts/{n}` | 🔒 old 1.x data | Only that person | Only that person |
| `groups2/{gid}` | group, members, 🔑 invite codes, `leftAt`, `inviteRotatedAt` | Members | Members, limited by rules. Owner-only delete & link reset; joiners add only themselves |
| `groups2/{gid}/items/{id}` | 🔒 expenses and payments | Members | Members (live group only). Strict allowlist, amount, currency, names and server time |
| `groups2/{gid}/photos/{photoId}` | 🔒 photos | Members | Members can add (write-once raster WebP/JPEG/PNG) and delete; no updates |
| `meta/app` | minimum app version | Anyone | Console only |
| `groups/{id}` | 1.x groups | Their old members | Nobody (read-only) |

What this means in practice:

- **The Firebase project owner can see all data** in the console. There is no end-to-end encryption.
- **A link is a key.** Anyone who has a group link or slot link can join, so share it only with the intended people. The owner can reset the group link; the slot creator or owner can reset a pending slot link.
- **All members are trusted for items.** Any member can edit or soft-delete any expense or delete a photo; only the **group owner** can soft-delete the group or reset the group link.
- **Deleting is soft** for groups and items (`deleted: true`), so the data stays in the database. A photo is really deleted when you remove it or delete its expense or payment. Deleting a whole group does not remove its photos right away.
- **Leaving a group** removes your access, adds your uid to `pastUids`, and records `leftAt[uid]` at server time. You cannot claim a slot or rejoin via the old group link; you can rejoin via the group link only after the owner resets it.

### 3.3 Data kept on the phone

| Where | Holds |
|---|---|
| IndexedDB `splitpay` | The app's view, settings (including per-group default split, `balMin`, `payInfo`, and `activitySeenAt`), activity, app-lock PIN hash, photos |
| Firestore offline cache | A copy of your groups |
| `localStorage` | Ids of photos waiting to upload or already deleted |
| Service worker cache | The app's own files and the receipt reader |

Logging out clears your data from the phone. The PIN lock only hides the screen, it does not encrypt.

### 3.4 Data rules you must keep

1. Money is a whole number in the smallest unit (rupiah, cents). Never use floating point for maths.
2. Balances are calculated, never stored.
3. Shares must add up exactly. Leftover units go to the first people, one each.
4. Currencies are never mixed without a typed exchange rate.
5. A person is an account (`uid`) or a pending slot (`s_` + 20 characters). Nobody types a name for someone else.
6. A claimed slot is an alias: old items keep the slot id, and `model.js` shows it as the account.
7. `updatedAt` on items and groups is server time.

**Adding or changing a field?** Check all of these: `model.js` (`derive`, `itemDoc`, `GROUP_EDIT`), `firestore.rules`, the fake Firebase in `app/dev/`, the CSV and backup export in `app.js`, a test, and this page.

## 4. UI design

Style A, "Ink & Lime". Background: [05-design.md](05-design.md). Pictures: [design/screenshots](design/screenshots/). All styles are in `app/web/styles.css`.

**Workflow: show a mockup first. Write screen code only after the owner approves it.**

### 4.1 Colours

Use the CSS variables, never a new hex value in a screen.

| Variable | Dark (default) | Light | Use |
|---|---|---|---|
| `--bg` | `#0E0F11` | `#F6F7F2` | Screen |
| `--surface` | `#1A1C20` | `#FFFFFF` | Cards, inputs, menu bar |
| `--line` | `#272A30` | `#DFE2DA` | Borders and dividers |
| `--text` | `#F4F5F2` | `#14161A` | Main text |
| `--muted` | `#8B9096` | `#667079` | Secondary text |
| `--accent` | `#C8F135` | `#B4E01A` | Main buttons |
| `--on-accent` | `#0E0F11` | `#14161A` | Text on accent |
| `--pos` | `#C8F135` | `#4C7A00` | "You are owed" |
| `--neg` | `#FF8A5B` | `#C2491B` | "You owe" |
| `--danger` | `#FF6B6B` | `#C62828` | Delete |

Font: Space Grotesk. Page width: 520 px at most, designed for a phone first.

### 4.2 Building blocks

| Class | What it is |
|---|---|
| `.page`, `.top` | A screen and its title bar (`topBack()` in `app.js`) |
| `.row`, `.tile`, `.av` | List row, icon square, round avatar |
| `.card`, `.gsum`, `.gbar`, `.hero-link`, `.chip`, `.chips`, `.filter-sel`, `.tpl-chip` | Boxed content, collapsible group balance card, 1-row group action bar, hero Spending link, pill buttons, filter dropdowns, and quick-fill chips |
| `.btn` (`.ghost`, `.danger`, `.danger-solid`), `.bottom` | Main buttons, fixed at the bottom of forms |
| `nav.tabs`, `.tab-dot`, `.fab` | Four tabs (Groups, Friends, Activity with unread dot, Account) and the Add button |
| `.field`, `.input`, `.search-wrap`, `.math-bar`, `.math-btn`, `.math-readout`, `.seg`, `.check`, `.switch`, `.hbar-btn`, `.mbar`, `.mbar-btn`, `details.settled-box` | Form controls, search box with clear, Quick Math 5-column operator bar and live readout, tappable category and member breakdown bars, and settled disclosure |
| `dialog.psheet`, `dialog.crop-sheet`, `dialog.viewer`, `.rsheet`, `.backdrop` | Bottom sheets (including unified Group, Activity, and Search filter sheets plus `Search in group` in Group `More ▾`), `#crop-sheet` pre-scan receipt adjuster, `#confirm-sheet` / `#prompt-sheet` dialogs (replacing browser popups), and photo viewer |
| `.empty`, `.hint`, `.banner`, `.pay-preview`, `.toast` | Empty state, help or error text, messages, and live settle-up balance preview |

### 4.3 Screen map

| Route | Screen |
|---|---|
| `#/`, `#/totals`, `#/friends`, `#/friend/{uid}`, `#/activity`, `#/account` | The four tabs, Overall spending, and Friend Detail |
| `#/g/{gid}` + `/bal`, `/totals`, `/set`, `/add`, `/wb` | Group, balances, totals, settings, add members, whiteboard |
| `#/expense`, `/view`, `/split`, `/receipt`, `/receipt/assign` | Add or edit, read-only view, split, receipt items, who had what |
| `#/payment`, `/view` | Record a payment, read-only view |
| `#/new-group`, `#/search`, `#/account/…` (incl. `/payinfo`) | Create group, search, account pages (rates, categories, presets, payment details, lock) |
| `#/join/{gid}/{code}`, `#/slot/{gid}/{slot}/{code}` | Invite confirmation |

Log-in, name entry and the PIN lock appear before any route.

### 4.4 Screen code patterns

- A screen is a function `vName()` that returns an HTML string. `render()` picks it from the URL hash.
- A button has `data-act="name"`, handled in the `actions` object. An input has `data-in="name"`, handled in `inputs`.
- **Every text from a user or from Firestore goes through `esc()`** before it goes into HTML. Photos go through `photoSrc()`, currency codes through `safeCur()`.
- A friend's change must not redraw a form while someone is typing (`softRender()`).

### 4.5 UX conventions

- Tap a saved expense or payment to see it read-only. The pencil opens editing.
- Own row is "You (name)" and comes first when splitting. Pending invites show "pending" and are not ticked by default.
- Ask to confirm before deleting. Show a short toast after an action.
- Amounts look like `IDR 265,000`. IDR and JPY have no decimals, SGD, MYR, THB and CNY have two.
- Icon buttons need an `aria-label`. Animations respect "reduce motion".
- Copy is short, plain English.

## 5. Before you open a pull request

```sh
node app/dev/model.test.mjs
node app/dev/core.test.mjs
cargo test --manifest-path app/core/Cargo.toml
```

- Try it with the fake Firebase (`?fake`, see [AGENTS.md](../AGENTS.md)). Never use a real person's account or data.
- This repository is public: no secrets, emails, real names or real receipts in code, tests or screenshots.
- Keep the change small. Note any effect on security ([THREAT-MODEL.md](../THREAT-MODEL.md)), on the screens, and on the free plan limits (1 GiB stored, 50k reads, 20k writes, 20k deletes a day).
