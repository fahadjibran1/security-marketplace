# S4 iOS 1.3.0 (25): App Store Connect "App Privacy" selections

Status: **ready for owner approval. Not published in App Store Connect.** Not legal advice.
This document supersedes `S4_APPLE_PRIVACY_WORKSHEET.md`, which predates the camera, push and screening features.

Evidence:
- the shipped IPA (EAS b8d5c2ea, SHA-256 c9e1b279…2fbd7b; see `S4_IOS_1.3.0_25_RELEASE_RECORD.md`);
- the mobile source at eb5d89c;
- the production backend 7e0b8c9;
- the Google Play Data Safety FINAL rev2 (1 Dec 2026), so that both stores say the same thing wherever the platforms behave the same.

Apple's definitions (https://developer.apple.com/app-store/app-privacy-details/):
- **Collect:** transmitted off the device so that S4 or its partners can access it for longer than is needed to service the request in real time.
- **Linked:** connected to the user's identity, here their S4 account.
- **Tracking:** linking S4 data with other companies' data for advertising, or sharing it with data brokers.

## The checks requested on 3 Dec 2026

### Sensitive Info: recommended **Yes** (optional, App Functionality, linked, not tracking)
Apple's examples: racial or ethnic data, sexual orientation, pregnancy or childbirth, disability, religious or philosophical beliefs, trade union membership, political opinion, genetic information, biometric data.

| Source in S4 | What it holds | Sensitive under Apple's list? |
|---|---|---|
| Screening (`screening.dto.ts`) | Legal name, previous names, date of birth, **nationality**, address history, SIA licence type, employment/education/overseas history, referees | No structured field for any listed category. Nationality is not racial or ethnic data. |
| Screening evidence (`EvidenceCategory`) | Uploaded **identity**, address, right-to-work, SIA, employment and reference documents | ID images show a face, but S4 does no face matching and no biometric processing, so they are not biometric data. They may show nationality or immigration status. |
| Compliance documents (`GuardDocumentType`) | SIA licence, right to work, ID proof, training, driving licence | Same as above |
| Leave (`Sickness` type) | An optional **free-text reason** | **Yes, potentially.** A Guard explaining an absence may write about pregnancy or a disability. |
| Incidents, Welfare, Log Book | Free text; one incident category is "health_safety" (workplace safety, not medical) | Incidental only |

The app asks for no listed category directly. However, the sickness reason is a field whose purpose is to explain an absence, and it can hold pregnancy or disability information. Declaring Sensitive Info is the safer answer, and it costs only one more line on the label. Health is declared separately for the same field.

If you and your legal adviser decide it is incidental, choose No instead. That decision is yours; I have not made it.

### Product Interaction: **Yes**
The backend records what users do in the app:
- the audit log, with 167 action types, each holding the actor, IP address and user agent;
- shift accept and decline;
- welfare responses;
- notification read receipts (`markNotificationRead`);
- session last-used times.

These are used for accountability and security, which Apple's "App Functionality" purpose covers. There is no analytics use.

### Device identifiers: collected **only after notification permission**
- `attemptRegistration` returns `denied` before any token is fetched when permission is not granted (`src/services/pushNotifications.ts:130-134`).
- Only after permission does the app:
  - fetch the APNs device token;
  - call Expo's `getExpoPushTokenAsync`, which sends Expo the APNs token and Expo's random installation ID;
  - send S4 the Expo push token, platform and app version (`POST /push-devices`).
- There is no automatic Expo server registration (`setAutoServerRegistrationEnabledAsync` is unused). The token-rotation listener only fires once a token exists.
- The binary has no IDFA (`ASIdentifierManager`) and no IDFV call, and there is no Firebase on iOS.

Answer: **Device ID: Yes, linked, App Functionality.** It is collected only when the user allows notifications.

### Linked versus not linked
**Everything S4 collects is linked:**
- every API call is authenticated;
- push tokens are stored against the user;
- audit entries name the actor.

S4 collects nothing that is not linked, so no type goes under "Data Not Linked to You".

### Tracking versus operational processing
**No tracking.**
- There are no advertising or analytics SDKs, no IDFA and no AppTrackingTransparency.
- `NSPrivacyTracking` is false.
- Nothing is sold or given to data brokers.

The following are operational processing, not tracking:
- Clients of a company see a Guard's name, Book On/Off times and incident text in the client portal.
- Expo and Apple deliver push notifications as service providers.

### Collection purposes
Apple's purposes are Third-Party Advertising, Developer's Advertising or Marketing, Analytics, Product Personalization, App Functionality and Other Purposes.

S4 uses **App Functionality only**. Apple defines it to include authentication, security and fraud prevention, which covers attendance verification and the audit log.

There is no Analytics purpose on iOS. On Android, Analytics applies only because of Google ML Kit, which the iOS build does not contain.

### Android versus iOS
| Item | Google Play (Android 29) | App Store (iOS 25) | Why |
|---|---|---|---|
| Diagnostics | Yes (ML Kit) | **No** | ML Kit is not in the IPA |
| Device IDs | Required: Firebase FID, ML Kit IDs, Expo token | **Optional, Expo token only** | No Firebase or ML Kit on iOS; the token exists only after permission |
| Analytics purpose | Yes (ML Kit, shared with Google) | **No** | Same reason |
| Sharing | Name, app interactions and UGC shared with clients; diagnostics and IDs shared with Google | Apple's label has no "shared" field; client access is App Functionality | Different label models |
| Sensitive Info | Play has no equivalent category; Health declared | **Yes (recommended)** plus Health | Apple has a separate category |
| Every other type | Same | Same | Same code and backend |

## App Store Connect: exact selections

### Screen 1: "Data Collection"
Select **"Yes, we collect data from this app"**.

### Screen 2: data types (tick exactly these)
| Category | Tick |
|---|---|
| Contact Info | Name · Email Address · Phone Number · Physical Address · Other User Contact Info |
| Health & Fitness | Health *(not Fitness)* |
| Financial Info | Payment Info · Other Financial Info *(not Credit Info)* |
| Location | Precise Location · Coarse Location |
| Sensitive Info | Sensitive Info *(recommended; see above)* |
| Contacts | *(none)* |
| User Content | Photos or Videos · Other User Content *(not Emails or Text Messages, Audio Data, Gameplay Content or Customer Support)* |
| Browsing History, Search History | *(none)* |
| Identifiers | User ID · Device ID |
| Purchases | *(none)* |
| Usage Data | Product Interaction *(not Advertising Data or Other Usage Data)* |
| Diagnostics | *(none)* |
| Surroundings, Body | *(none)* |
| Other Data | Other Data Types |

### Screen 3: for **each** ticked type, answer identically
1. **Purposes:** tick **App Functionality** only.
2. **"Is this data linked to the user's identity?"** **Yes.**
3. **"Do you or your third-party partners use this data for tracking?"** **No.**

### What each type covers
| Type | Covers |
|---|---|
| Name | Guard and staff names, screening legal and previous names |
| Email Address | Account email, used for sign-in, verification and reset |
| Phone Number | Guard phone, required at registration |
| Physical Address | Screening address history, company address |
| Other User Contact Info | Emergency contact; referees' names, emails and phones |
| Health | The optional "Sickness" leave reason |
| Payment Info | Guard bank details for payroll (shown masked to the employer; no money moves) |
| Other Financial Info | Pay rates, timesheet pay, payroll set-up, tax code |
| Precise Location | One foreground reading at Book On, at sites that require it |
| Coarse Location | The same reading when the user turns off iOS "Precise Location" |
| Sensitive Info | Free-text sickness reasons that may mention pregnancy or disability |
| Photos or Videos | In-app patrol photos; image uploads for screening and compliance |
| Other User Content | Log Book, incidents, Welfare text, timesheet notes, in-app messages and reasons, uploaded PDFs |
| User ID | S4 account ID |
| Device ID | Expo push token, only after notification permission |
| Product Interaction | Audit log of in-app actions, shift responses, read receipts, session last-used |
| Other Data Types | SIA licence number and expiry, date of birth, nationality, right to work, NI number and UTR, driving licence, shifts, Book On/Off times |

### Result on the product page
- **Data Linked to You:** every category above.
- **Data Used to Track You:** none.
- **Data Not Linked to You:** none.

## Points for owner or legal confirmation before publishing
1. Sensitive Info: Yes (recommended) or No (see the reasoning above).
2. **IP addresses** in the audit log are kept for security and are not used to work out location. They are therefore not declared as Coarse Location.
3. In-app messages (Emergency and alert text, Need Help, dispute and request-information messages) are declared as **Other User Content**, not "Emails or Text Messages". Apple's description of that type covers email and SMS content.
4. Privacy Policy URL: **https://sfour.co.uk/privacy** (V2.1, live 1 Dec 2026). It also describes Firebase and ML Kit, which are Android-only. That is accurate as written; a one-line "Android only" note would make it exact for iOS.
