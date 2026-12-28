/* ============================================================================
 * ATMOSPHERE ULTIMATE — Workspace 6: RESEARCH, ARCHIVE & OFFLINE WORKSTATION
 * Modules: P (Climate & Historical ERA5), AD (Historical Event Archive),
 *          Z (Meteorological Education), AG (Offline Data Center),
 *          AH (Research & Data Export Workstation)
 * ============================================================================ */

(function (global) {
  'use strict';

  const UI = () => global.AtmosphereUI;
  const Storage = () => global.AtmosphereStorage;
  const Sources = () => global.AtmosphereSources;

  // ---------------- MODULE P: Climate & Historical Weather ----------------
  async function renderClimateModule(container, ctx) {
    const loc = ctx.location;
    const defaultEnd = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const defaultStart = new Date(Date.now() - 37 * 86400000).toISOString().slice(0, 10);
    const st = ctx.climateState || (ctx.climateState = { start: defaultStart, end: defaultEnd });

    container.innerHTML = `<div class="loading-state">Querying Copernicus ERA5 Historical Climate Reanalysis (${st.start} to ${st.end}) &amp; NWS CLI Summary for ${UI().esc(loc.name)}…</div>`;

    const [era, cli] = await Promise.all([
      Sources()
        .fetchEra5Historical(loc.lat, loc.lon, st.start, st.end, ctx.forceRefresh)
        .catch((err) => ({
          daily: {},
          summary: { days: 0, maxTempF: null, minTempF: null, totalPrecipIn: null, totalSnowIn: 0, maxGustMph: null, heatingDegreeDays: 0, coolingDegreeDays: 0 },
          error: err.message,
          provenance: global.AtmosphereHTTP.buildProvenance('OPEN_METEO_AQ', { error: err.message })
        })),
      Sources().fetchWfoProduct(loc.wfo || 'DTX', 'CLI', false).catch(() => null)
    ]);

    const s = era.summary;
    const d = era.daily || {};

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module P · Climate &amp; Historical Reanalysis Lab</h1>
          <p class="module-subtitle">Copernicus ERA5 Daily Reanalysis (1940–Present) + Official NWS Daily Climate Report (CLI)</p>
        </div>
      </div>

      <div class="stack-md">
        ${era.error ? `<div class="error-state">ERA5 Historical Archive Rate-Limited / Unavailable: ${UI().esc(era.error)}. Official NWS CLI report remains available below.</div>` : ''}
        <section class="panel">
          <form id="climate-range-form" class="control-row">
            <label>Start Date (1940+): <input type="date" id="clim-start" value="${UI().esc(st.start)}" min="1940-01-01" required /></label>
            <label>End Date: <input type="date" id="clim-end" value="${UI().esc(st.end)}" required /></label>
            <button class="btn btn-primary" type="submit">Load ERA5 Historical Series</button>
          </form>
        </section>

        <div class="grid-metrics">
          <div class="metric-box"><span class="metric-label">Period Max High</span><span class="metric-val">${UI().fmtTempFromF(s.maxTempF)}</span><span class="metric-sub">${s.days} days analyzed</span></div>
          <div class="metric-box"><span class="metric-label">Period Min Low</span><span class="metric-val">${UI().fmtTempFromF(s.minTempF)}</span><span class="metric-sub">Extreme Minimum</span></div>
          <div class="metric-box"><span class="metric-label">Total Precipitation</span><span class="metric-val">${UI().fmtPrecipFromIn(s.totalPrecipIn)}</span><span class="metric-sub">Liquid Equivalent</span></div>
          <div class="metric-box"><span class="metric-label">Total Snowfall</span><span class="metric-val">${s.totalSnowIn} in</span><span class="metric-sub">ERA5 Snow Sum</span></div>
          <div class="metric-box"><span class="metric-label">Peak Wind Gust</span><span class="metric-val">${UI().fmtWindFromMph(s.maxGustMph)}</span><span class="metric-sub">10m Max Gust</span></div>
          <div class="metric-box"><span class="metric-label">HDD65 / CDD65</span><span class="metric-val">${s.heatingDegreeDays} / ${s.coolingDegreeDays}</span><span class="metric-sub">Degree Days (Base 65°F)</span></div>
        </div>

        <section class="panel">
          <div class="panel-title"><span>Historical Daily Max / Min Temperature &amp; Precipitation Trace</span></div>
          <canvas id="climate-chart" class="chart-canvas"></canvas>
        </section>

        ${
          cli && cli.available
            ? `<section class="panel">
                <div class="panel-title"><span>Official NWS ${UI().esc(loc.wfo || 'DTX')} Daily Climate Report (CLI)</span>${UI().authorityBadge(true, 'NWS CLI')}</div>
                <pre class="bulletin-pre" style="max-height:280px;">${UI().esc(cli.productText)}</pre>
              </section>`
            : ''
        }
      </div>

      ${UI().renderProvenanceBar([era.provenance, cli && cli.provenance])}
    `;

    if (d.time && d.time.length) {
      UI().drawMultiLineChart(container.querySelector('#climate-chart'), {
        labels: d.time,
        unit: '°',
        decimals: 0,
        thresholds: [{ value: 32, label: '32°F', color: 'rgba(56,189,248,0.5)' }],
        series: [
          { label: 'Daily High (°F)', color: '#ef4444', values: d.temperature_2m_max || [] },
          { label: 'Daily Low (°F)', color: '#38bdf8', values: d.temperature_2m_min || [] }
        ]
      });
    }

    container.querySelector('#climate-range-form').addEventListener('submit', (e) => {
      e.preventDefault();
      st.start = container.querySelector('#clim-start').value;
      st.end = container.querySelector('#clim-end').value;
      renderClimateModule(container, Object.assign({}, ctx, { forceRefresh: true }));
    });
  }

  // ---------------- MODULE AD: Historical Weather Event Archive ----------------
  async function renderEventsModule(container, ctx) {
    const HISTORICAL_EVENTS = [
      {
        id: 'blizzard-1978-mi',
        title: 'Great Blizzard of 1978 (Southeast Michigan & Ohio Valley)',
        dates: ['1978-01-24', '1978-01-29'],
        lat: 42.0964,
        lon: -83.2888,
        locationLabel: 'Flat Rock / Metro Detroit, MI',
        synopsis: 'Explosive extratropical bombogenesis deepened to 955.5 hPa over southern Ontario/Lake Erie (lowest non-tropical barometric pressure in mainland US/Great Lakes history), bringing hurricane-force gusts and paralyzing Downriver Michigan snowdrifts.'
      },
      {
        id: 'detroit-flood-2014',
        title: 'Historic Metro Detroit & Downriver Flash Flood (Aug 11, 2014)',
        dates: ['2014-08-10', '2014-08-13'],
        lat: 42.2124,
        lon: -83.3534,
        locationLabel: 'Metro Detroit / Wayne County, MI',
        synopsis: 'Slow-moving training convective band with PWAT > 2.0" dumped 4.5 to 6.3 inches of rain in 4 hours across Wayne, Oakland, and Macomb counties, submerging I-75, I-94, and I-696.'
      },
      {
        id: 'flint-beecher-1953',
        title: '1953 Flint-Beecher F5 Tornado Outbreak (Michigan)',
        dates: ['1953-06-07', '1953-06-10'],
        lat: 43.0792,
        lon: -83.6936,
        locationLabel: 'Flint / Beecher, MI',
        synopsis: 'Deadliest tornado in Michigan history (116 fatalities) and the last F5 tornado in the state during a classic Great Lakes warm-sector supercell outbreak.'
      },
      {
        id: 'super-outbreak-1974',
        title: '1974 Super Outbreak (Xenia / Windsor / Monroe-Wayne Corridor)',
        dates: ['1974-04-02', '1974-04-05'],
        lat: 42.0964,
        lon: -83.2888,
        locationLabel: 'Downriver MI / Windsor Corridor',
        synopsis: '148 tornadoes across 13 US states and Ontario in 18 hours, including fatal tornadoes across Monroe/Hillsdale counties and Windsor, Ontario immediately northeast of Downriver Michigan.'
      },
      {
        id: 'semi-icestorm-2023',
        title: 'February 2023 Southeast Michigan Major Ice Storm',
        dates: ['2023-02-21', '2023-02-24'],
        lat: 42.0964,
        lon: -83.2888,
        locationLabel: 'Flat Rock / Ann Arbor / Detroit, MI',
        synopsis: 'Prolonged elevated warm-nose overrunning above sub-freezing surface easterly flow produced 0.50"–0.75" radial ice accretion across Washtenaw, Wayne, and Monroe counties.'
      },
      {
        id: 'super-outbreak-2011',
        title: 'April 27, 2011 Historic Super Outbreak (Dixie Alley)',
        dates: ['2011-04-25', '2011-04-29'],
        lat: 33.2098,
        lon: -87.5692,
        locationLabel: 'Tuscaloosa / Birmingham, AL',
        synopsis: '360 tornadoes including four EF5 violent long-track supercells driven by STP > 8–10 and 0–1 km SRH > 600 m²/s².'
      },
      {
        id: 'katrina-2005',
        title: 'Hurricane Katrina Gulf Coast Landfall (Aug 2005)',
        dates: ['2005-08-27', '2005-08-31'],
        lat: 29.9511,
        lon: -90.0715,
        locationLabel: 'New Orleans / Plaquemines, LA',
        synopsis: '902 hPa basin minimum central pressure and 28-foot Mississippi coast storm surge.'
      }
    ];

    const st = ctx.eventState || (ctx.eventState = { selectedId: HISTORICAL_EVENTS[0].id });
    const ev = HISTORICAL_EVENTS.find((e) => e.id === st.selectedId) || HISTORICAL_EVENTS[0];

    container.innerHTML = `<div class="loading-state">Fetching real Copernicus ERA5 historical reanalysis observations for <strong>${UI().esc(ev.title)}</strong> (${ev.dates[0]} to ${ev.dates[1]})…</div>`;

    const era = await Sources()
      .fetchEra5Historical(ev.lat, ev.lon, ev.dates[0], ev.dates[1], false)
      .catch((err) => ({
        daily: {},
        summary: { days: 0, maxTempF: null, minTempF: null, totalPrecipIn: null, totalSnowIn: 0, maxGustMph: null },
        error: err.message,
        provenance: global.AtmosphereHTTP.buildProvenance('OPEN_METEO_AQ', { error: err.message })
      }));
    const d = era.daily || {};

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module AD · Historical Weather Event Archive</h1>
          <p class="module-subtitle">Landmark meteorological case studies backed by live ERA5 historical reanalysis data retrieval</p>
        </div>
        ${UI().authorityBadge(false, 'ERA5 HISTORICAL REANALYSIS')}
      </div>

      <div class="stack-md">
        ${era.error ? `<div class="error-state">ERA5 Archive Rate-Limited (${UI().esc(era.error)}). Case study synoptic documentation displayed below without synthetic numbers.</div>` : ''}
        <section class="panel">
          <label>Select Case Study Event:
            <select id="event-archive-sel" style="width:100%;margin-top:6px;">
              ${HISTORICAL_EVENTS.map((e) => `<option value="${e.id}" ${e.id === ev.id ? 'selected' : ''}>${UI().esc(e.title)} (${e.dates[0]})</option>`).join('')}
            </select>
          </label>
          <p style="margin:10px 0 0;font-size:0.86rem;"><strong>Synoptic Analysis (${UI().esc(ev.locationLabel)}):</strong> ${UI().esc(ev.synopsis)}</p>
        </section>

        <div class="grid-metrics">
          <div class="metric-box"><span class="metric-label">Event Peak High</span><span class="metric-val">${UI().fmtTempFromF(era.summary.maxTempF)}</span><span class="metric-sub">${ev.dates[0]}..${ev.dates[1]}</span></div>
          <div class="metric-box"><span class="metric-label">Event Min Low</span><span class="metric-val">${UI().fmtTempFromF(era.summary.minTempF)}</span><span class="metric-sub">Coldest Day</span></div>
          <div class="metric-box"><span class="metric-label">Event Precip Sum</span><span class="metric-val">${UI().fmtPrecipFromIn(era.summary.totalPrecipIn)}</span><span class="metric-sub">ERA5 Grid Total</span></div>
          <div class="metric-box"><span class="metric-label">Event Snow Sum</span><span class="metric-val">${era.summary.totalSnowIn} in</span><span class="metric-sub">Snowfall</span></div>
          <div class="metric-box"><span class="metric-label">Peak 10m Gust</span><span class="metric-val">${UI().fmtWindFromMph(era.summary.maxGustMph)}</span><span class="metric-sub">Reanalysis Gust</span></div>
        </div>

        <section class="panel">
          <div class="panel-title"><span>Daily ERA5 Reanalysis Breakdown · ${UI().esc(ev.locationLabel)}</span></div>
          <div class="data-table-wrap">
            <table class="data-table">
              <thead><tr><th>Date</th><th>Max Temp</th><th>Min Temp</th><th>Precip</th><th>Snow</th><th>Max Gust</th></tr></thead>
              <tbody>
                ${(d.time || [])
                  .map(
                    (dt, i) => `<tr>
                      <td class="mono"><strong>${dt}</strong></td>
                      <td class="mono">${UI().fmtTempFromF(d.temperature_2m_max[i])}</td>
                      <td class="mono">${UI().fmtTempFromF(d.temperature_2m_min[i])}</td>
                      <td class="mono">${UI().fmtPrecipFromIn(d.precipitation_sum[i])}</td>
                      <td class="mono">${(d.snowfall_sum[i] || 0).toFixed(1)} in</td>
                      <td class="mono">${UI().fmtWindFromMph(d.wind_gusts_10m_max[i])}</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      ${UI().renderProvenanceBar(era.provenance)}
    `;

    container.querySelector('#event-archive-sel').addEventListener('change', (e) => {
      st.selectedId = e.target.value;
      renderEventsModule(container, ctx);
    });
  }

  // ---------------- MODULE Z: Meteorological Education Center ----------------
  async function renderEducationModule(container) {
    const TOPICS = [
      {
        title: '1. Dual-Polarization WSR-88D Radar Signatures (ZDR, CC, KDP & TDS)',
        body: 'Dual-polarization radars transmit and receive both horizontal and vertical pulses. Differential Reflectivity (ZDR) measures target oblateness (+1 to +5 dB in large flattened raindrops; ~0 dB in tumbling hailstones). Correlation Coefficient (CC / ρHV) measures uniformity inside the pulse volume: pure rain/snow yields CC > 0.97, giant hail drops CC to 0.88–0.94, and lofted non-meteorological tornado debris (Tornado Debris Signature, TDS) drops CC below 0.80 co-located with a strong Storm-Relative Velocity (SRV) couplet and >=45 dBZ reflectivity.'
      },
      {
        title: '2. Skew-T Log-P & Hodograph Parcel Theory',
        body: 'An air parcel lifted dry-adiabatically cools at 9.8°C/km until reaching saturation at its Lifting Condensation Level (LCL), then cools slower along a moist adiabat (4–7°C/km) due to latent heat release. Positive area between the parcel virtual temperature Tv_parcel and environmental Tv_env from LFC to EL integrates to CAPE (J/kg), where theoretical peak updraft velocity w_max = sqrt(2 * CAPE). Curvature of the 0–3 km wind hodograph yields Storm-Relative Helicity (SRH), tilting horizontal vortex tubes into streamwise cyclonic updraft rotation.'
      },
      {
        title: '3. WSR-88D Volume Coverage Patterns (VCP 35, 215, 212, 12)',
        body: 'In Clear-Air mode (VCP 35 / 31), the radar sweeps slowly (every 7–10 minutes) with high sensitivity down to -28 dBZ to detect boundary-layer convergence lines, lake breezes, and snow flurries. In Precipitation/Severe mode (VCP 212 / 12 + SAILS/MRLE), the 0.5° base tilt repeats every 60–120 seconds to capture rapid low-level tornadogenesis.'
      },
      {
        title: '4. Great Lakes & Downriver Michigan Mesoscale Meteorology',
        body: 'Flat Rock and Downriver Michigan sit immediately west of shallow Western Lake Erie. During spring/summer convective setups, cool easterly marine outflow off Lake Erie creates a sharp mesoscale lake-breeze baroclinic boundary through Gibraltar, Flat Rock, and Wyandotte — locally backing low-level winds, increasing 0–1 km SRH, and focusing boundary-intersecting supercells monitored by KDTX.'
      },
      {
        title: '5. Winter Precipitation Phase & Dendritic Growth Zone (DGZ)',
        body: 'Maximal stellar dendrite ice-crystal growth occurs when strong synoptic/mesoscale ascent (omega) intersects a saturated layer between -12°C and -18°C, pushing Snow-to-Liquid Ratios (SLR) to 15:1–25:1. Conversely, an elevated warm layer > +3°C melting snow completely into supercooled drops above a shallow sub-freezing surface layer produces hazardous freezing rain.'
      }
    ];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module Z · Meteorological Education &amp; Physics Reference</h1>
          <p class="module-subtitle">Radar dual-polarization guide, Skew-T parcel thermodynamics, Great Lakes mesoscale dynamics &amp; psychrometric lab</p>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>Searchable Atmospheric Science Reference</span><input type="search" id="edu-search" placeholder="Filter topics (ZDR, TDS, CAPE, Lake Erie, DGZ)…" style="width:270px;" /></div>
          <div class="stack-md" id="edu-topics-list">
            ${TOPICS.map(
              (t) => `<article class="metric-box edu-topic">
                <strong style="color:var(--accent);font-size:0.9rem;">${UI().esc(t.title)}</strong>
                <p style="margin:6px 0 0;font-size:0.82rem;color:var(--text-primary);">${UI().esc(t.body)}</p>
              </article>`
            ).join('')}
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><span>Interactive Psychrometric &amp; Parcel LCL Laboratory</span></div>
          <div class="control-row">
            <label>Temp (°C): <input type="number" id="edu-tc" value="24" step="0.5" style="width:80px;" /></label>
            <label>Dewpoint (°C): <input type="number" id="edu-tdc" value="18" step="0.5" style="width:80px;" /></label>
            <label>Pressure (hPa): <input type="number" id="edu-p" value="1005" step="1" style="width:90px;" /></label>
            <button class="btn btn-primary" id="btn-edu-solve" type="button">Solve Parcel Thermodynamics</button>
          </div>
          <div id="edu-thermo-out" class="bulletin-pre" style="margin-top:8px;"></div>
        </section>
      </div>

      ${UI().renderProvenanceBar(null)}
    `;

    const searchIn = container.querySelector('#edu-search');
    searchIn.addEventListener('input', () => {
      const q = searchIn.value.toLowerCase();
      container.querySelectorAll('.edu-topic').forEach((el) => {
        el.style.display = el.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    });

    const solveLab = () => {
      const tc = parseFloat(container.querySelector('#edu-tc').value) || 20;
      const tdc = Math.min(tc, parseFloat(container.querySelector('#edu-tdc').value) || 10);
      const p = parseFloat(container.querySelector('#edu-p').value) || 1000;
      const T = global.AtmosphereThermo;
      const es = T.satVaporPressure(tc);
      const e = T.satVaporPressure(tdc);
      const rh = (e / es) * 100;
      const w = T.mixingRatio(p, tdc) * 1000;
      const tw = T.wetBulbTempC(p, tc, tdc);
      const lcl = T.computeLCL(p, tc, tdc);
      const te = T.equivPotentialTempK(p, tc, tdc);
      container.querySelector('#edu-thermo-out').textContent =
        `Saturation Vapor Pressure es : ${es.toFixed(2)} hPa  |  Actual Vapor Pressure e : ${e.toFixed(2)} hPa\n` +
        `Relative Humidity RH         : ${rh.toFixed(1)}%      |  Mixing Ratio w          : ${w.toFixed(2)} g/kg\n` +
        `Psychrometric Wet-Bulb Tw    : ${tw.toFixed(2)}°C     |  Equivalent Pot. Temp θe : ${te.toFixed(1)} K\n` +
        `Bolton (1980) LCL Cloud Base : ${lcl.presHpa.toFixed(0)} hPa @ T_LCL = ${lcl.tempC.toFixed(1)}°C`;
    };
    solveLab();
    container.querySelector('#btn-edu-solve').addEventListener('click', solveLab);
  }

  // ---------------- MODULE AG: Offline Data Center ----------------
  async function renderOfflineModule(container, ctx) {
    const loc = ctx.location;
    const prefs = Storage().getPreferences();
    const [stats, manifest] = await Promise.all([
      Storage().getStorageStats(),
      Storage().listCacheManifest()
    ]);

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module AG · Offline Data Center &amp; Storage Vault</h1>
          <p class="module-subtitle">IndexedDB + iOS Native NSDocumentDirectory persistence, offline simulation &amp; field prefetch packs</p>
        </div>
        <div class="control-row">
          <button class="btn btn-primary" id="btn-prefetch-pack" type="button">Prefetch Complete Offline Pack (${UI().esc(loc.name)})</button>
          <button class="btn btn-danger" id="btn-purge-cache" type="button">Purge HTTP Cache</button>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="control-row" style="justify-content:space-between;">
            <label style="font-weight:700;">
              <input type="checkbox" id="chk-offline-sim" ${prefs.offlineSimulate ? 'checked' : ''} />
              Offline Field Mode (Serve Exclusively From Local Cache · Zero Outbound Network Traffic)
            </label>
            <span class="badge ${prefs.offlineSimulate ? 'badge-aging' : 'badge-official'}">${prefs.offlineSimulate ? 'OFFLINE MODE ACTIVE' : 'LIVE NETWORK ACTIVE'}</span>
          </div>
        </section>

        <div class="grid-metrics">
          <div class="metric-box"><span class="metric-label">Schema Version</span><span class="metric-val">v${stats.schemaVersion}</span><span class="metric-sub">Migrated &amp; Verified</span></div>
          <div class="metric-box"><span class="metric-label">Cached Payloads</span><span class="metric-val">${stats.cacheEntries}</span><span class="metric-sub">${(stats.cacheBytes / 1024).toFixed(1)} KB</span></div>
          <div class="metric-box"><span class="metric-label">User Vault Size</span><span class="metric-val">${(stats.vaultBytes / 1024).toFixed(1)} KB</span><span class="metric-sub">${stats.locationsCount} Saved Sites</span></div>
          <div class="metric-box"><span class="metric-label">Archived ASOS Obs</span><span class="metric-val">${stats.archivedObsCount}</span><span class="metric-sub">Historical Snapshots</span></div>
          <div class="metric-box"><span class="metric-label">Archived Alerts</span><span class="metric-val">${stats.alertsHistoryCount}</span><span class="metric-sub">Official Warnings</span></div>
          <div class="metric-box"><span class="metric-label">Spotter / Verif</span><span class="metric-val">${stats.spotterReportsCount} / ${stats.verificationLogsCount}</span><span class="metric-sub">Local Records</span></div>
        </div>

        <div id="prefetch-status" class="bulletin-pre" style="display:none;"></div>

        <section class="panel">
          <div class="panel-title"><span>Cached Meteorological Datasets Manifest (${manifest.length})</span></div>
          ${
            manifest.length === 0
              ? `<div class="empty-state">HTTP cache is currently empty. Navigate modules or tap "Prefetch Complete Offline Pack" above.</div>`
              : `<div class="data-table-wrap" style="max-height:360px;overflow-y:auto;">
                  <table class="data-table">
                    <thead><tr><th>Source</th><th>Stored At</th><th>Size</th><th>Endpoint</th></tr></thead>
                    <tbody>
                      ${manifest
                        .slice(0, 60)
                        .map(
                          (m) => `<tr>
                            <td class="mono"><strong>${UI().esc(m.sourceId)}</strong></td>
                            <td class="mono">${UI().esc(UI().fmtUtcAndLocal(new Date(m.storedAt).toISOString()))}</td>
                            <td class="mono">${(m.byteSize / 1024).toFixed(1)} KB</td>
                            <td class="mono" style="font-size:0.7rem;">${UI().esc(m.url.slice(0, 95))}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </section>
      </div>

      ${UI().renderProvenanceBar(null)}
    `;

    container.querySelector('#chk-offline-sim').addEventListener('change', (e) => {
      Storage().updatePreferences({ offlineSimulate: e.target.checked });
      ctx.onRefreshShell();
      renderOfflineModule(container, ctx);
    });

    container.querySelector('#btn-purge-cache').addEventListener('click', async () => {
      await Storage().clearCache();
      renderOfflineModule(container, ctx);
    });

    container.querySelector('#btn-prefetch-pack').addEventListener('click', async () => {
      const stEl = container.querySelector('#prefetch-status');
      stEl.style.display = 'block';
      stEl.textContent = `Prefetching complete meteorological pack for ${loc.name} (${loc.radar})…`;
      const prevOff = Storage().getPreferences().offlineSimulate;
      if (prevOff) Storage().updatePreferences({ offlineSimulate: false });
      try {
        await Promise.allSettled([
          Sources().fetchNwsLocationBundle(loc, true),
          Sources().fetchSevereAlertsBundle(loc, 'MI', true),
          Sources().fetchSpcOutlooks(loc, true),
          global.AtmosphereNexrad.fetchAndDecodeProduct(loc.radar || 'KDTX', 'N0B', 3),
          Sources().fetchObservedRaobSounding(loc.raobStation || 'KDTX', true),
          Sources().fetchModelSounding(loc.lat, loc.lon, 0, true),
          Sources().fetchHydrologyGauges(loc.nwpsGauges, true),
          Sources().fetchMarineBundle(loc.lat, loc.lon, loc.coopsStation, true),
          Sources().fetchAirQualityBundle(loc.lat, loc.lon, '', true),
          Sources().fetchSpaceWeatherBundle(true)
        ]);
      } finally {
        if (prevOff) Storage().updatePreferences({ offlineSimulate: true });
      }
      renderOfflineModule(container, ctx);
    });
  }

  // ---------------- MODULE AH: Research & Data Export Workstation ----------------
  async function renderExportModule(container, ctx) {
    const cfg = global.AtmosphereConfig;
    const vault = Storage().getVault();
    const telemetry = global.AtmosphereHTTP.getTelemetryLog();

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module AH · Research, Feature Registry &amp; Data Export Workstation</h1>
          <p class="module-subtitle">Complete 34-Module Registry, 23-Source Provenance Catalog, CSV/JSON/Markdown Export &amp; Full Vault Backup/Restore</p>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>Data Export, Scientific Report &amp; Full Database Backup / Restore</span></div>
          <div class="control-row">
            <button class="btn btn-primary" id="btn-exp-vault" type="button">Export Full Backup Vault (.json)</button>
            <button class="btn" id="btn-exp-obs-csv" type="button">Export Archived Observations (.csv)</button>
            <button class="btn" id="btn-exp-md-report" type="button">Export Markdown Situation Report (.md)</button>
            <label class="btn" style="cursor:pointer;">
              Restore Backup (.json)
              <input type="file" id="vault-import-file" accept=".json,application/json" style="display:none;" />
            </label>
          </div>
          <div id="export-feedback" class="metric-sub" style="margin-top:8px;">Exports use the native iOS Share Sheet (UIActivityViewController) on iPhone/iPad and standard file download in browsers.</div>
        </section>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>Complete 34-Module Implementation Registry (A–AH)</span></div>
            <div class="data-table-wrap" style="max-height:360px;overflow-y:auto;">
              <table class="data-table">
                <thead><tr><th>Code</th><th>Module</th><th>Workspace</th><th>Status</th><th>Open</th></tr></thead>
                <tbody>
                  ${cfg.MODULES_REGISTRY.map(
                    (m) => `<tr>
                      <td class="mono"><strong>${UI().esc(m.code)}</strong></td>
                      <td>${UI().esc(m.title)}</td>
                      <td class="mono">${UI().esc(m.workspace)}</td>
                      <td><span class="badge badge-official">${UI().esc(m.status)}</span></td>
                      <td><button class="btn btn-reg-jump" data-ws="${UI().esc(m.workspace)}" data-mod="${UI().esc(m.id)}" type="button" style="padding:3px 8px;min-height:26px;">Go</button></td>
                    </tr>`
                  ).join('')}
                </tbody>
              </table>
            </div>
          </section>

          <section class="panel">
            <div class="panel-title"><span>Live Network Acquisition Telemetry (${telemetry.length})</span></div>
            <div class="data-table-wrap" style="max-height:360px;overflow-y:auto;">
              <table class="data-table">
                <thead><tr><th>Time</th><th>Source</th><th>HTTP</th><th>Latency</th><th>Payload</th></tr></thead>
                <tbody>
                  ${telemetry
                    .slice(0, 40)
                    .map(
                      (t) => `<tr>
                        <td class="mono">${UI().esc(t.ts.slice(11, 19))}Z</td>
                        <td class="mono">${UI().esc(t.sourceId)}</td>
                        <td class="mono">${t.ok ? `<span style="color:var(--sev-safe);">${t.status}</span>` : `<span style="color:var(--sev-tornado);">ERR</span>`}</td>
                        <td class="mono">${t.durationMs}ms</td>
                        <td class="mono">${(t.bytes / 1024).toFixed(1)} KB</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar(null)}
    `;

    container.querySelectorAll('.btn-reg-jump').forEach((b) => {
      b.addEventListener('click', () => ctx.navigate(b.dataset.ws, b.dataset.mod));
    });

    container.querySelector('#btn-exp-vault').addEventListener('click', () => {
      ctx.exportFile(`atmosphere-backup-${new Date().toISOString().slice(0, 10)}.json`, Storage().exportVaultJSON());
    });

    container.querySelector('#btn-exp-obs-csv').addEventListener('click', () => {
      const rows = ['station,timestamp,tempF,dewpointF,rhPct,windMph,windDirDeg,pressureHpa,description'];
      for (const o of vault.observationsArchive || []) {
        rows.push(
          [
            o.station,
            o.timestamp,
            o.tempF ?? '',
            o.dewpointF ?? '',
            o.rhPct ?? '',
            o.windMph ?? '',
            o.windDirDeg ?? '',
            o.pressureHpa ?? '',
            `"${String(o.description || '').replace(/"/g, '""')}"`
          ].join(',')
        );
      }
      ctx.exportFile(`atmosphere-observations-${new Date().toISOString().slice(0, 10)}.csv`, rows.join('\n'));
    });

    container.querySelector('#btn-exp-md-report').addEventListener('click', () => {
      const latestObs = (vault.observationsArchive && vault.observationsArchive[0]) || {};
      const md = [
        `# ATMOSPHERE ULTIMATE — Meteorological Research & Situation Report`,
        `- Generated: ${new Date().toISOString()}`,
        `- Active Target: ${ctx.location.name} (${ctx.location.lat}, ${ctx.location.lon})`,
        `- Primary Radar / WFO: ${ctx.location.radar} / ${ctx.location.wfo}`,
        `- Latest Archived Surface Obs (${latestObs.station || 'N/A'} @ ${latestObs.timestamp || 'N/A'}): ${latestObs.tempF ?? '--'}°F, Dewpoint ${latestObs.dewpointF ?? '--'}°F, Wind ${latestObs.windMph ?? '--'} mph, Pressure ${latestObs.pressureHpa ?? '--'} hPa`,
        `- Saved Locations: ${vault.locations.length}`,
        `- Logged Field Spotter Reports: ${vault.spotterReports.length}`,
        `- Verification Snapshots: ${vault.verificationLogs.length}`
      ].join('\n');
      ctx.exportFile(`atmosphere-report-${new Date().toISOString().slice(0, 10)}.md`, md);
    });

    container.querySelector('#vault-import-file').addEventListener('change', (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          Storage().importVaultJSON(String(reader.result));
          container.querySelector('#export-feedback').textContent = 'Backup vault successfully validated, migrated, and restored.';
          ctx.onRefreshShell();
          renderExportModule(container, ctx);
        } catch (err) {
          container.querySelector('#export-feedback').textContent = `Restore failed: ${err.message}`;
        }
      };
      reader.readAsText(file);
    });
  }

  global.AtmosphereModulesResearch = {
    climate: renderClimateModule,
    events: renderEventsModule,
    education: renderEducationModule,
    offline: renderOfflineModule,
    export: renderExportModule
  };
})(typeof window !== 'undefined' ? window : globalThis);
