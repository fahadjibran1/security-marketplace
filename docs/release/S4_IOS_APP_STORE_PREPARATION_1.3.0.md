# S4 iOS 1.3.0 (25): App Store preparation (listing, review information, device acceptance)

Status: **prepared, not entered in App Store Connect.** Nothing has been submitted for Beta App Review or App Review.
Plan: **United Kingdom only**, iPhone only (the build is `UIDeviceFamily [1]`), free, **manual release** after Apple approval.
This document contains no reviewer credentials; the owner pastes those into App Store Connect only.

Published URLs (all returned 200 on 3 Dec 2026):

| Use | URL |
|---|---|
| Privacy Policy | https://sfour.co.uk/privacy (V2.1, effective 1 Dec 2026) |
| Terms (EULA, optional) | https://sfour.co.uk/terms |
| Account deletion (web) | https://sfour.co.uk/account-deletion |
| Support URL | https://www.sfour.co.uk/support |
| Marketing URL | https://www.sfour.co.uk |

## 1. App Information (App Store Connect → S4 → General → App Information)
| Field | Value |
|---|---|
| Name | `S4` |
| Subtitle (30 max) | `Security operations, on shift` |
| Bundle ID | com.sfour.s4 (fixed) |
| SKU | s4-ios-001 (fixed) |
| Primary language | English (U.K.) |
| Primary category | Business |
| Secondary category | Productivity |
| Content rights | "No, it does not contain, show, or access third-party content". S4 shows only content created by its users and their companies. **Owner confirms.** |
| Age rating | Answer the questionnaire as in §4 |
| License agreement | Apple's standard EULA, or set the custom EULA to https://sfour.co.uk/terms. **Owner chooses.** |

## 2. Pricing and Availability
| Field | Value |
|---|---|
| Price | Free (no in-app purchases) |
| Availability | **United Kingdom only.** Untick every other country or region. |
| Pre-orders | No |
| Apple silicon Mac and Apple Vision Pro availability | **Off.** S4 is designed for iPhone. |

## 3. Version 1.3.0 page (App Store → iOS App → 1.0, renamed to 1.3.0)
**Version number:** `1.3.0`. The empty record is currently called "1.0"; rename it to 1.3.0 so that it matches the build.

**Promotional text (170 max)**
```
Shifts, Book On, Welfare Checks, patrols and the site Log Book in one place for UK security companies and the Guards they deploy.
```

**Description (4000 max)**
```
S4 is a workspace for UK private security companies and the Guards they deploy.

FOR GUARDS
• See your upcoming shifts and accept or decline shift offers.
• Book On and Book Off at site. Location is checked once, only when you Book On at a site that requires it. S4 never tracks your location in the background.
• Complete Welfare Checks during your shift.
• Patrol your site by scanning checkpoint QR labels, and take patrol photos inside S4.
• Keep the site Log Book, report incidents and raise Site Requests against the shift you are working.
• Raise an Emergency alert to your company with a two-tap confirmation.
• Keep your profile, licence and availability up to date, and delete your account from the app at any time.

FOR SECURITY COMPANIES
• Plan rotas and shifts, manage clients and sites, and link your own Guards.
• Follow live shifts, Welfare Checks, patrols, Emergencies and incidents as they happen.
• Keep an accurate record of attendance, Welfare, patrols, Log Book entries and incidents, with reports you can share with clients.

S4 is for organisations using S4. Guards work for the companies they are linked to.

S4 is not an emergency service. In an emergency, call 999.
```

**Keywords (100 max, comma-separated)**
```
security,guard,shift,rota,welfare,log book,site,patrol,SIA,book on,attendance,incident
```

| Field | Value |
|---|---|
| Support URL | https://www.sfour.co.uk/support |
| Marketing URL | https://www.sfour.co.uk |
| Copyright | `2026 Vesoft Services Limited` |
| Version release | **Manually release this version** |
| Phased release | Optional. Not needed for a UK-only first release. |
| Build | 1.3.0 (25), once Apple finishes processing |
| Screenshots | **Owner action.** iPhone 6.9" (1320 × 2868) or 6.5" (1284 × 2778), 3 to 10 images, taken from the TestFlight build on a real iPhone with the demonstration accounts. The Google Play screenshots are Android web captures at 1080 × 1920 and **cannot be used**. Suggested set: Guard Home with a shift, shift offers, Book On, Welfare Check, patrol scan, incident report, company dashboard. No iPad screenshots are needed (the build is iPhone only). |

Do not claim certified lone-worker monitoring, guaranteed emergency response or background tracking. None of these exist.

## 4. Age rating questionnaire (owner answers; expected answers)
| Question area | Answer |
|---|---|
| Violence, sexual content, nudity, profanity, horror, mature themes | None |
| Alcohol, tobacco or drugs; gambling; contests | None |
| Medical or treatment information | None |
| Unrestricted web access | No |
| User-generated content | Yes, but visible only within the user's own company and its clients. There are no public profiles, no chat with strangers and no public feed. |
| Messaging | Yes, between a Guard and their employing company only |
| Advertising | None |
| Parental controls, age assurance | Not applicable (a workforce app for adults) |

## 5. App Review Information (used for Beta App Review and App Review)
**Sign-in information:** "Sign-in required". Username and password = the **Guard** reviewer account (Guard 36). Paste them with the clipboard commands; neither value is written here:
```
powershell -ExecutionPolicy Bypass -File "$HOME\.s4-pilot-secrets\copy-reviewer-credential.ps1" -Account guard   -Field email
powershell -ExecutionPolicy Bypass -File "$HOME\.s4-pilot-secrets\copy-reviewer-credential.ps1" -Account guard   -Field password
powershell -ExecutionPolicy Bypass -File "$HOME\.s4-pilot-secrets\copy-reviewer-credential.ps1" -Account company -Field email
powershell -ExecutionPolicy Bypass -File "$HOME\.s4-pilot-secrets\copy-reviewer-credential.ps1" -Account company -Field password
```
**This replaces the old TestFlight demo login**, which is not Guard 36.

**Contact information:** first name, last name, phone number and email of the person Apple can reach. **Owner fills this in.**

**Notes (paste, then replace the two bracketed placeholders with the clipboard values):**
```
S4 is a workforce app for UK security companies and their security officers. All data in these accounts is fictional ("S4 Demo Security Services") and isolated from real companies and officers. No payment, email verification or approval is needed. The app is iPhone only.

1. GUARD ACCOUNT (security officer): the username and password above. On the sign-in screen choose "Guard".
- A demonstration shift runs every day from 16:00 to 22:00 UK time (08:00 to 14:00 Pacific) at "DEMO Business Park — Main Gate". During it, tap "Book On". Location is not required at demo sites, so Book On works anywhere; iOS may ask for location "While Using the App" and you can allow or deny it. S4 never uses location in the background.
- While booked on: Welfare Check ("I'm Safe" when one is due, hourly), Incident, Log Book, QR patrol and Emergency. Emergency asks for a second tap and sends a test alert only to the demo company account below. It does not contact emergency services.
- Notifications are optional; allowing them lets the app show Welfare reminders and shift messages.
- Offers: open shift offers can be accepted or declined.
- Compliance: this demo officer deliberately has no SIA licence or right-to-work check on record, so Profile shows "Not eligible". This is intentional: S4 never shows a licence as verified unless a real check exists.
- Account deletion: Profile → Privacy & account → Delete account. Please do not complete it on this account; it is shared by all reviewers and cannot be recreated.

2. COMPANY ACCOUNT: email [COMPANY EMAIL], password [COMPANY PASSWORD]. Choose "Company".
- Dashboard, Shifts, Sites, Patrols, Alerts, Incidents and Jobs show the demo company. Emergencies and Welfare alerts from the Guard account appear here to acknowledge and resolve.
- Outside 16:00–22:00 UK: Shifts → Create shift → site "DEMO Business Park — Main Gate", guard "Demo Guard (Reviewer)", starting now, for up to 4 hours and ending before the next 16:00 UK shift. Then Book On in the Guard account.

QR PATROL: printing checkpoint labels needs a computer. Sign in with the Company account at https://app.sfour.co.uk → Patrols → DEMO Business Park — Main Gate → Checkpoints → Print labels, then scan a label in the Guard app (Patrol → Scan); iOS asks for camera access. With only a phone you can start a patrol, record why a checkpoint could not be scanned, and complete it.

The demo jobs are closed; please do not post jobs.
```

## 6. TestFlight test information (Beta App Review, when you choose to start external testing)
| Field | Value |
|---|---|
| Beta App Description | `S4 for UK security companies and their Guards: shifts and offers, Book On / Book Off, Welfare Checks, QR patrols, Log Book, incidents and Emergency alerts.` |
| Feedback email | support@sfour.co.uk (**owner confirms the mailbox is monitored**) |
| Sign-in and notes | The same as §5 |
| What to Test (build 25) | `1.3.0 (25): first iOS build of S4 1.3.0, iPhone only. Includes the redesigned Guard profile, two-tap Emergency confirmation and in-app account deletion (Profile → Privacy & account). Please test Book On / Book Off, Welfare Checks, QR patrol scanning and notifications.` |

## 7. Demonstration reviewer availability (production, company 11 / Guard 36)
- Daily 16:00–22:00 UK shifts (accepted) run **4 Dec 2026 to 31 Jan 2027**, with an hourly Welfare Check and a patrol required.
- Open morning offers, 09:00–13:00: 16 Dec, 23 Dec, 13 Jan, 27 Jan.
- Coverage ends **31 Jan 2027**. Extend it before then if a review is still pending.

## 8. Physical-device acceptance checklist (TestFlight build 1.3.0 (25), real iPhone)
Run on an iPhone on iOS 15.1 or later with the TestFlight app, during a 16:00–22:00 UK demo shift. Record each result as PASS, FAIL or N/A, with the iOS version and phone model.

| # | Check | Expected |
|---|---|---|
| 1 | Install from TestFlight; About or Profile shows the version | 1.3.0 (25); the icon and name are "S4" |
| 2 | Launch; sign in as the Guard | Guard Home with today's demo shift; no crash; portrait only |
| 3 | Notification prompt | The iOS prompt appears once; **Allow** and **Don't Allow** both leave the app working |
| 4 | Book On | No location prompt at the demo site (location not required); the shift shows as booked on |
| 5 | Location prompt (site that requires location, if one is available) | The "While Using" prompt with S4's wording; no "Always" option is ever offered |
| 6 | Welfare Check due, then I'm Safe | Recorded; the company sees it. With notifications allowed, the reminder arrives as a push. |
| 7 | QR patrol: scan a printed label | The camera prompt shows S4's camera wording; the scan is accepted |
| 8 | Patrol photo | The photo attaches inside S4; nothing new appears in the Photos app |
| 9 | Incident and Log Book entry | Saved; visible to the company |
| 10 | Emergency: tap, then SEND EMERGENCY | A two-step confirmation; the company account receives the alert. Then resolve it as the company. |
| 11 | Book Off | Shift completed |
| 12 | Offers: open the offers list | Morning offers visible; decline or accept works (re-offer afterwards if declined) |
| 13 | Sign out, then sign in again | Works; push is unregistered on sign-out |
| 14 | Company account on the iPhone | Dashboard, Shifts, Alerts and Incidents load at phone width |
| 15 | Account deletion screen (**do not confirm** on the reviewer account) | Profile → Privacy & account → Delete account shows the explanation and confirmation |
| 16 | Links in Privacy & account | Privacy, Terms, Support and Account deletion open the sfour.co.uk pages |
| 17 | Kill the app and reopen | The session restores, or sign-in is shown cleanly |
| 18 | Airplane mode during a shift | Clear offline messages; no crash; recovers when back online |
| 19 | Larger Text (Settings → Accessibility) | Key screens are still usable |

After the run: close any Emergency or incident left open, book off any open shift, and re-offer any declined offer. Use the demo company only.
