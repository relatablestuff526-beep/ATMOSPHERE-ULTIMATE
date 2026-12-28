# ATMOSPHERE ULTIMATE — iOS Installation, Signing, Backup & Recovery Guide

## 1. IPA Package Verification & Signing Disclosure

- **Package File**: `Atmosphere.ipa` (`dist/Atmosphere.ipa`)
- **Bundle Identifier**: `com.atmosphere.ultimate`
- **Version / Build**: `1.0.0` (`20261228`)
- **Minimum iOS Version**: `iOS 15.0` (iPhone & iPad Universal, `UIDeviceFamily` 1 & 2)
- **Executable Format**: Native `Mach-O 64-bit arm64 executable` (`PIE`, `ARC`), linked against `Foundation`, `UIKit`, `WebKit`, `CoreGraphics`, `UserNotifications`, `CoreLocation`, and `BackgroundTasks`.
- **Signing Status (Transparent Disclosure)**: `Atmosphere.ipa` is **ad-hoc pseudo-signed with `ldid`** (`src/ios/Entitlements.plist`). Because Apple requires a user-specific Apple ID or paid Apple Developer certificate bound to your physical iPhone's UDID (or App Store distribution) to run third-party binaries on stock non-jailbroken iOS, you install `Atmosphere.ipa` using any standard iOS sideloading tool below, which automatically applies your personal Apple ID signature during installation.

---

## 2. Installing `Atmosphere.ipa` on iPhone or iPad

### Option A — Sideloadly (macOS / Windows, Free Apple ID)
1. Download `Atmosphere.ipa` from the repository root or GitHub Releases.
2. Connect your iPhone to your Mac or PC via USB and open **Sideloadly**.
3. Drag `Atmosphere.ipa` into Sideloadly, enter your Apple ID, and click **Start**.
4. On your iPhone, open **Settings → General → VPN & Device Management**, tap your Apple ID Developer App profile, and tap **Trust** (on iOS 16+, ensure **Settings → Privacy & Security → Developer Mode** is enabled).
5. Launch **Atmosphere** from your Home Screen.

### Option B — AltStore / SideStore (On-Device Wireless Refresh)
1. Save `Atmosphere.ipa` to the **Files** app on your iPhone.
2. Open **SideStore** or **AltStore** → **My Apps** → tap **`+`** in the top-left corner.
3. Select `Atmosphere.ipa` to sign with your personal Apple ID certificate and install directly on-device.

### Option C — TrollStore (Supported iOS Versions)
1. Open `Atmosphere.ipa` directly in **TrollStore**; the existing `ldid` entitlements (`src/ios/Entitlements.plist`) install immediately without 7-day certificate expiration.

### Option D — Instant Offline Web / Safari Home Screen App (`Atmosphere-web.html`)
1. Open `Atmosphere-web.html` in Safari (or serve via GitHub Pages / local HTTP).
2. Tap **Share → Add to Home Screen** for a full-screen iOS WebApp experience using the exact same 34-module workstation engine.

---

## 3. Backup, Export & Disaster Recovery Instructions

ATMOSPHERE protects user records via a dual-layer persistence architecture:
1. **Native iOS Document Vault**: On iPhone/iPad, every state change atomically writes `Documents/atmosphere_vault.json` via `NSDataWritingAtomic` inside your app container (immune to WebKit Intelligent Tracking Prevention 7-day storage eviction).
2. **Browser / IndexedDB Cache**: `localStorage` (`atmosphere_ultimate_vault_v2`) + IndexedDB (`AtmosphereCacheDB`) store preferences, locations, spotter logs, verification snapshots, and binary NEXRAD/HTTP payloads.

### Creating a Full Backup
1. Navigate to **Research (Bottom Tab 6) → Module AH (Export & Registry)**.
2. Tap **Export Full Backup Vault (`.json`)**.
3. On iOS, the native Share Sheet (`UIActivityViewController`) opens — save `atmosphere-backup-YYYY-MM-DD.json` to **iCloud Drive**, **Files**, or AirDrop.

### Restoring from a Backup & Schema Migration
1. Navigate to **Research → Module AH (Export & Registry)**.
2. Tap **Restore Backup (`.json`)** and select your saved `.json` backup file.
3. `AtmosphereMigrateVault` automatically validates the JSON structure, upgrades older schema versions (`v1 → v2`) non-destructively, preserves default Flat Rock / Downriver Michigan stations alongside custom user sites, and writes the restored state atomically to `atmosphere_vault.json`.

### Resetting Corrupted HTTP Cache Without Losing User Data
1. Navigate to **Research → Module AG (Offline Vault)**.
2. Tap **Purge HTTP Cache** — this clears cached binary radar scans and JSON responses in IndexedDB while preserving 100% of your saved locations, preferences, spotter logs, verification snapshots, and emergency checklists.

---

## 4. Known Limitations & Scientific Responsibilities

1. **iOS Background Refresh Constraints**: iOS schedules `BGAppRefreshTask` (`com.atmosphere.ultimate.refresh`) opportunistically based on battery and usage patterns; Apple does not allow continuous 24/7 background polling without a remote APNs push server. Always keep iOS **Wireless Emergency Alerts (WEA)** enabled and maintain a battery-backed **NOAA Weather Radio** (`KEC63` 162.550 MHz for Detroit/Downriver MI) for nocturnal life-safety warnings.
2. **Home Screen WidgetKit Extension Signing**: Sideloading with a free personal Apple ID does not provision cross-process App Group containers (`group.com.atmosphere.ultimate`) required by external Home Screen WidgetKit extensions unless compiled in Xcode with a paid Apple Developer account (`src/ios/AtmosphereWidget.swift` is included for Xcode builds; live interactive widgets are always accessible inside **Module AF**).
3. **Free-Tier External NWP Rate Limits**: While NOAA/NWS (`api.weather.gov`), Unidata NEXRAD Level-3 S3, NOAA GOES-19, SPC, NHC, NWPS, CO-OPS, SWPC, and USGS feeds have generous public limits, Open-Meteo's free non-commercial NWP/ERA5 gateway enforces per-minute burst quotas (`HTTP 429`). ATMOSPHERE caches Open-Meteo responses for 30 minutes to 24 hours, avoids automatic `429` retry storms, and degrades transparently to official NWS/RAOB baselines if rate-limited.
4. **NEXRAD VCP Product Availability**: Certain WSR-88D products (such as `NSW` Spectrum Width or `NST` Storm Tracking) are not transmitted during Clear-Air Volume Coverage Patterns (`VCP 35`) or when zero storms exist; ATMOSPHERE honestly reports their unavailability rather than displaying synthetic echoes.
