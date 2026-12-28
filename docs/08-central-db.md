# Split Pay 2.0 — one central database (design)

Written 07 Dec 2026. Status: **built as version 2.0.0 (07 Dec 2026)**, tested on the PC with a pretend Firebase (`app/dev/fake-firebase.js`); not yet tested on real phones. Security rules: [`firestore.rules`](../firestore.rules), which must be published in the Firebase console for 2.0 to work.

## Why

In 1.x every phone keeps its own copy of the data and its own list of names, and copies are merged afterwards. Two phones can each create "Juju", so the same friend shows up twice, and phones can disagree. 2.0 fixes this at the root.

## Decisions (07 Dec 2026, Raymond)

| # | Decision | Choice |
|---|---|---|
| 1 | Where the database lives | **Firebase (Firestore) is the only source of truth.** Each phone keeps Firestore's own offline cache, so the app opens and records expenses without signal; changes upload when the signal is back. |
| 2 | Log-in | **Always required** (already true since 20 Nov 2026). New in 2.0: your name comes from your account profile, not from the phone. |
| 3 | Adding friends | **Invite links only**: a group link and a slot link. No search, so nobody can look up other accounts. (A personal friend link was planned, then dropped with decision 7: it has no use without non-group expenses.) |
| 4 | Someone who hasn't joined yet | **Pending invite slot**: shown as "Invite 1 (pending)", with its own link. When the friend registers through it, the slot becomes their account. |
| 5 | Current data | ~~Guided move~~ → **Fresh start** (changed 07 Dec 2026: nobody uses the app for real yet). 2.0 starts empty. On first log-in, the 1.x data on the phone is uploaded as an online backup and can still be downloaded as a file from Account. |
| 6 | Release | ~~Test copy first~~ → **Straight to the real project** (changed 07 Dec 2026: no real users yet, so there is nothing to protect). |
| 7 | Non-group expenses | **Removed.** Every expense lives in a group. The Friends tab lists only **joined friends**: accounts you share at least one group with. Nobody appears there from a typed name. |

## Picture

```mermaid
flowchart LR
    R[Raymond's phone<br>cache] <--> FS[(Firestore<br>one source of truth)]
    J[Juju's phone<br>cache] <--> FS
    N[Nico's phone<br>cache] <--> FS
```

```mermaid
erDiagram
    PROFILE ||--o{ GROUP : "member of (memberUids)"
    GROUP ||--o{ SLOT : "has pending invites"
    GROUP ||--o{ ITEM : contains
    GROUP ||--o{ PHOTO : contains
    PROFILE ||--o{ HINT : "private notes on slots"
```

## Who a "person" is

| Kind | ID | Name shown | Created by |
|---|---|---|---|
| **Account** | the Firebase user ID (`uid`) | the name in their own profile | the person, when they register |
| **Slot** (pending invite) | `s_` + 20 random characters | "Invite 1 (pending)"; the creator also sees their private hint | a group member |

There is no third kind. Nobody can type a name for someone else, so a duplicate can't be created.

**A claimed slot is an alias, not a rewrite.** When Nico registers through slot `s_abc`, the group records `claims: { s_abc: <Nico's uid> }`. Old expenses keep saying `s_abc`; the app reads them as Nico. Nothing is rewritten, so no expense can be half-moved if the signal drops, and the history stays exactly as it was entered. The Rust core gets the resolved IDs, so its maths does not change.

## Firestore layout (new collection names, so 1.x data is never touched)

| Path | One document is | Who can read | Who can write |
|---|---|---|---|
| `profiles/{uid}` | name (1–30 chars), colour | any signed-in user who knows the uid (no listing) | only that account |
| `users/{uid}/hints/{slotId}` | your private note for a slot ("was Juju") | only that account | only that account |
| `users/{uid}/backups/…` | online backups (as in 1.x) | only that account | only that account |
| `groups2/{gid}` | the group: name, type, settings, `memberUids`, `slots`, `claims`, `inviteCode`, `ownerUid` | members | see rules below |
| `groups2/{gid}/items/{id}` | one expense or payment | members | members, checked (see below) |
| `groups2/{gid}/photos/{id}` | one receipt photo (small JPEG, as in 1.x) | members | members |
| `meta/app` | `minVersion`, so old copies can say "please update" | anyone | nobody (console only) |

Old `groups/…` (1.x) becomes read-only on switch day and is deleted 30 days later.

### Group document

```text
name, type, simplify, whiteboard, tripStart, tripEnd, deleted
ownerUid
memberUids       [uid, uid, …]                        accounts in the group now
pastUids         [uid, …]                             accounts that left (old expenses still name them)
leftAt           { uid: serverTimestamp }             when each departed member left (mandatory on leave)
slots            { s_abc: { createdBy, code, revoked, n } }  pending invites
claims           { s_abc: uid }                       which account a slot became
joins            { uid: { code, slot, at } }          proof each joiner had a valid link
inviteCode       16–40 random characters              for the group link
inviteRotatedAt  serverTimestamp                      last time the owner reset the group link
slotOp           { slot, action, uid? }               last slot change (add / revoke / rotate / link / purge)
updatedAt        server time      updatedBy  uid
```

The people of a group are `memberUids` plus every slot that is not revoked or claimed.

**Why `joins` and not one `lastJoinCode` like 1.x:** in 1.x, once the first friend joins, `lastJoinCode` already equals the invite code, so a later joiner who knows only the group ID (not the code) passes the check. Risk is low (the group ID is normally only seen together with the code), but 2.0 closes it: each joiner writes their own entry stamped with server time, so the proof can't be inherited.

### Item document (expense or payment)

Same fields as 1.x (`desc`, `amount`, `currency`, `payers`, `shares`, `from`, `to`, …), plus:

| Field | Why |
|---|---|
| `kind` | `expense` or `payment` |
| `ids` | every person the item names. The rules check each one is in the group, so an item can't name a stranger. |
| `createdBy`, `updatedBy` | who added it and who changed it last (shown in the expense, and in Activity) |
| `updatedAt` | **server time**, not phone time, so a phone with a wrong clock can't win every edit |

## The flows

**Create a group.** You become owner and the only account member. Add people as slots ("Invite 1", "Invite 2"), and optionally write a private hint for each.

**Group link** (`#/join/{gid}/{code}`). Someone opens it → logs in or registers → is added to `memberUids`. Good for "anyone in this chat, come in".

**Slot link** (`#/slot/{gid}/{slotId}/{code}`). Meant for one person → they log in or register → the slot is claimed by them, and all of its expenses become theirs. Good for "Nico, this is you".

**Wrong link used.** If Nico joined with the group link although a slot was waiting for him, the slot's creator (or the group owner) taps the slot → **"This is Nico"** → the slot is linked to his account. Allowed only to an account that is already in the group, and only once.

**Friends tab.** Not stored anywhere: the app lists every account you share at least one group with, each with their own profile name. Slots never appear there (they show only inside their group, as "Invite 1 (pending)"). One person = one row, so duplicates can't happen.

**Leave a group.** A member removes only themselves (not the owner). The app blocks this while they still owe or are owed money. Leaving records `leftAt[uid]` at server time and moves the uid to `pastUids`; a departed member cannot rejoin with the old link or claim a slot, and can only rejoin via the group link after the owner resets it (`inviteRotatedAt > leftAt[uid]`).

## What the rules enforce (the old review finding f)

- Only members read a group, its items and photos.
- **Joining needs proof**: the group code, or the slot's own code. A joiner can add only themselves. Past members cannot claim a slot or rejoin via an old group link until the owner rotates `inviteCode` after `leftAt[uid]`.
- Members can edit group settings and add slots, but only the slot creator or owner can revoke, rotate, or link a slot; only the group owner can soft-delete the group, reset the group link, or purge a revoked unclaimed slot.
- **Every item is checked**: strict field allowlist, non-reserved `itemId`/`photoId`, integer amount `1..1e15`, three-letter currency, 1–50 people all in the group, payment `from != to` and `ids.size() == 2`, `updatedBy` is you, time is server time, `createdBy`/`kind`/`groupId`/`createdAt` immutable, no edits on deleted groups.
- **Photos are write-once**: raster base64 WebP/JPEG/PNG data URLs up to 250,000 chars (`allow update: if false`), deletable by members.
- Profiles: only you can change your own name. Private `users/{uid}` allows only `hints/{slotId}` and `backups/{backupId}` (plus `parts/0..19`).
- Nothing is hard-deleted (except photos); deleting sets `deleted: true`.

Not enforced by rules (checked by the app instead), because rules can't loop over lists:
- that the shares add up to the amount (the Rust core does this);
- entries beyond index `0` of `payers`, `shares`, `photos`, items inside `receipt.items`, and values inside `input` maps;
- whether a purged slot is still referenced by historical items (no UI calls `purge` yet).

Rules check status 27 Dec 2026: **70/70 allow/deny assertions passed** against the real local Firestore Emulator (`cloud-firestore-emulator-v1.23.0.jar`, OpenJDK 25, `firebase-tools@16.0.1`), including expenses with `receipt` + `input` + 3 `photos` under Firestore's 1,000-expression cap. Ready for Raymond to paste and **Publish** in the Firebase Console (`Firestore → Rules`).

## Offline

Firestore's offline cache (`persistentLocalCache`) keeps every group you're in on the phone. Without signal you can open the app, see balances and add expenses; they show "waiting to upload" until the signal is back. The only thing that needs signal is the very first log-in on a new phone.

## Fresh start (decision 5, revised)

1. 2.0 opens → log in → if the phone still holds 1.x data, it is uploaded once as an online backup (`users/{uid}/backups`) and kept on the phone.
2. Account → **Download your 1.x data** saves it as a file at any time.
3. Everything else starts empty: create groups again, invite people with links.

## Release (decision 6, revised)

| Step | What | Who |
|---|---|---|
| 2.0-a | Build 2.0 against the real Firebase project `split-pay-5cf1a` | Claude |
| 2.0-b | Publish `firestore.rules` (now the 2.0 rules) in the Firebase console: Firestore → Rules → paste → Publish. Firebase checks the syntax there. | Raymond |
| 2.0-c | Push 2.0 to GitHub Pages | Claude, after Raymond says push |
| 2.0-d | Raymond + one friend try it on real phones: register, group link, slot link, offline expense | Raymond + friend |
## Costs (free Spark plan)

Limits: 50,000 reads and 20,000 writes a day. With the offline cache a phone reads only what changed. A group of 10 people adding 30 expenses a day uses a few hundred reads. No paid plan needed; push notifications (Blaze or Cloudflare) stay a separate decision.
