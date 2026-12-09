# 09-Dec v2.3.0

Pushed to main on 9 Dec 2026 (PR #1) · "Adjust split" improvements (mockup approved by Raymond on 9 Dec)

## What changed in the app

- **Select all / Deselect all** on "Adjust split" (Equal method). A row above the list shows "2 of 6 ticked" and a checkbox with three looks: empty (nobody), dash (some), tick (everyone). Tapping it ticks everyone; when everyone is already ticked it clears the list.
- **Pending invites are not charged by default.** A new expense no longer ticks unused invites ("Invite 3"), so people who haven't joined don't take a share. You can still tick them by hand or with Select all. Their rows keep the small "pending" label.
- **Your own row reads "You (name)"** and is always first in the list, so it can't be mixed up with another account.
- **Done is greyed out when nobody is ticked**, next to the red "Pick at least one person." hint. The back arrow still works.
- **Unticked rows show "–"** instead of a blank amount.
- Offline cache renamed to `split-pay-v11`.

No Firebase rules change.
