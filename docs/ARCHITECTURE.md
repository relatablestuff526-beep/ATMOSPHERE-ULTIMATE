# ATMOSPHERE ULTIMATE — System Architecture & Engineering Specification

## 1. Architectural Overview

**ATMOSPHERE ULTIMATE** (`com.atmosphere.ultimate`, v1.0.0) is a comprehensive meteorological workstation engineered for iOS 15.0+ (`arm64`) with a dual-target standalone Web/PWA build. Every value displayed in the application originates from a live authoritative meteorological feed, a documented geophysical/thermodynamic equation, or an explicitly labeled offline cache/historical reanalysis record.

```
+-----------------------------------------------------------------------------------+
|                        ATMOSPHERE WORKSTATION UI (Dark-First iOS)                 |
|  6 Workspaces (Observe, Radar/GIS, Severe/Safety, Science, Domain, Research)      |
|  34 Functional Modules (A through AH) + Global Command Palette + Provenance Bar   |
+-----------------------------------------------------------------------------------+
          |                                   |                              |
          v                                   v                              v
+-----------------------+       +---------------------------+    +------------------+
| SCIENTIFIC COMPUTE    |       | GEOSPATIAL & RADAR ENGINE |    | DATA ACQUISITION |
| - Bolton (1980) SkewT |       | - ICD 2620001 Level-3     |    | - Request Dedup  |
| - RK4 Parcel Solver   |       |   Binary Radial Decoder   |    | - TTL + Stale    |
| - Bunkers Storm Motion|       | - Pure-JS BZIP2 Engine    |    |   Fallback Cache |
| - CAPE/CIN/SRH/STP/SCP|       | - 4/3 Earth Beam Height   |    | - Provenance &   |
| - Meeus Ephemeris     |       | - Leaflet + Polar Canvas  |    |   Freshness Tags |
| - Forecast Verifier   |       | - MRMS/GOES/GLM/Polygons  |    | - Rate-Limit Guard|
+-----------------------+       +---------------------------+    +------------------+
          |                                   |                              |
          +-----------------------------------+------------------------------+
                                              |
                                              v
+-----------------------------------------------------------------------------------+
|                 iOS NATIVE BRIDGE (src/ios/main.m — UIKit / WebKit)               |
| - Native URLSession Proxy (`nativeFetch` / `nativeFetchBinary`) — Zero CORS Limit |
| - Atomic Native Vault (`NSDocumentDirectory/atmosphere_vault.json`) — ITP Immune  |
| - Binary Cache Manager (`NSCachesDirectory/radar_cache`) + Quota Telemetry        |
| - UNUserNotificationCenter Local Weather Alerts + Permission Management           |
| - CLLocationManager Opt-In GPS Acquisition (`WhenInUse`, Zero Silent Tracking)    |
| - BGTaskScheduler (`com.atmosphere.ultimate.refresh`) Opportunistic Alert Check   |
| - App Group Widget Sync + Haptics + Native Share Sheet (`UIActivityViewController`)|
+-----------------------------------------------------------------------------------+
```

## 2. Core Subsystems

### 2.1 Native iOS Host (`src/ios/main.m`)
Compiled directly to a native 64-bit `arm64-apple-ios15.0` Mach-O executable linked against `Foundation`, `UIKit`, `WebKit`, `CoreGraphics`, `UserNotifications`, `CoreLocation`, and `BackgroundTasks`, and signed with `ldid` (`Entitlements.plist`):
1. **CORS-Free Native Networking (`nativeFetch`)**: Executes `NSURLSessionDataTask` with proper `User-Agent: AtmosphereUltimate/1.0 (iOS; meteorological-workstation)` headers and returns HTTP status, headers, and UTF-8 text or Base64 binary payloads (such as raw NEXRAD Level-3 binary scans and Aviation Weather Center feeds) back to the JavaScript engine via promise callbacks.
2. **ITP-Immune Local Persistence**: Injects `atmosphere_vault.json` from `NSDocumentDirectory` at `WKUserScriptInjectionTimeAtDocumentStart` and atomically persists updates (`NSDataWritingAtomic`), complemented by IndexedDB (`AtmosphereDB`) for binary radar/tile caching.
3. **Native Notifications & Background Refresh**: Bridges `UNUserNotificationCenter` authorization and notification scheduling for official NWS warnings and user threshold rules, and registers `BGAppRefreshTaskRequest` while transparently documenting iOS background scheduling constraints to the user.
4. **Strict Location Privacy**: `CLLocationManager` is invoked strictly on explicit user tap ("Use Current GPS Location"), never automatically on launch, and coordinates are never sent to any analytics or third-party tracking server.

### 2.2 Binary NEXRAD Level-3 Engine (`src/science/nexrad_level3.js`)
Rather than relying solely on pre-rendered raster tiles, ATMOSPHERE implements a genuine **NOAA WSR-88D ICD 2620001 binary decoder**:
- Lists real-time volume scan keys from `https://unidata-nexrad-level3.s3.amazonaws.com/?list-type=2&prefix={SITE}_{PROD}_{YYYY}_{MM}_{DD}`.
- Strips WMO (`SDUSxx KDTX DDHHMM`) and AWIPS (`N0BDTX`) headers.
- Parses the 18-byte **Message Header Block** and 102-byte **Product Description Block** (extracting radar latitude, longitude, feedhorn elevation in feet MSL, Volume Coverage Pattern `VCP`, operational mode, elevation angle, product code, and product-specific data threshold/scale/offset halfwords 31–36).
- Decompresses **BZIP2 (`BZh`)** compressed **Product Symbology Blocks** directly in client JavaScript using a dedicated pure-JS BZIP2 bit-stream Burrows-Wheeler + Move-To-Front + Huffman decoder.
- Decodes **Packet Code `0x0010` (16)** Digital Radial Data Arrays (e.g., 720 radials × 1,840 gates at 0.25 km × 0.5° super-resolution) and **Packet Code `0xAF1F`** run-length radial arrays, plus **Tabular Alphanumeric Blocks** for `NST` (SCIT Storm Cell Tracking), `NHI` (Hail Index), `NMD` (Mesocyclone), and `NTV` (Tornado Vortex Signature).
- Projects polar gates $(r, \theta, \phi)$ onto Web Mercator `(lat, lon)` with 4/3-Earth effective radius beam propagation:
  $$h_{\text{ARL}} = \sqrt{r^2 + \left(\tfrac{4}{3}R_e\right)^2 + 2r\left(\tfrac{4}{3}R_e\right)\sin\phi} - \tfrac{4}{3}R_e$$

### 2.3 Atmospheric Thermodynamics & Kinematics (`src/science/thermodynamics.js`)
Implements peer-reviewed meteorological formulations:
- **Bolton (1980)** saturation vapor pressure $e_s(T)$, mixing ratio $w$, LCL temperature $T_{\text{LCL}}$, and equivalent potential temperature $\theta_e$.
- **4th-Order Runge-Kutta (RK4)** moist adiabat parcel integration $\frac{dT}{dp}$ with virtual temperature correction ($T_v = T(1 + 0.61w)$) for **SBCAPE**, **MLCAPE** (100 hPa mixed layer), **MUCAPE** (lowest 300 hPa max $\theta_e$), **CIN**, **LCL**, **LFC**, and **EL**.
- **Stability & Moisture Diagnostics**: Lifted Index (LI), Showalter Index (SI), K-Index, Total Totals (TT), Precipitable Water (PWAT), 0–3 km & 700–500 hPa lapse rates, Freezing Level, Wet-Bulb Zero (WBZ), and Downdraft CAPE (**DCAPE**).
- **Kinematic & Composite Parameters**: 0–1 km & 0–6 km Bulk Wind Difference, **Effective Bulk Shear (EBWD)**, **Bunkers (2000)** Right-Moving & Left-Moving supercell motion vectors, **0–1 km & 0–3 km Storm-Relative Helicity (SRH)**, **Significant Tornado Parameter (STP)**, and **Supercell Composite Parameter (SCP)**.

### 2.4 Dedicated Local Monitoring Profile: Flat Rock & Downriver Michigan
Out of the box, ATMOSPHERE is pre-configured for **Flat Rock, Michigan (`42.0964°N, 83.2888°W`, Wayne/Monroe County border)** and surrounding Downriver communities:
- **Primary WSR-88D Radar**: `KDTX` (NWS Detroit/Pontiac — White Lake, MI, `42.700°N, 83.472°W`, 1,216 ft MSL; ~68.6 km / 37.0 nm from Flat Rock, 0.5° beam center ~2,840 ft ARL over Flat Rock).
- **Primary NWS Forecast Office**: `WFO DTX` (Detroit/Pontiac), Grid `DTX`, Zones `MIZ076` (Wayne) / `MIZ083` (Monroe), FIPS `26163` / `26115`, SAME `026163` / `026115`.
- **Nearby Surface ASOS/AWOS Stations**: `KONZ` (Grosse Ile Municipal — 12 km E), `KDTW` (Detroit Metro Wayne County — 17 km NNW), `KTTF` (Monroe Custer — 21 km SSW), `KYIP` (Willow Run — 24 km NW), `KARB` (Ann Arbor — 39 km WNW).
- **Local Hydrology & Great Lakes Gauges**: NOAA CO-OPS `9044020` (Gibraltar, MI — mouth of Detroit River/Lake Erie, 8 km E of Flat Rock), CO-OPS `9044030` (Wyandotte, MI), NOAA NWPS `ANNM4` (Huron River at Ann Arbor), `DETM4` (Rouge River at Detroit), and `MONM4` (River Raisin at Monroe).
- **NOAA Weather Radio**: `KEC63` (Detroit/Southfield, `162.550 MHz`) and `WNG647` (Adrian/Lenawee, `162.450 MHz`).

## 3. Staged Development Roadmap

1. **Stage 1 — Environment, Toolchain & Live Endpoint Audit**: Verify iOS 16.5 `arm64` cross-compilation toolchain and audit HTTP/CORS/schema behavior across all 20+ meteorological sources. *(Completed)*
2. **Stage 2 — Architecture, Source Registry & Master Configuration**: Define station catalogs, NEXRAD Level-3 color tables, provenance contracts, and data source registry. *(In Progress)*
3. **Stage 3 — Core Scientific, NEXRAD Binary & Ephemeris Engines**: Build and unit-test `bzip2.js`, `nexrad_level3.js`, `thermodynamics.js`, `astronomy.js`, `http.js`, and `storage.js`.
4. **Stage 4 — Primary Meteorological Workspaces (Observe, Radar/GIS, Severe, Science)**: Implement Modules A, B, C, D, E, F, G, H, I, K, Q, R, S, T, Y, AA, AB, AC, AE, AF.
5. **Stage 5 — Specialized Earth, Hydro, Aviation, Marine, Space & Research Modules**: Implement Modules J, L, M, N, O, P, U, V, W, X, Z, AD, AG, AH.
6. **Stage 6 — Workstation UI Polish, Accessibility, Persistence & Native iOS Bridge**: Complete dark/light theme system, Dynamic Type scaling, offline indicators, backup/restore, and Objective-C `main.m` native capabilities.
7. **Stage 7 — Automated Unit, Scientific Validation & Full Headless Browser UI Testing**: Test every module, button, form, chart, radar product, offline mode, error state, and persistence cycle.
8. **Stage 8 — Native arm64 IPA Compilation, Structural Validation & GitHub Release**: Build and validate `Atmosphere.ipa`, verify Mach-O binary & entitlements, commit full source + documentation, and publish repository + release assets to GitHub.
