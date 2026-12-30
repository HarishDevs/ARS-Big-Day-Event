# Thank-you message on WhatsApp

When staff mark a gift as given, the customer gets one WhatsApp message through CEOITBox: the gift was received, thank you, and two buttons (D36). It is off until a Super Admin switches it on.

## 1. Submit the template

WhatsApp only delivers messages like this from an approved template. Submit it in CEOITBox, or in Meta's WhatsApp Manager for the same account:

| Field | Enter |
|---|---|
| Name | `bigday_gift_received_v1` |
| Language | English (`en`) |
| Category | Utility. WhatsApp may change it to Marketing because of the group button; that can cost more and has other rules |
| Header, footer | None, or a footer such as `ARS Green Steel` |

Body, exactly with these three places:

```
Hello {{1}}, thank you for taking part in ARS Big Day!

We confirm that you have received your gift: {{2}}, from {{3}}.

Thank you for choosing ARS Green Steel. We look forward to seeing you again.
```

Examples for the reviewer: `{{1}}` Kumar, `{{2}}` Steel bottle, `{{3}}` ARS Big Day.

Buttons, both of the kind "Visit website" with a fixed (static) address:

| Button | Address |
|---|---|
| `Join our group` | `https://bigday.arssteels.net/join` |
| `Visit our website` | `https://bigday.arssteels.net/website` |

Do not put the WhatsApp group link in the button itself: WhatsApp is reported to refuse templates with buttons that link to WhatsApp. `/join` shows a page in the customer's language with a button that opens the group. Both real links are kept under Settings, so they can change without a new approval.

## 2. Switch it on

In the admin site, **Settings**, as a Super Admin:

1. **WhatsApp**: the CEOITBox API key must be there. It is the same one as for sign-in codes.
2. **Thank-you message**: the template name and language as approved, the invitation link of the group or community, and the ARS website. Save.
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
