# Memory

What the project is, where it stands, and what is still open.
Decisions go in [DECISIONS.md](DECISIONS.md). Stack, environment and API go in [TECHNICAL.md](TECHNICAL.md).

Last updated: 2026-12-25

## Project

- ARS Big Day: dealer campaigns, gift inventory and Spin & Win for ARS Green Steel.
- Full requirements: [MASTER_SPEC.md](documentation/BRD/MASTER_SPEC.md). Read the relevant section before each phase.
- `ARS_Big_Day_Spin_Wheel_v3.html` is the earlier single-file version. Keep it: Phase 5 reuses its wheel and gift pictures.

## Current state

- Phase 1 (Foundation) is complete locally.
- Phase 2 (Authentication) is built and tested locally with test services. To complete it: a real Firebase project (Q2) and an SMS gateway (Q3).
- Phase 3 (Master data) is complete locally: dealers, gifts, pictures, campaigns, wheel set-up and branding.
- Phase 4 (Inventory) is complete locally: stock, history, transfers, reservation and gift collection.
- Phase 5 (Customer application) is complete locally: campaign page, code, registration, spin, result and QR posters. Real customers need the SMS gateway (Q3).
- Phase 6 (Salesforce) is built and tested locally against a stand-in. Nothing has been sent to the real Salesforce. To complete it: Q6.
- Phase 7 (Dashboards and reports) is complete locally: a home page per role, six reports with Excel downloads, and the audit log.
- Phase 8 (Testing and hardening) is complete locally: 134 tests, a browser test and a load test. See the [testing guide](documentation/TESTING/README.md). Speed on GoDaddy is not measured.
- Next: Phase 9 (Production deployment). It needs Q1, Q2, Q3 and Q6.
- Details and what is unverified: [PROGRESS.md](documentation/PROGRESS.md).
- Nothing is deployed. The folder is a Git repository, branch `main`. Not pushed to GitHub yet (Q13).

## Open questions

| ID | Question | Needed for |
|---|---|---|
| Q1 | Results of the [hosting check](documentation/DEPLOYMENT/HOSTING_CHECK.md) | Confirming the design |
| Q2 | Firebase project details | Phase 2, live admin sign-in |
| Q3 | When to connect SmartPing. Skipped for now (D12). Its password was shared in chat, so it must be changed first and kept only in `.env`. | Phase 2, live customer OTP |
| Q4 | Confirm or change defaults P1 to P12, P14 to P26 and P28 to P30 in `DECISIONS.md` | P2, P4, P7, P8, P11, P12 and P14 to P22 affect Phases 2 to 5 |
| Q5 | Keep the v3 form's influencer, influencer type, site address and immediate requirement fields? The spec does not list them. They can be added to a campaign as extra questions, without new code. | Phase 5 content |
| Q6 | In Salesforce: a new unique external ID text field on Lead, and a connected app (steps in [SALESFORCE.md](documentation/DEPLOYMENT/SALESFORCE.md)). Lead field names were read on 2026-12-25. | Phase 6, live leads |
| Q10 | Confirm the lead mapping (P24), and whether to also fill `Scheme_Event_Name__c`, `Lead_Type__c`, `Dealer_Code__c` or `Preferred_Dealers__c` | Phase 6, live leads |
| Q11 | Does Salesforce block or allow a lead whose mobile number already exists? A blocked lead shows as failed here. | Phase 6, live leads |
| Q8 | Is P18 right for QR codes, and who prints them? | Printing |
| Q9 | Approved wording for the consent line and "How your details are used". The current text is Claude's draft. | Going live |
| Q12 | How long to keep used SMS codes and ended customer sessions? They hold encrypted mobile numbers and are never deleted now. | Going live |
| Q13 | GitHub: the chosen repository is public and the account on this computer can only read it. Make it private, and give the account write access? | Pushing the code |
| Q7 | Campaign dates, dealers, gifts, quantities, terms | Phase 5 content |

## Log

- 2026-12-25: Read the v3 page. Created the project records.
- 2026-12-25: Received the master spec. Wrote the plan and completed Phase 1 locally.
- 2026-12-25: Built Phase 2 without the SMS gateway.
- 2026-12-25: Completed Phase 3 locally.
- 2026-12-25: The user changed who manages what (D13 to D16). Completed Phase 4 locally.
- 2026-12-25: Completed Phase 5 locally.
- 2026-12-25: With the user's agreement, read the Lead field definitions in Salesforce (no records). Built Phase 6.
- 2026-12-25: Completed Phase 7 locally. Corrected the Salesforce stand-in in the tests: it ended earlier sign-ins, which made one test fail now and then.
- 2026-12-25: The user chose full mobile numbers in downloads (D17).
- 2026-12-25: Completed Phase 8 locally. Added a content security policy to the website and a "very busy" reply when the database cannot keep up.
- 2026-12-25: The user asked to put the project on GitHub. Checked the files for secrets and committed them locally.
