# Thank-you message on WhatsApp

When staff mark a gift as given, the customer gets one WhatsApp message through CEOITBox: the gift was received, thank you, and two buttons (D36). It is off until a Super Admin switches it on.

## 1. Submit the template

**Submitted by the user, seen on 2026-12-31:** `bigday_gift_received_v1`, English (`en`), Utility, waiting for approval. Its places fit what the app sends. It differs from the text below: without bold text and without "Warm regards, Team ARS Green Steel", with the footer `ARS Green Steel`, and with the website button only. The user does not want a group button (D44), so `Join our group` below is not used. Not confirmed: that its button leads to `https://bigday.arssteels.net/website`.

WhatsApp only delivers messages like this from an approved template. Submit it in CEOITBox, or in Meta's WhatsApp Manager for the same account:

| Field | Enter |
|---|---|
| Name | `bigday_gift_received_v1`; for another version a new name |
| Language | English (`en`) |
| Category | Marketing is the likely one: the text also speaks of future business, and one button leads to a group. Utility can be tried, but WhatsApp may refuse it or change it. Marketing can cost more, and customers can switch such messages off |
| Header, footer | None. The text already ends with the name of the team |

Body, the user's text of 2026-12-31, exactly with these four places. WhatsApp makes text bold with one star on each side, not two:

```
Hello {{1}}! 🎉

Thank you for being a part of *{{2}}!*

We are truly happy to have you as part of this wonderful celebration and delighted to confirm that you have received your gift – *{{3}}*, from *{{4}}*. 🎁

Your association and trust mean a lot to us. We sincerely appreciate your connection with *ARS Green Steel*.

We look forward to staying connected, strengthening our relationship and creating many more opportunities for successful business partnerships in the future.

*We are happy to have you with us and look forward to growing together!* 💚

Warm regards,
*Team ARS Green Steel*
```

| Place | What the app fills in | Example for the reviewer |
|---|---|---|
| `{{1}}` | Name of the customer | Kumar |
| `{{2}}` | Name of the campaign | ARS Big Day |
| `{{3}}` | Name of the gift | Steel bottle |
| `{{4}}` | Name of the campaign, again | ARS Big Day |

The app sends these four values, in this order, only since version 0.21.0. Versions 0.19.0 and 0.20.0 send three in another order: do not switch the message on with them.

Buttons, both of the kind "Visit website" with a fixed (static) address:

| Button | Address |
|---|---|
| `Join our group` | `https://bigday.arssteels.net/join` |
| `Visit our website` | `https://bigday.arssteels.net/website` |

Do not put the WhatsApp group link in the button itself: WhatsApp is reported to refuse templates with buttons that link to WhatsApp. `/join` shows a page in the customer's language with a button that opens the group. Both real links are kept under Settings, so they can change without a new approval.

## 2. Switch it on

In the admin site, **Settings**, as a Super Admin:

1. **WhatsApp**: the CEOITBox API key must be there. It is the same one as for sign-in codes.
2. **Thank-you message**: the template name and language as approved, the ARS website and, if the template has a button for it, the invitation link of the group or community. Save.
3. **Send me a test message**. Look at the text on the phone and press both buttons.
4. Tick "Send a WhatsApp message when a gift is given" and save.

## What to expect

- Staff never wait for WhatsApp, and a gift counts as given even if the message fails.
- Under Gift collection, with the status "Given", each gift shows whether the message was sent. "Sent" means that CEOITBox accepted it, not that the customer has read it.
- If CEOITBox is busy or cannot be reached, it is tried up to 6 times within about an hour. A refusal, for example a number without WhatsApp, is not repeated by itself.
- If no answer came, the message may have arrived, so it is not repeated by itself either. Staff can press "Send again".
- Gifts given while it was off get no message by themselves. Staff can press "Send thanks" for each one.
- Messages that could not go out within two days are dropped.

## Before the first real campaign

- The consent and privacy texts do not mention WhatsApp messages yet. WhatsApp asks that people agree to them first. A Super Admin can change both texts under Settings (Q9).
- In a WhatsApp **group**, members can see each other's numbers; `/join` says so. In a **community**, members of the announcement group cannot, so a community protects customers better.
- The daily limit of the WhatsApp number is shared with the other ARS systems (Q15).
