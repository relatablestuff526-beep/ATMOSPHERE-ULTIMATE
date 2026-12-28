/* ============================================================================
 * ATMOSPHERE ULTIMATE — Workspace 5: DOMAIN (Earth, Hydro, Marine, Air & Space)
 * Modules: J (Hydrology), L (Tropical), M (Aviation), N (Marine & Great Lakes),
 *          O (Air Quality), U (Astronomy), V (Space Wx), W (Earthquakes), X (Wildfires)
 * ============================================================================ */

(function (global) {
  'use strict';

  const UI = () => global.AtmosphereUI;
  const Storage = () => global.AtmosphereStorage;
  const Sources = () => global.AtmosphereSources;

  // ---------------- MODULE J: Hydrology & Flood Monitoring ----------------
  async function renderHydrologyModule(container, ctx) {
    const loc = ctx.location;
    const st = ctx.hydroState || (ctx.hydroState = {
      gauges: Array.from(new Set((loc.nwpsGauges || ['ANNM4', 'DETM4', 'MONM4', 'FLTM4']).concat(['ANNM4', 'DETM4', 'MONM4', 'FLTM4']))),
      selectedLid: 'ANNM4'
    });

    container.innerHTML = `<div class="loading-state">Querying NOAA National Water Prediction Service (NWPS) river stage, flow &amp; flood hydrographs (${st.gauges.join(', ')})…</div>`;

    const hydro = await Sources().fetchHydrologyGauges(st.gauges, ctx.forceRefresh);
    const activeGauge =
      hydro.gauges.find((g) => g.lid === st.selectedLid) ||
      hydro.gauges.find((g) => !g.isOutOfService) ||
      hydro.gauges[0];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module J · Hydrology &amp; River Flood Monitoring</h1>
          <p class="module-subtitle">NOAA National Water Prediction Service (NWPS) real-time stream gauges, flood stages &amp; hydrographs</p>
        </div>
        ${UI().authorityBadge(true, 'NOAA NWPS')}
      </div>

      <div class="stack-md">
        <section class="panel">
          <form id="hydro-add-form" class="control-row">
            <label>Inspect Gauge:
              <select id="hydro-sel">
                ${hydro.gauges
                  .map(
                    (g) => `<option value="${UI().esc(g.lid)}" ${activeGauge && g.lid === activeGauge.lid ? 'selected' : ''}>${UI().esc(g.lid)} — ${UI().esc(g.name)} (${g.isOutOfService ? 'Out of Service' : `${g.observedStage} ${g.stageUnit}`})</option>`
                  )
                  .join('')}
              </select>
            </label>
            <input type="text" id="hydro-custom-lid" placeholder="Add 5-char NWPS LID (e.g. YPSM4)" maxlength="6" style="width:210px;" />
            <button class="btn btn-primary" type="submit">+ Query Gauge</button>
          </form>
        </section>

        <div class="grid-2">
          ${hydro.gauges
            .map(
              (g) => `<section class="panel" style="${activeGauge && g.lid === activeGauge.lid ? 'border-color:var(--accent);' : ''}">
                <div class="panel-title">
                  <span>${UI().esc(g.lid)} · ${UI().esc(g.name)}</span>
                  <span class="badge ${g.isOutOfService ? 'badge-aging' : /major|moderate|minor/i.test(g.floodCategory) ? 'badge-alert' : 'badge-official'}">
                    ${UI().esc((g.floodCategory || 'unknown').replace(/_/g, ' '))}
                  </span>
                </div>
                ${
                  g.isOutOfService
                    ? `<p class="metric-sub" style="margin:0;">Sensor currently reports seasonal/maintenance <code>out_of_service (-999)</code> from NOAA NWPS. ATMOSPHERE displays missing sensor states transparently without interpolating synthetic stages.</p>`
                    : `<div class="grid-metrics">
                        <div class="metric-box"><span class="metric-label">Observed Stage</span><span class="metric-val">${g.observedStage} ${UI().esc(g.stageUnit)}</span><span class="metric-sub">${UI().esc(UI().fmtUtcAndLocal(g.validTime))}</span></div>
                        <div class="metric-box"><span class="metric-label">Discharge Flow</span><span class="metric-val">${g.observedFlow != null ? `${g.observedFlow} ${UI().esc(g.flowUnit)}` : 'N/A'}</span><span class="metric-sub">Streamflow</span></div>
                        <div class="metric-box"><span class="metric-label">Action / Flood</span><span class="metric-val">${g.thresholds && g.thresholds.minor ? `${g.thresholds.minor.stage} ft` : 'N/A'}</span><span class="metric-sub">Action: ${g.thresholds && g.thresholds.action ? `${g.thresholds.action.stage} ft` : 'N/A'}</span></div>
                      </div>`
                }
              </section>`
            )
            .join('')}
        </div>

        ${
          activeGauge && !activeGauge.isOutOfService && activeGauge.observedSeries && activeGauge.observedSeries.length
            ? `<section class="panel">
                <div class="panel-title"><span>Stage Hydrograph · ${UI().esc(activeGauge.lid)} (${UI().esc(activeGauge.name)})</span></div>
                <canvas id="hydro-chart" class="chart-canvas"></canvas>
              </section>`
            : ''
        }
      </div>

      ${UI().renderProvenanceBar(hydro.provenance)}
    `;

    const chartEl = container.querySelector('#hydro-chart');
    if (chartEl && activeGauge && activeGauge.observedSeries.length) {
      const obsPts = activeGauge.observedSeries.slice(-72);
      const ths = [];
      if (activeGauge.thresholds && activeGauge.thresholds.action && activeGauge.thresholds.action.stage > 0) {
        ths.push({ value: activeGauge.thresholds.action.stage, label: `Action ${activeGauge.thresholds.action.stage}ft`, color: '#eab308' });
      }
      if (activeGauge.thresholds && activeGauge.thresholds.minor && activeGauge.thresholds.minor.stage > 0) {
        ths.push({ value: activeGauge.thresholds.minor.stage, label: `Flood ${activeGauge.thresholds.minor.stage}ft`, color: '#ef4444' });
      }
      UI().drawMultiLineChart(chartEl, {
        labels: obsPts.map((p) => new Date(p.validTime).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit' })),
        unit: 'ft',
        decimals: 2,
        thresholds: ths,
        series: [{ label: `${activeGauge.lid} Stage (${activeGauge.stageUnit})`, color: '#38bdf8', values: obsPts.map((p) => Number(p.primary)) }]
      });
    }

    container.querySelector('#hydro-sel').addEventListener('change', (e) => {
      st.selectedLid = e.target.value;
      renderHydrologyModule(container, ctx);
    });
    container.querySelector('#hydro-add-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const custom = container.querySelector('#hydro-custom-lid').value.trim().toUpperCase();
      if (custom) {
        if (!st.gauges.includes(custom)) st.gauges.unshift(custom);
        st.selectedLid = custom;
        renderHydrologyModule(container, Object.assign({}, ctx, { forceRefresh: true }));
      }
    });
  }

  // ---------------- MODULE L: Tropical Weather Center ----------------
  async function renderTropicalModule(container, ctx) {
    const st = ctx.tropState || (ctx.tropState = { sectorIdx: 0 });
    container.innerHTML = `<div class="loading-state">Polling National Hurricane Center (NHC) active tropical cyclone feed &amp; GOES-19 Tropical Basin imagery…</div>`;

    const trop = await Sources().fetchTropicalBundle(ctx.forceRefresh);
    const sec = trop.satelliteSectors[st.sectorIdx] || trop.satelliteSectors[0];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module L · Tropical Weather &amp; Hurricane Center</h1>
          <p class="module-subtitle">Official NWS National Hurricane Center (NHC) active cyclones &amp; GOES-19 Tropical Atlantic / Gulf / Caribbean sectors</p>
        </div>
        ${UI().authorityBadge(true, 'NOAA NHC')}
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title">
            <span>Active NHC Tropical Cyclones (${trop.activeStorms.length})</span>
            <span class="badge ${trop.activeStorms.length ? 'badge-alert' : 'badge-official'}">${trop.activeStorms.length ? 'ACTIVE CYCLONES' : 'NO ACTIVE TROPICAL CYCLONES'}</span>
          </div>
          ${
            trop.activeStorms.length === 0
              ? `<div class="empty-state">No active tropical depressions, tropical storms, or hurricanes are currently tracked by the National Hurricane Center in the Atlantic or Eastern Pacific basins.</div>`
              : `<div class="grid-2">
                  ${trop.activeStorms
                    .map(
                      (s) => `<div class="metric-box">
                        <span class="metric-label">${UI().esc(s.classification || 'Tropical Cyclone')} · ${UI().esc(s.id || '')}</span>
                        <span class="metric-val">${UI().esc(s.name || 'Unnamed')}</span>
                        <span class="metric-sub">Max Winds: ${UI().esc(s.intensity || '--')} kt · Pressure: ${UI().esc(s.pressure || '--')} hPa · Motion: ${UI().esc(s.movementDir || '')} @ ${UI().esc(s.movementSpeed || '')} kt</span>
                      </div>`
                    )
                    .join('')}
                </div>`
          }
        </section>

        <div class="grid-2">
          <section class="panel" style="text-align:center;">
            <div class="panel-title">
              <span>Tropical Basin Satellite Monitor</span>
              <select id="trop-sec-sel">
                ${trop.satelliteSectors.map((s, i) => `<option value="${i}" ${i === st.sectorIdx ? 'selected' : ''}>${UI().esc(s.title)}</option>`).join('')}
              </select>
            </div>
            <img src="${UI().esc(sec.url)}?t=${Math.floor(Date.now() / 300000)}" alt="${UI().esc(sec.title)}" style="max-width:100%;max-height:400px;border-radius:8px;border:1px solid var(--border-strong);" />
          </section>

          <section class="panel">
            <div class="panel-title"><span>Saffir-Simpson Hurricane Wind Scale Reference</span></div>
            <div class="data-table-wrap">
              <table class="data-table">
                <thead><tr><th>Category</th><th>Sustained (kt)</th><th>Sustained (mph)</th><th>Damage Potential</th></tr></thead>
                <tbody>
                  <tr><td>Tropical Depression</td><td class="mono">&le; 33 kt</td><td class="mono">&le; 38 mph</td><td>Heavy rainfall / localized flooding</td></tr>
                  <tr><td>Tropical Storm</td><td class="mono">34–63 kt</td><td class="mono">39–73 mph</td><td>Gale-force winds &amp; coastal surge</td></tr>
                  <tr><td><strong>Category 1</strong></td><td class="mono">64–82 kt</td><td class="mono">74–95 mph</td><td>Roof/siding &amp; power line damage</td></tr>
                  <tr><td><strong>Category 2</strong></td><td class="mono">83–95 kt</td><td class="mono">96–110 mph</td><td>Extensive roof/tree damage, multi-day outage</td></tr>
                  <tr><td><strong>Category 3 (Major)</strong></td><td class="mono">96–112 kt</td><td class="mono">111–129 mph</td><td>Devastating structural &amp; surge impact</td></tr>
                  <tr><td><strong>Category 4 (Major)</strong></td><td class="mono">113–136 kt</td><td class="mono">130–156 mph</td><td>Catastrophic roof/wall failure</td></tr>
                  <tr><td><strong>Category 5 (Major)</strong></td><td class="mono">&ge; 137 kt</td><td class="mono">&ge; 157 mph</td><td>Total structural failure &amp; uninhabitable</td></tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar(trop.provenance)}
    `;

    container.querySelector('#trop-sec-sel').addEventListener('change', (e) => {
      st.sectorIdx = Number(e.target.value);
      renderTropicalModule(container, ctx);
    });
  }

  // ---------------- MODULE M: Aviation Weather ----------------
  async function renderAviationModule(container, ctx) {
    const loc = ctx.location;
    const st = ctx.avnState || (ctx.avnState = {
      icaos: Array.from(new Set([loc.asos || 'KDTW', 'KONZ', 'KTTF', 'KYIP', 'KARB']))
    });

    container.innerHTML = `<div class="loading-state">Retrieving METAR observations, FAA Flight Categories &amp; Density Altitude for ${st.icaos.join(', ')}…</div>`;

    const avn = await Sources().fetchAviationStations(st.icaos, ctx.forceRefresh);
    const primary = avn.stations[0] || {};

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module M · Aviation Weather Center</h1>
          <p class="module-subtitle">METAR/TAF Telemetry, VFR/MVFR/IFR/LIFR Flight Categories, Density Altitude &amp; Runway Crosswind Vector Calculator</p>
        </div>
        ${UI().authorityBadge(true, 'FAA / NWS AVIATION')}
      </div>

      <div class="stack-md">
        <section class="panel">
          <form id="avn-add-form" class="control-row">
            <input type="text" id="avn-icao-input" placeholder="Add ICAO Airport Code (e.g. KORD, KJFK, KDET)" maxlength="4" style="width:280px;" />
            <button class="btn btn-primary" type="submit">+ Add Airfield</button>
          </form>
        </section>

        <div class="grid-2">
          ${avn.stations
            .map((s) => {
              const catColor =
                s.flightCategory === 'VFR'
                  ? 'badge-official'
                  : s.flightCategory === 'MVFR'
                  ? 'badge-aging'
                  : 'badge-alert';
              return `<section class="panel">
                <div class="panel-title">
                  <span>${UI().esc(s.icao)}</span>
                  <span class="badge ${catColor}">${UI().esc(s.flightCategory || 'UNKN')}</span>
                </div>
                ${
                  s.error
                    ? `<div class="error-state">${UI().esc(s.error)}</div>`
                    : `<div class="grid-metrics">
                        <div class="metric-box"><span class="metric-label">Wind</span><span class="metric-val">${s.windDirDeg != null ? s.windDirDeg + '°' : 'VRB'} / ${s.windKt || 0} kt</span><span class="metric-sub">${s.windGustKt ? 'Gust ' + s.windGustKt + ' kt' : 'Steady'}</span></div>
                        <div class="metric-box"><span class="metric-label">Vis / Ceiling</span><span class="metric-val">${s.visibilityMi ?? '--'} SM</span><span class="metric-sub">${s.ceilingFt != null ? s.ceilingFt + ' ft AGL' : 'Unlimited'}</span></div>
                        <div class="metric-box"><span class="metric-label">Temp / Dew</span><span class="metric-val">${s.tempC != null ? s.tempC + '°C' : '--'}</span><span class="metric-sub">Td ${s.dewpointC != null ? s.dewpointC + '°C' : '--'}</span></div>
                        <div class="metric-box"><span class="metric-label">Altimeter / DA</span><span class="metric-val">${s.altimeterInHg || '--'}"</span><span class="metric-sub">DA ${s.densityAltitudeFt != null ? s.densityAltitudeFt + ' ft' : 'N/A'}</span></div>
                      </div>
                      <div class="bulletin-pre" style="margin-top:8px;padding:7px;">${UI().esc(s.rawMetar)}</div>`
                }
              </section>`;
            })
            .join('')}
        </div>

        <section class="panel">
          <div class="panel-title"><span>Runway Crosswind &amp; Headwind Vector Solver</span></div>
          <div class="control-row">
            <label>Runway Heading (° mag, e.g. 220 for RWY 22L at KDTW): <input type="number" id="rwy-hdg" value="220" min="1" max="360" style="width:85px;" /></label>
            <label>Wind Dir (°): <input type="number" id="rwy-wdir" value="${primary.windDirDeg || 250}" min="0" max="360" style="width:85px;" /></label>
            <label>Wind Speed (kt): <input type="number" id="rwy-wspd" value="${primary.windGustKt || primary.windKt || 14}" min="0" style="width:85px;" /></label>
            <button class="btn btn-primary" id="btn-calc-xwind" type="button">Compute Components</button>
          </div>
          <div id="rwy-xwind-out" class="bulletin-pre" style="margin-top:8px;"></div>
        </section>
      </div>

      ${UI().renderProvenanceBar(avn.provenance)}
    `;

    const solveXwind = () => {
      const rwy = parseFloat(container.querySelector('#rwy-hdg').value) || 220;
      const wd = parseFloat(container.querySelector('#rwy-wdir').value) || 0;
      const ws = parseFloat(container.querySelector('#rwy-wspd').value) || 0;
      const diffRad = ((wd - rwy) * Math.PI) / 180.0;
      const headKt = ws * Math.cos(diffRad);
      const crossKt = ws * Math.sin(diffRad);
      container.querySelector('#rwy-xwind-out').textContent =
        `Longitudinal : ${headKt >= 0 ? `Headwind ${headKt.toFixed(1)} kt` : `TAILWIND ${Math.abs(headKt).toFixed(1)} kt`}\n` +
        `Lateral      : ${Math.abs(crossKt).toFixed(1)} kt Crosswind from the ${crossKt >= 0 ? 'RIGHT' : 'LEFT'}`;
    };
    solveXwind();
    container.querySelector('#btn-calc-xwind').addEventListener('click', solveXwind);

    container.querySelector('#avn-add-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = container.querySelector('#avn-icao-input').value.trim().toUpperCase();
      if (code.length >= 3 && !st.icaos.includes(code)) {
        st.icaos.unshift(code);
        renderAviationModule(container, Object.assign({}, ctx, { forceRefresh: true }));
      }
    });
  }

  // ---------------- MODULE N: Marine & Great Lakes Weather ----------------
  async function renderMarineModule(container, ctx) {
    const loc = ctx.location;
    const st = ctx.marineState || (ctx.marineState = { station: loc.coopsStation || '9044020' });

    container.innerHTML = `<div class="loading-state">Acquiring NOAA CO-OPS 6-minute water levels (${UI().esc(st.station)}) &amp; Marine wave/swell guidance…</div>`;

    const marine = await Sources().fetchMarineBundle(loc.lat, loc.lon, st.station, ctx.forceRefresh);
    const wc = marine.wavesCurrent || {};

    const presetStations = [
      ['9044020', '9044020 — Gibraltar, MI (Lake Erie / Mouth of Detroit River · Flat Rock)'],
      ['9044030', '9044030 — Wyandotte, MI (Detroit River Downriver)'],
      ['9044049', '9044049 — Windmill Point, MI (Lake St. Clair)'],
      ['9063085', '9063085 — Toledo, OH (Western Lake Erie)'],
      ['8518750', '8518750 — The Battery, New York Harbor'],
      ['8723214', '8723214 — Virginia Key / Miami, FL'],
      ['9414290', '9414290 — San Francisco Golden Gate, CA']
    ];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module N · Marine &amp; Great Lakes Workstation</h1>
          <p class="module-subtitle">NOAA CO-OPS 6-Minute Water Levels / Tides (${UI().esc(marine.stationMeta.name || st.station)}) &amp; Wave/Swell Diagnostics</p>
        </div>
        ${UI().authorityBadge(true, 'NOAA CO-OPS')}
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="control-row">
            <label>NOAA CO-OPS Water-Level Station:
              <select id="marine-coops-sel">
                ${presetStations.map(([id, lbl]) => `<option value="${id}" ${id === st.station ? 'selected' : ''}>${UI().esc(lbl)}</option>`).join('')}
              </select>
            </label>
          </div>
        </section>

        <div class="grid-metrics">
          <div class="metric-box"><span class="metric-label">Water Level</span><span class="metric-val">${marine.latestWaterLevelFt != null ? `${marine.latestWaterLevelFt.toFixed(2)} ft` : 'N/A'}</span><span class="metric-sub">${UI().esc(marine.datum)}</span></div>
          <div class="metric-box"><span class="metric-label">Station</span><span class="metric-val" style="font-size:0.95rem;">${UI().esc(marine.stationMeta.name || st.station)}</span><span class="metric-sub">ID ${UI().esc(st.station)}</span></div>
          <div class="metric-box"><span class="metric-label">Sig. Wave Height</span><span class="metric-val">${wc.wave_height != null ? `${wc.wave_height} ft` : 'Inland / 0 ft'}</span><span class="metric-sub">Period: ${wc.wave_period != null ? `${wc.wave_period} s` : 'N/A'}</span></div>
          <div class="metric-box"><span class="metric-label">Wave / Swell Dir</span><span class="metric-val">${wc.wave_direction != null ? `${wc.wave_direction}°` : 'N/A'}</span><span class="metric-sub">Swell: ${wc.swell_wave_height != null ? `${wc.swell_wave_height} ft` : '0 ft'}</span></div>
        </div>

        <section class="panel">
          <div class="panel-title"><span>NOAA CO-OPS Water Level Curve (Trailing 48 Readings · 6-Min Cadence)</span></div>
          <canvas id="marine-wl-chart" class="chart-canvas"></canvas>
        </section>
      </div>

      ${UI().renderProvenanceBar(marine.provenance)}
    `;

    if (marine.waterSeries && marine.waterSeries.length) {
      UI().drawMultiLineChart(container.querySelector('#marine-wl-chart'), {
        labels: marine.waterSeries.map((d) => d.t.slice(11, 16) + 'Z'),
        unit: 'ft',
        decimals: 2,
        series: [
          {
            label: `${marine.stationMeta.name || st.station} (${marine.datum})`,
            color: '#0ea5e9',
            values: marine.waterSeries.map((d) => Number(d.v))
          }
        ]
      });
    }

    container.querySelector('#marine-coops-sel').addEventListener('change', (e) => {
      st.station = e.target.value;
      renderMarineModule(container, ctx);
    });
  }

  // ---------------- MODULE O: Air Quality Monitoring ----------------
  async function renderAirQualityModule(container, ctx) {
    const loc = ctx.location;
    const prefs = Storage().getPreferences();
    container.innerHTML = `<div class="loading-state">Loading US EPA Air Quality Index, trace gases, particulate matter &amp; UV telemetry for ${UI().esc(loc.name)}…</div>`;

    let aq = null;
    let aqErr = null;
    try {
      aq = await Sources().fetchAirQualityBundle(loc.lat, loc.lon, prefs.airNowApiKey, ctx.forceRefresh);
    } catch (err) {
      aqErr = err.message;
      aq = {
        current: {},
        hourly: {},
        provenance: global.AtmosphereHTTP.buildProvenance('OPEN_METEO_AQ', { error: aqErr })
      };
    }
    const c = aq.current || {};
    const aqi = c.us_aqi != null ? c.us_aqi : null;

    const aqiCat =
      aqi == null
        ? ['Rate Limited / Pending', 'badge-aging', `Upstream AQ gateway status: ${aqErr || 'Unavailable'}. Supply an EPA AirNow API key below or retry shortly.`]
        : aqi <= 50
        ? ['Good (0–50)', 'badge-official', 'Air quality is satisfactory, and air pollution poses little or no risk.']
        : aqi <= 100
        ? ['Moderate (51–100)', 'badge-aging', 'Acceptable; unusually sensitive individuals should consider limiting prolonged outdoor exertion.']
        : aqi <= 150
        ? ['Unhealthy for Sensitive Groups (101–150)', 'badge-stale', 'Members of sensitive groups (asthma, respiratory disease) may experience health effects.']
        : ['Unhealthy / Hazardous (>150)', 'badge-alert', 'Everyone may begin to experience adverse health effects; limit outdoor exertion.'];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module O · Air Quality &amp; Atmospheric Chemistry</h1>
          <p class="module-subtitle">US EPA AQI, Fine Particulates (PM2.5 / PM10), Trace Gases (O₃, NO₂, SO₂, CO), Dust, AOD &amp; UV Index</p>
        </div>
        <span class="badge ${aqiCat[1]}">${aqiCat[0]}</span>
      </div>

      <div class="stack-md">
        <div class="grid-metrics">
          <div class="metric-box"><span class="metric-label">US EPA AQI</span><span class="metric-val">${c.us_aqi ?? 'N/A'}</span><span class="metric-sub">EU AQI: ${c.european_aqi ?? '--'}</span></div>
          <div class="metric-box"><span class="metric-label">PM2.5 Fine</span><span class="metric-val">${c.pm2_5 ?? '--'} µg/m³</span><span class="metric-sub">Fine Smoke/Particulate</span></div>
          <div class="metric-box"><span class="metric-label">PM10 Coarse</span><span class="metric-val">${c.pm10 ?? '--'} µg/m³</span><span class="metric-sub">Dust: ${c.dust ?? 0} µg/m³</span></div>
          <div class="metric-box"><span class="metric-label">Ozone (O₃)</span><span class="metric-val">${c.ozone ?? '--'} µg/m³</span><span class="metric-sub">Tropospheric</span></div>
          <div class="metric-box"><span class="metric-label">NO₂ / SO₂</span><span class="metric-val">${c.nitrogen_dioxide ?? '--'} / ${c.sulphur_dioxide ?? '--'}</span><span class="metric-sub">µg/m³</span></div>
          <div class="metric-box"><span class="metric-label">CO / UV Index</span><span class="metric-val">${c.carbon_monoxide ?? '--'} µg/m³</span><span class="metric-sub">UV: ${c.uv_index ?? 0} · AOD: ${c.aerosol_optical_depth ?? '--'}</span></div>
        </div>

        <section class="panel">
          <div class="panel-title"><span>72-Hour US EPA AQI &amp; PM2.5 Forecast Trend</span></div>
          <canvas id="aq-chart" class="chart-canvas"></canvas>
          <p class="metric-sub" style="margin:8px 0 0;"><strong>Health Guidance:</strong> ${UI().esc(aqiCat[2])}</p>
        </section>

        <section class="panel">
          <div class="panel-title"><span>Optional Direct EPA AirNow API Key Integration</span></div>
          <form id="airnow-form" class="control-row">
            <input type="text" id="airnow-key-input" placeholder="Optional personal airnowapi.org API Key" value="${UI().esc(prefs.airNowApiKey || '')}" style="flex:1;" />
            <button class="btn btn-primary" type="submit">Save Key &amp; Query AirNow</button>
          </form>
          ${aq.airNowDirect ? `<div class="bulletin-pre" style="margin-top:8px;">${UI().esc(JSON.stringify(aq.airNowDirect, null, 2))}</div>` : ''}
        </section>
      </div>

      ${UI().renderProvenanceBar(aq.provenance)}
    `;

    const hr = aq.hourly || {};
    if (hr.time && hr.time.length) {
      UI().drawMultiLineChart(container.querySelector('#aq-chart'), {
        labels: hr.time.slice(0, 72).map((t) => new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit' })),
        decimals: 0,
        thresholds: [
          { value: 50, label: 'Moderate (50)', color: '#eab308' },
          { value: 100, label: 'USG (100)', color: '#f97316' }
        ],
        series: [
          { label: 'US EPA AQI', color: '#22c55e', values: (hr.us_aqi || []).slice(0, 72) },
          { label: 'PM2.5 (µg/m³)', color: '#38bdf8', values: (hr.pm2_5 || []).slice(0, 72) }
        ]
      });
    }

    container.querySelector('#airnow-form').addEventListener('submit', (e) => {
      e.preventDefault();
      Storage().updatePreferences({ airNowApiKey: container.querySelector('#airnow-key-input').value.trim() });
      renderAirQualityModule(container, Object.assign({}, ctx, { forceRefresh: true }));
    });
  }

  // ---------------- MODULE U: Astronomy ----------------
  async function renderAstronomyModule(container, ctx) {
    const loc = ctx.location;
    const eph = global.AtmosphereAstronomy.computeEphemeris(new Date(), loc.lat, loc.lon, 30);
    const fmtT = (d) => (d instanceof Date && !isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—');

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module U · Solar, Lunar &amp; Stargazing Ephemeris</h1>
          <p class="module-subtitle">Jean Meeus precision astronomical solver for ${UI().esc(loc.name)} (${loc.lat.toFixed(4)}°N, ${Math.abs(loc.lon).toFixed(4)}°W)</p>
        </div>
        ${UI().authorityBadge(false, 'MEEUS EPHEMERIS')}
      </div>

      <div class="stack-md">
        <div class="grid-metrics">
          <div class="metric-box"><span class="metric-label">Sunrise / Sunset</span><span class="metric-val" style="font-size:1.0rem;">${fmtT(eph.sunTimes.sunrise)} / ${fmtT(eph.sunTimes.sunset)}</span><span class="metric-sub">Day Length ${eph.sunTimes.dayLengthHrs ?? '--'} hr</span></div>
          <div class="metric-box"><span class="metric-label">Solar Alt / Az</span><span class="metric-val">${eph.sunPos.altitudeDeg}°</span><span class="metric-sub">Azimuth ${eph.sunPos.azimuthDeg}°</span></div>
          <div class="metric-box"><span class="metric-label">Civil Twilight</span><span class="metric-val" style="font-size:1.0rem;">${fmtT(eph.sunTimes.civilDawn)} / ${fmtT(eph.sunTimes.civilDusk)}</span><span class="metric-sub">Solar Noon ${fmtT(eph.sunTimes.solarNoon)}</span></div>
          <div class="metric-box"><span class="metric-label">Astronomical Dark</span><span class="metric-val" style="font-size:1.0rem;">${fmtT(eph.sunTimes.astronomicalDawn)} / ${fmtT(eph.sunTimes.astronomicalDusk)}</span><span class="metric-sub">-18° Horizon</span></div>
          <div class="metric-box"><span class="metric-label">Lunar Phase</span><span class="metric-val" style="font-size:1.0rem;">${UI().esc(eph.moonIllum.phaseName)}</span><span class="metric-sub">${eph.moonIllum.illuminationPct}% · Age ${eph.moonIllum.ageDays}d</span></div>
          <div class="metric-box"><span class="metric-label">Moonrise / Set</span><span class="metric-val" style="font-size:1.0rem;">${fmtT(eph.moonTimes.moonrise)} / ${fmtT(eph.moonTimes.moonset)}</span><span class="metric-sub">${eph.moonPos.distanceKm.toLocaleString()} km</span></div>
          <div class="metric-box"><span class="metric-label">Stargazing Score</span><span class="metric-val">${eph.stargazingScore} / 100</span><span class="metric-sub">Cloud + Lunar Glare</span></div>
        </div>

        <section class="panel">
          <div class="panel-title"><span>24-Hour Solar Elevation Arc (° Above/Below Horizon)</span></div>
          <canvas id="astro-sun-chart" class="chart-canvas"></canvas>
        </section>
      </div>

      ${UI().renderProvenanceBar(null)}
    `;

    UI().drawMultiLineChart(container.querySelector('#astro-sun-chart'), {
      labels: eph.solarCurve.map((c) => `${String(c.hour).padStart(2, '0')}:00`),
      unit: '°',
      decimals: 0,
      thresholds: [
        { value: 0, label: 'Horizon 0°', color: '#f59e0b' },
        { value: -18, label: 'Astro Dark -18°', color: '#38bdf8' }
      ],
      series: [{ label: 'Solar Elevation (°)', color: '#fbbf24', values: eph.solarCurve.map((c) => c.altitudeDeg) }]
    });
  }

  // ---------------- MODULE V: Solar & Space Weather ----------------
  async function renderSpaceModule(container, ctx) {
    const loc = ctx.location;
    container.innerHTML = `<div class="loading-state">Polling NOAA Space Weather Prediction Center (SWPC) geomagnetic Kp, ACE/DSCOVR solar wind, IMF Bz &amp; GOES X-Ray flux…</div>`;

    const sw = await Sources().fetchSpaceWeatherBundle(ctx.forceRefresh);
    const gScale = (sw.scales.G && sw.scales.G.Scale) || '0';
    const sScale = (sw.scales.S && sw.scales.S.Scale) || '0';
    const rScale = (sw.scales.R && sw.scales.R.Scale) || '0';

    // Aurora equatorward geomagnetic visibility estimate: Kp >= 6 typically reaches Michigan (~42°N geographic / ~52°N geomagnetic)
    const auroraMiStatus =
      (sw.latestKp || 0) >= 6
        ? 'HIGH AURORA PROBABILITY across Downriver & Southern Michigan (Kp >= 6)!'
        : (sw.latestKp || 0) >= 5
        ? 'MODERATE AURORA CHANCE on Northern Horizon from dark Michigan sites (G1 Storm).'
        : `QUIET GEOMAGNETIC FIELD (Kp ${sw.latestKp ?? '--'}; Kp >= 5–6 required for 42.1°N Michigan visibility).`;

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module V · Solar &amp; Space Weather Center</h1>
          <p class="module-subtitle">Official NOAA SWPC R/S/G Scales, 1-Min Planetary Kp, Real-Time Solar Wind &amp; Mid-Latitude Aurora Diagnostics</p>
        </div>
        ${UI().authorityBadge(true, 'NOAA SWPC')}
      </div>

      <div class="stack-md">
        <div class="grid-metrics">
          <div class="metric-box"><span class="metric-label">Geomagnetic Storm</span><span class="metric-val">G${UI().esc(gScale)}</span><span class="metric-sub">${UI().esc((sw.scales.G && sw.scales.G.Text) || 'None')}</span></div>
          <div class="metric-box"><span class="metric-label">Solar Radiation</span><span class="metric-val">S${UI().esc(sScale)}</span><span class="metric-sub">${UI().esc((sw.scales.S && sw.scales.S.Text) || 'None')}</span></div>
          <div class="metric-box"><span class="metric-label">Radio Blackout</span><span class="metric-val">R${UI().esc(rScale)}</span><span class="metric-sub">${UI().esc((sw.scales.R && sw.scales.R.Text) || 'None')}</span></div>
          <div class="metric-box"><span class="metric-label">Planetary Kp</span><span class="metric-val">${sw.latestKp ?? 'N/A'}</span><span class="metric-sub">1-Min Estimated Kp</span></div>
          <div class="metric-box"><span class="metric-label">Solar Wind Speed</span><span class="metric-val">${sw.solarWindSpeedKms != null ? `${sw.solarWindSpeedKms} km/s` : 'N/A'}</span><span class="metric-sub">${UI().esc(sw.solarWindSource)} · ρ=${sw.solarWindDensityCm3 ?? '--'} cm⁻³</span></div>
          <div class="metric-box"><span class="metric-label">IMF Bz / Bt</span><span class="metric-val">${sw.imfBzNt != null ? `${sw.imfBzNt} nT` : 'N/A'}</span><span class="metric-sub">Bt ${sw.imfBtNt ?? '--'} nT (Bz &lt; 0 favors aurora)</span></div>
        </div>

        <section class="panel">
          <div class="panel-title"><span>Aurora Borealis Outlook for ${UI().esc(loc.name)} (${loc.lat.toFixed(1)}°N)</span></div>
          <p style="margin:0;font-size:0.86rem;">${UI().esc(auroraMiStatus)}</p>
        </section>

        <section class="panel">
          <div class="panel-title"><span>Planetary Kp Index Trend (Trailing 90 Minutes)</span></div>
          <canvas id="space-kp-chart" class="chart-canvas"></canvas>
        </section>

        <section class="panel">
          <div class="panel-title"><span>Recent Official NOAA SWPC Space Weather Bulletins</span></div>
          <div class="stack-md" style="max-height:260px;overflow-y:auto;">
            ${sw.alerts
              .slice(0, 6)
              .map(
                (a) => `<div class="bulletin-pre" style="margin:0;">Issued ${UI().esc(a.issue_datetime || '')}\n${UI().esc(a.message || '')}</div>`
              )
              .join('')}
          </div>
        </section>
      </div>

      ${UI().renderProvenanceBar(sw.provenance)}
    `;

    if (sw.kpSeries && sw.kpSeries.length) {
      UI().drawMultiLineChart(container.querySelector('#space-kp-chart'), {
        labels: sw.kpSeries.map((k) => (k.time_tag || '').slice(11, 16) + 'Z'),
        decimals: 1,
        yMin: 0,
        yMax: 9,
        thresholds: [{ value: 5, label: 'G1 Storm (Kp 5)', color: '#ef4444' }],
        series: [{ label: 'Estimated Kp', color: '#22c55e', values: sw.kpSeries.map((k) => Number(k.estimated_kp || k.kp_index || 0)) }]
      });
    }
  }

  // ---------------- MODULE W: Earthquake Monitoring ----------------
  async function renderEarthquakesModule(container, ctx) {
    const loc = ctx.location;
    const st = ctx.quakeState || (ctx.quakeState = { minMag: 2.5, days: 7 });

    container.innerHTML = `<div class="loading-state">Querying USGS FDSN Global Seismic Event Catalog (M${st.minMag}+ · Past ${st.days} days)…</div>`;

    const quakes = await Sources().fetchEarthquakesBundle(loc, st.minMag, st.days, ctx.forceRefresh);

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module W · USGS Seismic &amp; Earthquake Monitoring</h1>
          <p class="module-subtitle">Real-time USGS GeoJSON seismic catalog with epicentral distance from ${UI().esc(loc.name)}</p>
        </div>
        ${UI().authorityBadge(true, 'USGS HAZARDS')}
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="control-row">
            <label>Minimum Magnitude:
              <select id="qk-mag-sel">
                <option value="1.0" ${st.minMag === 1.0 ? 'selected' : ''}>M 1.0+ (Micro / Local)</option>
                <option value="2.5" ${st.minMag === 2.5 ? 'selected' : ''}>M 2.5+ (Felt / Regional)</option>
                <option value="4.5" ${st.minMag === 4.5 ? 'selected' : ''}>M 4.5+ (Moderate Global)</option>
                <option value="6.0" ${st.minMag === 6.0 ? 'selected' : ''}>M 6.0+ (Major Global)</option>
              </select>
            </label>
            <label>Time Window:
              <select id="qk-days-sel">
                <option value="1" ${st.days === 1 ? 'selected' : ''}>Past 24 Hours</option>
                <option value="7" ${st.days === 7 ? 'selected' : ''}>Past 7 Days</option>
                <option value="30" ${st.days === 30 ? 'selected' : ''}>Past 30 Days</option>
              </select>
            </label>
            <span class="mono">${quakes.count} events loaded</span>
          </div>
        </section>

        <section class="panel">
          <div class="data-table-wrap" style="max-height:460px;overflow-y:auto;">
            <table class="data-table">
              <thead><tr><th>Mag</th><th>Location / Fault Region</th><th>Time</th><th>Depth</th><th>Dist from ${UI().esc(loc.name)}</th><th>Tsunami</th></tr></thead>
              <tbody>
                ${quakes.events
                  .map(
                    (q) => `<tr>
                      <td class="mono"><strong>M ${q.mag != null ? q.mag.toFixed(1) : '--'}</strong></td>
                      <td>${UI().esc(q.place)}</td>
                      <td class="mono">${UI().esc(UI().fmtUtcAndLocal(q.time))}</td>
                      <td class="mono">${q.depthKm ?? '--'} km</td>
                      <td class="mono">${q.distanceMi.toLocaleString()} mi</td>
                      <td>${q.tsunami ? '<span class="badge badge-alert">TSUNAMI</span>' : 'No'}</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      ${UI().renderProvenanceBar(quakes.provenance)}
    `;

    container.querySelector('#qk-mag-sel').addEventListener('change', (e) => {
      st.minMag = parseFloat(e.target.value);
      renderEarthquakesModule(container, ctx);
    });
    container.querySelector('#qk-days-sel').addEventListener('change', (e) => {
      st.days = parseInt(e.target.value, 10);
      renderEarthquakesModule(container, ctx);
    });
  }

  // ---------------- MODULE X: Wildfire Monitoring ----------------
  async function renderWildfireModule(container, ctx) {
    const loc = ctx.location;
    container.innerHTML = `<div class="loading-state">Loading NIFC WFIGS Active US Wildfire Perimeters/Incidents, NASA Earthdata EONET &amp; NWS Fire Weather grids…</div>`;

    const [fires, nws] = await Promise.all([
      Sources().fetchWildfireBundle(loc, ctx.forceRefresh),
      Sources().fetchNwsLocationBundle(loc, false).catch(() => null)
    ]);

    const haines = nws && nws.gridDiagnostics ? nws.gridDiagnostics.maxHainesIndex : null;

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module X · Wildfire &amp; Fire Weather Monitoring</h1>
          <p class="module-subtitle">Official NIFC WFIGS Active US Wildfires (&gt;50 acres), NASA EOSDIS EONET Global Hazards &amp; NWS Haines Fire Index</p>
        </div>
        ${UI().authorityBadge(true, 'NIFC / NASA EONET')}
      </div>

      <div class="stack-md">
        <div class="grid-3">
          <div class="metric-box"><span class="metric-label">Active US Fires (&gt;50 ac)</span><span class="metric-val">${fires.usFires.length}</span><span class="metric-sub">NIFC WFIGS Feed</span></div>
          <div class="metric-box"><span class="metric-label">NASA EONET Open Events</span><span class="metric-val">${fires.globalEvents.length}</span><span class="metric-sub">Global Fires / Volcanoes</span></div>
          <div class="metric-box"><span class="metric-label">Local NWS Haines Index</span><span class="metric-val">${haines != null ? haines : 'Low (2–3)'}</span><span class="metric-sub">Plume-Dominated Growth Scale 2–6</span></div>
        </div>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>NIFC Active US Wildfire Incidents</span></div>
            ${
              fires.usFires.length === 0
                ? `<div class="empty-state">No active large wildfire incidents (&gt;50 acres) currently reported in NIFC WFIGS.</div>`
                : `<div class="data-table-wrap" style="max-height:380px;overflow-y:auto;">
                    <table class="data-table">
                      <thead><tr><th>Incident</th><th>State</th><th>Acres</th><th>Contained</th><th>Dist</th></tr></thead>
                      <tbody>
                        ${fires.usFires
                          .map(
                            (f) => `<tr>
                              <td><strong>${UI().esc(f.name)}</strong></td>
                              <td class="mono">${UI().esc(f.state)}</td>
                              <td class="mono">${f.acres.toLocaleString()}</td>
                              <td class="mono">${f.containedPct != null ? `${f.containedPct}%` : '—'}</td>
                              <td class="mono">${f.distanceMi != null ? `${f.distanceMi} mi` : '—'}</td>
                            </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>`
            }
          </section>

          <section class="panel">
            <div class="panel-title"><span>NASA Earthdata EONET Global Environmental Events</span></div>
            <div class="data-table-wrap" style="max-height:380px;overflow-y:auto;">
              <table class="data-table">
                <thead><tr><th>Event Title</th><th>Category</th><th>Coordinates</th></tr></thead>
                <tbody>
                  ${fires.globalEvents
                    .map(
                      (ev) => `<tr>
                        <td><strong>${UI().esc(ev.title)}</strong></td>
                        <td>${UI().esc(ev.category)}</td>
                        <td class="mono">${ev.lat != null ? `${Number(ev.lat).toFixed(2)}, ${Number(ev.lon).toFixed(2)}` : '—'}</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar(fires.provenance)}
    `;
  }

  global.AtmosphereModulesDomain = {
    hydrology: renderHydrologyModule,
    tropical: renderTropicalModule,
    aviation: renderAviationModule,
    marine: renderMarineModule,
    airquality: renderAirQualityModule,
    astronomy: renderAstronomyModule,
    space: renderSpaceModule,
    earthquakes: renderEarthquakesModule,
    wildfire: renderWildfireModule
  };
})(typeof window !== 'undefined' ? window : globalThis);
