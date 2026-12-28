# ATMOSPHERE ULTIMATE

**Comprehensive Meteorological Monitoring, NEXRAD Level-3 Radar, Severe Weather, Atmospheric Sounding & Environmental Research Workstation for iOS (`arm64`) & Web**

- **`Atmosphere.ipa`** (`dist/Atmosphere.ipa`) — Native iOS 15.0+ (`arm64` Mach-O executable, `com.atmosphere.ultimate` v1.0.0) linked with `UIKit`, `WebKit`, `NSURLSession` (CORS-free native data bridge), `UNUserNotificationCenter`, `CLLocationManager` (strictly opt-in), and `BGTaskScheduler`. Ad-hoc signed with `ldid` for installation via **AltStore**, **SideStore**, **Sideloadly**, or **TrollStore**.
  - `SHA-256 (Atmosphere.ipa)`: `d978cdc92d63596465602ae6012c3b8ea18fdc2f4c2487ac5f4b1eaf8f88d703`
- **`Atmosphere-web.html`** (`dist/Atmosphere-web.html`) — Self-contained offline-capable single-file workstation build (Safari → Share → Add to Home Screen).
  - `SHA-256 (Atmosphere-web.html)`: `93a635d9d6d3bf40b148ea9e94b61b8b4fa466c2772204a617235431f82058b1`

---

## Core Capabilities & Scientific Integrity

1. **Zero Fabricated Data Policy**: Every displayed value originates from an authoritative live meteorological feed, a documented geophysical/thermodynamic equation, or an explicitly tagged offline cache / historical reanalysis record. Every screen includes a mandatory **Data Provenance Footer** showing source attribution, observation/issuance timestamp, fetch freshness (`FRESH` / `AGING` / `STALE` / `OFFLINE CACHE`), licensing, and official-vs-guidance authority badges.
2. **Genuine Binary WSR-88D NEXRAD Level-3 Radar Engine (`Module B` & `Module D`)**:
   - Pure-JS BZIP2 stream decompressor + NOAA ICD 2620001 binary decoder parsing real-time super-resolution polar radial gates (`Packet 0x0010` & `0xAF1F`) and `NST` SCIT storm-tracking tables directly from `unidata-nexrad-level3.s3.amazonaws.com`.
   - Supports **11 Radar Products**: Base Reflectivity (`N0B`), Base Radial Velocity (`N0G`), Storm-Relative Velocity (`N0S`), Spectrum Width (`NSW`), Differential Reflectivity (`N0X` / $Z_{DR}$), Correlation Coefficient (`N0C` / $\rho_{HV}$), Specific Differential Phase (`N0K` / $K_{DP}$), Hydrometeor Classification (`N0H` / HCA), Enhanced Echo Tops (`EET`), Vertically Integrated Liquid (`DVL`), and One-Hour Precipitation Accumulation (`DAA`).
   - Interactive gate-probe computing exact polar azimuth/range and **4/3-Earth effective radius beam center altitude (`ARL` & `MSL`)**, animated multi-scan loops, range rings, and NWS warning polygon overlays.
3. **Dedicated Flat Rock & Downriver Michigan Watch Desk (`Module C`)**:
   - Pre-configured out of the box for **Flat Rock, MI (`42.0964°N, 83.2888°W`)**, Wyandotte, Gibraltar/Grosse Ile, Monroe, Detroit Metro (`KDTW`), and Ann Arbor with **KDTX** radar monitoring, **NWS Detroit/Pontiac (`WFO DTX`)** alerts/discussions, **Gibraltar (`9044020`)** Lake Erie water levels, **Huron/Rouge/Raisin** NWPS river gauges, and **KEC63 (`162.550 MHz`)** NOAA Weather Radio reference.
4. **22-Parameter Atmospheric Sounding & Skew-T Laboratory (`Module E`)**:
   - Integrates live observed upper-air radiosondes (`IEM RAOB`, e.g., `KDTX` 00Z/12Z) and NCEP GFS/HRRR vertical profiles with side-by-side comparison overlays.
   - Computes `SBCAPE`, `MLCAPE`, `MUCAPE`, `CIN`, `LI`, `SI`, `K-Index`, `Total Totals`, `0–1 km` & `0–6 km Bulk Shear`, `Effective Bulk Shear`, `0–1 km` & `0–3 km SRH`, `Bunkers Right/Left Supercell Motion`, `LCL`, `LFC`, `EL`, `PWAT`, `0–3 km` & `700–500 hPa Lapse Rates`, `Freezing Level`, `Wet-Bulb Zero`, `STP`, `SCP`, and `DCAPE` via Bolton (1980) + RK4 moist-adiabatic parcel integration.
5. **All 34 Workstation Modules (`A` through `AH`) Across 6 Workspaces**:
   - **Observe**: `A` Forecast & Applied Solar/Ag/Road · `AC` Multi-Location · `AE` Custom Dashboard · `AF` iOS Widgets · `Y` Personal Weather Stations
   - **Radar & GIS**: `B` NEXRAD Level-3 Lab · `D` Storm Tracking · `G` GOES-19/18 ABI Satellite · `H` GOES-19 GLM Lightning · `R` Multi-Layer GIS (NOAA MRMS WMS, RainViewer, Alerts, SPC, Quakes, Wildfires)
   - **Severe & Safety**: `C` Severe Alerts · `I` SKYWARN Spotter Desk · `Q` NOAA Weather Radio & VTEC · `S` Notifications & Threshold Rules · `AB` Emergency Preparedness
   - **Science**: `E` Skew-T & Hodograph Lab · `F` Multi-Model NWP Lab (GFS/HRRR, ECMWF, GEM, ICON) · `K` Winter Lab · `T` WFO AFD/HWO/LSR Intelligence · `AA` Forecast Verification Lab
   - **Domain**: `J` NWPS Hydrology · `L` NHC Tropical · `M` Aviation METAR/Crosswind · `N` CO-OPS Marine & Great Lakes · `O` EPA Air Quality · `U` Meeus Astronomy · `V` SWPC Space Weather · `W` USGS Earthquakes · `X` NIFC/EONET Wildfires
   - **Research**: `P` ERA5 Climate (1940+) · `AD` Historical Event Archive · `Z` Meteorological Education · `AG` Offline Field Vault · `AH` Export, Backup & 34-Module Registry

---

## Documentation & Verification Reports

- [System Architecture & Engineering Specification](docs/ARCHITECTURE.md)
- [Authoritative Data Sources, Caching & Licensing](docs/DATA_SOURCES.md)
- [34-Module Implementation Checklist & Development Log](docs/DEV_LOG.md)
- [Automated Verification & 50/50 WebKit E2E Test Report](docs/TEST_REPORT.md)
- [iOS IPA Installation, Signing, Backup & Recovery Guide](docs/INSTALL_AND_RECOVERY.md)
- [Version History & Changelog](docs/CHANGELOG.md)

---

## Building & Testing From Source

```bash
# 1. Run Core Scientific, Binary NEXRAD Level-3 & Live API Test Suite (10/10 Suites)
node --dns-result-order=ipv4first tests/test_core_engines.js

# 2. Build Native arm64 iOS IPA + Standalone Web Bundle
./scripts/build_ipa.sh

# 3. Run Full 34-Module Headless Apple WebKit iPhone/iPad UI Test Suite (50/50 Assertions)
node --dns-result-order=ipv4first tests/test_full_workstation_ui.js
```

> **Life-Safety Disclaimer**: ATMOSPHERE ULTIMATE does not replace official government warning systems. Always maintain multiple redundant warning methods including Wireless Emergency Alerts (WEA), official National Weather Service bulletins, and a battery-backed NOAA Weather Radio.
