# 08-Dec v2.1.0

Pushed: 8 Dec 2026 · Live at `https://raymondgio.github.io/split-pay/` · Invites redesigned after comparing with Splitwise (decided with Raymond on 8 Dec)

## What changed in the app

- **Create a group with just a name and type.** The "how many invites (0–6)" step and the invite notes are gone. You can create a group alone.
- **"You're the only one here!" card** on a group with one member, with **+ Add group members** and **Share group link**.
- **New screen: Add group members** (from the card, or Group settings → Members):
  - type a full email → **Invite … by email** opens your own mail app (Gmail, Outlook, any) with the subject and group link filled in; you press Send;
  - **Pick from contacts** (only where the phone allows it: Chrome on Android) → opens your mail app for the picked people; contacts without an email get a message to share the link instead;
  - **Share group link** (WhatsApp, Telegram, copy);
  - **Friends from your groups** with an **Add** button (added at once, no link needed).
- **Email verification.** A new account gets a "verify your email" link from Firebase straight away. Until it is clicked, a **Verify your email** card shows on Groups, the group page and Account, with **Send link / Send again** and **Done**. Nothing is blocked meanwhile. Coming back to the app checks again by itself.
- Group settings: "Add a friend", "Invite someone new" and the per-person invite text are removed. Pending invites made in 2.0 still show and still work (Send their link, This is…, Remove).
- "1 people" now reads "1 person".
- Offline cache renamed to `split-pay-v9`.

No change to `firestore.rules`, so nothing to publish in the Firebase console. Firebase stays on the free plan: verification emails are about 1,000 a day free; invite emails are sent by your own mail app, not by Firebase.

## Checked (PC, pretend Firebase, phone-size screen)

- Sign-up sends one verification email. "Done" before verifying says "Not verified yet"; "Send again" sends another; after verifying, "Done" removes the card.
- New group "Test" with name only → opens with the "only one here" card.
- Add members: typing "nico" shows "No friend called…"; typing a full email shows "Invite … by email"; no contacts button on a PC (correct).
- A second account opened the group link, signed up and landed in "Test"; the card is gone once there are 2 people.
- In a new group, Nico appears under "Friends from your groups"; **Add** put him in the group.
- Group settings render with the new button; no console errors. Syntax check and 12 unit tests passed.
- The mail link was built and checked separately (subject, body and link survive encoding). It was not opened on the PC, so as not to start a real mail app.

## Not checked

- Real phones: the mail app opening, the Android contact picker, and the real Firebase verification email (and whether it lands in spam).
- The real Firebase rules engine (no Java for the emulator). Only existing writes are used, so the rules should not change anything.

## Known, not changed

- Group links cannot be reset if one leaks: the rules forbid changing the invite code. Adding "Reset link" needs a rules change and publishing.
- Accounts made before 2.1 also see the verify card (they never got a link); "Send link" fixes it.
- Reloading the page on a group screen goes back to Groups (already so in 2.0).
- The rules let any member of a group delete it; the app shows Delete only to the owner.
