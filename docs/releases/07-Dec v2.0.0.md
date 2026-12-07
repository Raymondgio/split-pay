# 07-Dec v2.0.0

Not pushed yet · Will be live at `https://raymondgio.github.io/split-pay/` · One central database (design: [docs/08-central-db.md](../08-central-db.md))

## Before you push: publish the new rules

2.0 reads and writes new places in Firebase (`groups2`, `profiles`, `users/{uid}/hints`). The 1.x rules block all of them, so **2.0 does not work until the new rules are published**:

Firebase console → project `split-pay-5cf1a` → Firestore Database → Rules → paste all of [`firestore.rules`](../../firestore.rules) → Publish.

The old 1.x `groups` data stays readable but can no longer be changed.

## What changed in the app

- **One source of truth.** Firebase holds every group, person, expense and payment. Phones keep an offline copy and show exactly what Firebase has, so two phones can no longer disagree, and no friend appears twice (the Juju ×2, Nico ×2, Joeky ×2 problem).
- **Names come only from the person.** Every person is an account with their own name. You can no longer type a friend's name into the app.
- **Pending invites.** Someone who hasn't joined yet is a slot shown as "Invite 2 (pending)". You can split with them right away. Each slot has its own link; whoever signs up through it takes over that slot and everything under it, under their real name. You can give a slot a private note ("Nico"), visible only to you.
- **"This is…"**: if the person already joined another way, tie the slot to them. Their share moves to their account.
- **Group link**: anyone with it joins as a new person.
- **Add a friend** to a new group: only people you already share a group with.
- **Leave a group** once you are settled up. Your name stays on old expenses.
- **Friends tab** lists only accounts you share a group with, plus their groups.
- **Removed:** non-group expenses, adding a friend by name, restore from a backup file, the "Which one are you?" claim screen.
- **Fresh start:** 1.x data on this phone is not moved over. It is uploaded once to your online backups, and you can download it from Account → "Download your 1.x data".
- Onboarding asks only for your name. Sign-up text: "Use any email you can open…".
- Offline cache renamed to `split-pay-v7`.

## Checked (on the PC, with a pretend Firebase: `app/dev/fake-firebase.js`, 3 browser tabs as 3 phones)

- Sign-up and naming: A (Raymond) signed up and his 1.x data was uploaded to backups.
- Bali group with 2 invite slots (one with the note "Nico"); a 300 IDR dinner split 3 ways.
- B opened the slot link and signed up as Nicolas. He took over the slot and saw "You owe Raymond IDR 100". A's screen changed "Nico" to "Nicolas" live. Friends shows only Nicolas.
- Wrong invite code: clear error. C (Charlie) joined with the group link.
- A tied "Invite 2" to Charlie with "This is…". Charlie then owed IDR 100.
- Add and remove an invite from group settings.
- Charlie recorded a 100 IDR payment, and both phones show it. Charlie left the group (moved to past members) and disappeared from A's Friends tab.
- No console errors on any of the 3 phones.
- Syntax check of all changed JS; 12 unit tests of the data logic (`node app/dev/model.test.mjs`) passed.

Fixed during testing:
- The join screen lost the invite link on a phone holding another account's data.
- A hidden tab never redrew.
- Settings didn't redraw after "This is…", Add or Remove.
- Editing an old expense after someone left dropped that person's share.

## Not checked

- Real Firebase: the rules have not been checked by Firebase itself yet (the console shows any error when you publish). Nothing has run against the real project.
- Real phones: two real accounts on two phones, offline then back online, receipt photos, the share sheet.
