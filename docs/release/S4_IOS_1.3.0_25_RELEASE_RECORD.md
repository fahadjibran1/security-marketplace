# S4 iOS 1.3.0 (25): release record

Public data only. This record holds no certificate, private key, provisioning profile, API key, Apple ID or password.
The machine-readable record is `security-mobile-app/release/ios-release.json` (`preparedArtefact`), and
`scripts/pilot-build-provenance.spec.cjs` (BUILD-01O) pins it.

## Source
| Item | Value |
|---|---|
| Branch | `release/s4-1.3.0-ios25` |
| Commit | `eb5d89c0c39095f860c275c10ff619fe804fd5d1` |
| Base | `b37b7c8`, the 1.3.0 Android 29 source. Its mobile app is identical to production c170917/7e0b8c9. |
| Only change | `security-mobile-app/app.json` → `ios.supportsTablet: false` (iPhone only) |
| Local gate | Type-check and the mobile release gate passed: 80/80 on 2 Dec; 82/82 on 3 Dec with these records |
| Dependencies | On 3 Dec: `npm ci` from the unchanged lockfile; `npm ls` clean; `expo install --check` up to date; no version changes |
| Local bundle | `expo export --platform ios` passed (production API host only) |

## Build
| Item | Value |
|---|---|
| EAS build | `b8d5c2ea-f58d-45b0-806a-7c3b4448b026`: production profile, App Store distribution, SDK 54 |
| Built | 3 Dec 2026, 16:56–17:00 UTC. One owner-approved build. The 2 Dec attempt stopped on the local machine (disk full) before upload; it has no EAS record. |
| IPA | `S4-1.3.0-iOS-25.ipa`, 13,534,599 bytes |
| IPA SHA-256 | `c9e1b27926e04305970c4b4e9e84fe5369d632ce9f2d1bce68c6e4fe2d2fbd7b` |
| main.jsbundle SHA-256 | `557f923e0b2874521c08df4bec9646e969fb17f27ab64ebf0860899f726f36fc` (Hermes) |
| Credentials | The existing EAS-managed credentials. Nothing was created, replaced or revoked. |

## IPA verification (from the downloaded file)
| Check | Result |
|---|---|
| Identity | `com.sfour.s4`, "S4", 1.3.0 (25), minimum iOS 15.1, `UIDeviceFamily [1]` (iPhone only) |
| Signing | iPhone Distribution: fahad jibran (SXH4TLU2B5), serial `3933E4689FD03762FE3029E42A6BC3B5`, valid to 17 Jun 2027 |
| Profile | `*[expo] com.sfour.s4 AppStore 2026-10-23T23:54:04.112Z` (B7539588YY, UUID `1f19cdf5-67cd-4e7b-af8b-131c87c13964`). App Store type with no device list; expires 17 Jun 2027. |
| Signed entitlements | `application-identifier` SXH4TLU2B5.com.sfour.s4, `aps-environment` production, `beta-reports-active`, `team-identifier`, `get-task-allow` false |
| Export compliance | `ITSAppUsesNonExemptEncryption` false |
| Purpose strings | Camera and Location When In Use only. No Always or background location, microphone, photo library, Face ID or tracking. No `UIBackgroundModes`. |
| Backend | `https://security-marketplace-api.onrender.com` only. No staging host. The one `localhost` string is the web-only fallback constant. |
| Third-party SDKs | No Firebase, ML Kit, GoogleDataTransport, Sentry, Crashlytics, analytics, IDFA or ATT. QR scanning uses AVFoundation, VisionKit and ZXing on the device. Push uses APNs and the Expo push service. |
| Privacy manifests | The app declares tracking false, no tracking domains, and four required-reason API categories. The SDK manifests declare no tracking and no collected data. |
| Account deletion and safety | In-app account deletion (`/account/deletion/request`), two-tap SEND EMERGENCY, Welfare "I'm Safe", Book On |

## Submission
| Item | Value |
|---|---|
| EAS submission | `0e2a4c14-f113-42af-84b0-50e27549a930`, owner-approved 3 Dec 2026 |
| Target | App Store Connect app `6820632995` (S4, com.sfour.s4), team SXH4TLU2B5 (Vesoft Services Limited) |
| API key | `468TT6N8RB`, the existing key held by EAS |
| Result | EAS: "Your binary has been successfully uploaded to App Store Connect" |
| Apple processing | See the section below |
| Distribution | Internal TestFlight only. Not in external testing. Not submitted for Beta App Review or App Review. |

### Apple processing (read back from App Store Connect)
PENDING: not yet read back. App Store Connect is not signed in on this computer. Update this section once it has been read.

## Known verification limitations
1. The code signature was not validated cryptographically, because `codesign` is not available on Windows. The certificate, profile and signed entitlements were checked; Apple validates the signature on upload.
2. The shipped `main.jsbundle` hash differs from the local `expo export`, which is expected because the build environments differ. The shipped bundle was checked for content.
3. The default iPad icon file stays in the bundle, but `UIDeviceFamily` is iPhone only, so it has no effect.
4. The device acceptance checklist (`S4_IOS_APP_STORE_PREPARATION_1.3.0.md`) has not been run on a physical iPhone yet.

## Build-number safeguard
Build number 25 is now used. `app.config.js` (`assertIosBuildNumberUnused`) refuses another iOS build of app.json 1.3.0 (25).
The next iOS build needs 26 or higher.
