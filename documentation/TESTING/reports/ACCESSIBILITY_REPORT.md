# Accessibility, 2026-12-26

Checked against WCAG 2.2 AA with axe-core 4.14 in Chromium: **no violations** in the final run.

| Checked | How | Result |
|---|---|---|
| Customer: campaign page, number, error, code, details, wheel, result | axe | 0 violations |
| Admin: sign-in, 16 pages, 3 forms showing errors | axe | 0 violations |
| Playing from start to gift without a mouse | keyboard test | Pass |
| Dialog: takes the focus, keeps it, closes with Escape, gives the focus back | keyboard test | Pass |
| A title for each page (2.4.2) | test | Failed before (BUG-009), passes now |
| Less movement, if the device asks for it | all tests run with this setting | Pass |

A program finds only some problems. **Not done:** a person using a screen reader (NVDA, VoiceOver, TalkBack), 200% text size, and other brand colours than the default and those checked for version 0.14.0.
