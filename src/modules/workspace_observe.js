/* ============================================================================
 * ATMOSPHERE ULTIMATE — Workspace 1: OBSERVE
 * Modules: A (Observation & Forecast + Ag/Road/Solar), AC (Multi-Location),
 *          AE (Custom Dashboard Builder), AF (iOS Widgets), Y (Personal Wx Stations)
 * ============================================================================ */

(function (global) {
  'use strict';

  const UI = () => global.AtmosphereUI;
  const Storage = () => global.AtmosphereStorage;
  const Sources = () => global.AtmosphereSources;

  // ---------------- MODULE A: Weather Observation & Forecasting ----------------
  async function renderForecastModule(container, ctx) {
    const loc = ctx.location;
    container.innerHTML = `<div class="loading-state">Acquiring official NWS ${UI().esc(loc.wfo)} gridpoints, ${UI().esc(loc.asos)} surface telemetry, and solar/agricultural diagnostics for ${UI().esc(loc.name)}…</div>`;

    const [nws, nwp] = await Promise.all([
      Sources().fetchNwsLocationBundle(loc, ctx.forceRefresh),
      Sources().fetchAppliedDiagnostics(loc.lat, loc.lon, ctx.forceRefresh).catch(() => null)
    ]);

    const obs = nws.currentObs || {};
    const gd = nws.gridDiagnostics || {};
    const diag = (nwp && nwp.diagnosticsHourly) || {};
    const curRad = diag.shortwave_radiation ? diag.shortwave_radiation[0] : null;
    const curDni = diag.direct_normal_irradiance ? diag.direct_normal_irradiance[0] : null;
    const curSoilT = diag.soil_temperature_0cm ? diag.soil_temperature_0cm[0] : null;
    const curSoilM = diag.soil_moisture_0_to_1cm ? diag.soil_moisture_0_to_1cm[0] : null;
    const curEt0 = diag.et0_fao_evapotranspiration ? diag.et0_fao_evapotranspiration[0] : null;

    const wbC =
      obs.tempC != null && obs.dewpointC != null
        ? global.AtmosphereThermo.wetBulbTempC(obs.pressureHpa || 1013, obs.tempC, obs.dewpointC)
        : null;

    const roadStatus =
      obs.tempF != null && obs.tempF <= 32
        ? 'Sub-freezing air: watch bridges/overpasses for black ice'
        : curSoilT != null && curSoilT <= 33
        ? 'Near-freezing surface skin temperature'
        : 'Above freezing · Normal pavement thermal state';

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module A · Weather Observation &amp; Forecasting</h1>
          <p class="module-subtitle">${UI().esc(loc.name)} (${loc.lat.toFixed(4)}°N, ${Math.abs(loc.lon).toFixed(4)}°W) · WFO ${UI().esc(nws.wfo)} · Radar ${UI().esc(nws.radarStation)}</p>
        </div>
        <div class="control-row">
          ${UI().authorityBadge(nws.isNwsOfficial, nws.isNwsOfficial ? 'OFFICIAL NWS FORECAST' : 'NWP FALLBACK')}
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title">
            <span>Live Surface Observation · Station ${UI().esc(obs.station || loc.asos)}</span>
            <span class="mono">${UI().esc(obs.description || 'Live')}</span>
          </div>
          <div class="grid-metrics">
            <div class="metric-box">
              <span class="metric-label">Temperature</span>
              <span class="metric-val">${UI().fmtTempFromF(obs.tempF)}</span>
              <span class="metric-sub">${obs.windChillF != null ? `Wind Chill ${UI().fmtTempFromF(obs.windChillF)}` : obs.heatIndexF != null ? `Heat Index ${UI().fmtTempFromF(obs.heatIndexF)}` : 'Ambient'}</span>
            </div>
            <div class="metric-box">
              <span class="metric-label">Dewpoint / RH</span>
              <span class="metric-val">${UI().fmtTempFromF(obs.dewpointF)}</span>
              <span class="metric-sub">RH ${obs.rhPct != null ? `${obs.rhPct}%` : 'N/A'}</span>
            </div>
            <div class="metric-box">
              <span class="metric-label">Wet-Bulb Temp</span>
              <span class="metric-val">${wbC != null ? UI().fmtTempFromC(wbC) : 'N/A'}</span>
              <span class="metric-sub">Psychrometric Tw</span>
            </div>
            <div class="metric-box">
              <span class="metric-label">Wind Vector</span>
              <span class="metric-val">${UI().fmtWindFromMph(obs.windMph)}</span>
              <span class="metric-sub">Dir ${obs.windDirDeg != null ? `${obs.windDirDeg}°` : 'VRB'}${obs.windGustMph ? ` · Gust ${UI().fmtWindFromMph(obs.windGustMph)}` : ''}</span>
            </div>
            <div class="metric-box">
              <span class="metric-label">Sea-Level Pressure</span>
              <span class="metric-val">${obs.pressureHpa != null ? UI().fmtPresFromHpa(obs.pressureHpa) : 'N/A'}</span>
              <span class="metric-sub">Barometric</span>
            </div>
            <div class="metric-box">
              <span class="metric-label">Visibility</span>
              <span class="metric-val">${obs.visibilityMi != null ? `${obs.visibilityMi} mi` : 'N/A'}</span>
              <span class="metric-sub">Surface Horizontal</span>
            </div>
            <div class="metric-box">
              <span class="metric-label">48h QPF / Snow</span>
              <span class="metric-val">${gd.qpfNext48hIn != null ? UI().fmtPrecipFromIn(gd.qpfNext48hIn) : '0.00 in'}</span>
              <span class="metric-sub">Snow: ${gd.snowNext48hIn != null ? `${gd.snowNext48hIn}"` : '0.0"'} · Ice: ${gd.iceNext48hIn != null ? `${gd.iceNext48hIn}"` : '0.0"'}</span>
            </div>
            <div class="metric-box">
              <span class="metric-label">Thunder / Mixing</span>
              <span class="metric-val">${gd.maxThunderProbPct != null ? `${gd.maxThunderProbPct}%` : '0%'}</span>
              <span class="metric-sub">Mix Hgt: ${gd.mixingHeightFt != null ? `${gd.mixingHeightFt} ft` : 'N/A'}</span>
            </div>
          </div>
          ${obs.rawMetar ? `<div class="bulletin-pre" style="margin-top:10px;padding:7px 10px;">METAR: ${UI().esc(obs.rawMetar)}</div>` : ''}
        </section>

        <section class="panel">
          <div class="panel-title">
            <span>36-Hour Hourly Temperature &amp; Precipitation Probability</span>
            <span class="mono">${nws.hourly.length} hourly periods</span>
          </div>
          <canvas id="forecast-hourly-chart" class="chart-canvas"></canvas>
        </section>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title">
              <span>Official 7-Day NWS Forecast Periods</span>
              ${UI().authorityBadge(nws.isNwsOfficial, 'OFFICIAL')}
            </div>
            <div class="data-table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>Period</th><th>Temp</th><th>PoP</th><th>Wind</th><th>Forecast Summary</th></tr>
                </thead>
                <tbody>
                  ${nws.periods
                    .slice(0, 14)
                    .map((p) => {
                      const pop = p.probabilityOfPrecipitation && p.probabilityOfPrecipitation.value != null ? `${p.probabilityOfPrecipitation.value}%` : '—';
                      return `<tr>
                        <td><strong>${UI().esc(p.name)}</strong></td>
                        <td class="mono">${UI().fmtTempFromF(p.temperature)}</td>
                        <td class="mono">${pop}</td>
                        <td class="mono">${UI().esc(p.windSpeed || '')} ${UI().esc(p.windDirection || '')}</td>
                        <td>${UI().esc(p.shortForecast || '')}</td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          </section>

          <section class="panel">
            <div class="panel-title">
              <span>Applied Meteorology: Solar Energy, Agriculture &amp; Road</span>
              ${UI().authorityBadge(false, 'NWP DIAGNOSTICS')}
            </div>
            <div class="grid-metrics">
              <div class="metric-box">
                <span class="metric-label">Solar GHI (Shortwave)</span>
                <span class="metric-val">${curRad != null ? `${curRad} W/m²` : 'N/A'}</span>
                <span class="metric-sub">PV Global Horizontal</span>
              </div>
              <div class="metric-box">
                <span class="metric-label">Direct Normal (DNI)</span>
                <span class="metric-val">${curDni != null ? `${curDni} W/m²` : 'N/A'}</span>
                <span class="metric-sub">Tracking Solar Array</span>
              </div>
              <div class="metric-box">
                <span class="metric-label">Soil Temp (0 cm)</span>
                <span class="metric-val">${curSoilT != null ? UI().fmtTempFromF(curSoilT) : 'N/A'}</span>
                <span class="metric-sub">Topsoil / Pavement Proxy</span>
              </div>
              <div class="metric-box">
                <span class="metric-label">Soil Moisture / ET₀</span>
                <span class="metric-val">${curSoilM != null ? `${curSoilM.toFixed(3)} m³/m³` : 'N/A'}</span>
                <span class="metric-sub">FAO ET₀: ${curEt0 != null ? `${curEt0} mm/h` : 'N/A'}</span>
              </div>
            </div>
            <div class="bulletin-pre" style="margin-top:10px;">Road &amp; Surface Assessment: ${UI().esc(roadStatus)}\nDetailed Period 1 Bulletin: ${UI().esc((nws.periods[0] && nws.periods[0].detailedForecast) || 'Unavailable')}</div>
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar([nws.provenance, nwp && nwp.provenance])}
    `;

    const hrSlice = nws.hourly.slice(0, 36);
    const chartCanvas = container.querySelector('#forecast-hourly-chart');
    if (chartCanvas && hrSlice.length) {
      UI().drawMultiLineChart(chartCanvas, {
        labels: hrSlice.map((h) => new Date(h.startTime).toLocaleTimeString([], { hour: '2-digit' })),
        unit: '°',
        decimals: 0,
        thresholds: [{ value: 32, label: '32°F Freeze', color: '#38bdf8' }],
        series: [
          {
            label: 'Temp (°F)',
            color: '#f97316',
            values: hrSlice.map((h) => Number(h.temperature))
          },
          {
            label: 'Precip Prob (%)',
            color: 'rgba(56, 189, 248, 0.35)',
            type: 'bar',
            values: hrSlice.map((h) =>
              h.probabilityOfPrecipitation && h.probabilityOfPrecipitation.value != null
                ? Number(h.probabilityOfPrecipitation.value)
                : 0
            )
          }
        ]
      });
    }
  }

  // ---------------- MODULE AC: Multi-Location Monitoring ----------------
  async function renderMultiLocModule(container, ctx) {
    const locations = Storage().getLocations();
    const favs = new Set(Storage().getVault().favorites || []);
    const activeId = ctx.location.id;

    container.innerHTML = `<div class="loading-state">Polling live surface telemetry across ${locations.length} monitored locations (Downriver Michigan &amp; saved sites)…</div>`;

    const snapshots = await Promise.all(
      locations.map(async (l) => {
        try {
          const b = await Sources().fetchNwsLocationBundle(l, false);
          return { loc: l, bundle: b };
        } catch (e) {
          return { loc: l, error: e.message };
        }
      })
    );

    const provs = snapshots.map((s) => s.bundle && s.bundle.provenance).filter(Boolean).slice(0, 1);

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module AC · Multi-Location Monitoring</h1>
          <p class="module-subtitle">Simultaneous telemetry for Flat Rock, Downriver Michigan &amp; user-configured stations</p>
        </div>
        <div class="control-row">
          <button class="btn" id="btn-gps-add" type="button">Opt-In GPS Location</button>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>Add Custom Monitoring Location</span></div>
          <form id="add-location-form" class="control-row">
            <input type="text" id="new-loc-name" placeholder="City / Site Name (e.g. Trenton, MI)" required />
            <input type="number" id="new-loc-lat" placeholder="Latitude (42.139)" step="0.0001" min="-90" max="90" required />
            <input type="number" id="new-loc-lon" placeholder="Longitude (-83.178)" step="0.0001" min="-180" max="180" required />
            <input type="text" id="new-loc-radar" placeholder="Radar (KDTX)" maxlength="4" value="KDTX" style="width:95px;" />
            <button type="submit" class="btn btn-primary">Save Location</button>
          </form>
          <p class="metric-sub" style="margin:6px 0 0;">Privacy Policy: Coordinates are stored strictly in your local vault and only sent directly to public NOAA/Open-Meteo weather endpoints when queried.</p>
        </section>

        <div class="grid-3">
          ${snapshots
            .map(({ loc, bundle, error }) => {
              const obs = (bundle && bundle.currentObs) || {};
              const isAct = loc.id === activeId;
              const isFav = favs.has(loc.id);
              return `<article class="panel" style="${isAct ? 'border-color: var(--accent);' : ''}">
                <div class="panel-title">
                  <span>${UI().esc(loc.name)} ${loc.isPrimaryDownriver ? '<span class="badge badge-official">DOWNRIVER</span>' : ''}</span>
                  <button class="icon-btn btn-fav-toggle" data-id="${UI().esc(loc.id)}" title="Toggle Favorite" type="button">${isFav ? '★' : '☆'}</button>
                </div>
                <div class="metric-sub">${UI().esc(loc.region || '')} · ${loc.lat.toFixed(3)}, ${loc.lon.toFixed(3)} · ${UI().esc(loc.radar || 'KDTX')}</div>
                ${
                  error
                    ? `<div class="error-state" style="margin-top:8px;padding:10px;">${UI().esc(error)}</div>`
                    : `<div class="grid-metrics" style="margin-top:10px;grid-template-columns:1fr 1fr;">
                        <div class="metric-box">
                          <span class="metric-label">Temp (${UI().esc(obs.station || '')})</span>
                          <span class="metric-val">${UI().fmtTempFromF(obs.tempF)}</span>
                          <span class="metric-sub">${UI().esc(obs.description || '')}</span>
                        </div>
                        <div class="metric-box">
                          <span class="metric-label">Wind / Dew</span>
                          <span class="metric-val">${UI().fmtWindFromMph(obs.windMph)}</span>
                          <span class="metric-sub">Td ${UI().fmtTempFromF(obs.dewpointF)}</span>
                        </div>
                      </div>`
                }
                <div class="control-row" style="margin-top:10px;">
                  <button class="btn ${isAct ? 'btn-primary' : ''} btn-activate-loc" data-id="${UI().esc(loc.id)}" type="button">
                    ${isAct ? 'Active Workstation Target' : 'Activate'}
                  </button>
                  ${loc.isUserAdded ? `<button class="btn btn-danger btn-remove-loc" data-id="${UI().esc(loc.id)}" type="button">Delete</button>` : ''}
                </div>
              </article>`;
            })
            .join('')}
        </div>
      </div>

      ${UI().renderProvenanceBar(provs)}
    `;

    container.querySelector('#add-location-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = container.querySelector('#new-loc-name').value.trim();
      const lat = parseFloat(container.querySelector('#new-loc-lat').value);
      const lon = parseFloat(container.querySelector('#new-loc-lon').value);
      const radar = (container.querySelector('#new-loc-radar').value.trim() || 'KDTX').toUpperCase();
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
      const added = Storage().addLocation({ name, lat, lon, radar });
      ctx.onSelectLocation(added.id);
    });

    container.querySelectorAll('.btn-activate-loc').forEach((btn) => {
      btn.addEventListener('click', () => ctx.onSelectLocation(btn.dataset.id));
    });

    container.querySelectorAll('.btn-fav-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        Storage().toggleFavorite(btn.dataset.id);
        renderMultiLocModule(container, ctx);
      });
    });

    container.querySelectorAll('.btn-remove-loc').forEach((btn) => {
      btn.addEventListener('click', () => {
        Storage().removeLocation(btn.dataset.id);
        renderMultiLocModule(container, ctx);
      });
    });

    container.querySelector('#btn-gps-add').addEventListener('click', () => {
      ctx.requestOptInGps((coords) => {
        const added = Storage().addLocation({
          name: `GPS Position (${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)})`,
          lat: coords.lat,
          lon: coords.lon,
          radar: 'KDTX'
        });
        ctx.onSelectLocation(added.id);
      });
    });
  }

  // ---------------- MODULE AE: Custom Dashboard Builder ----------------
  async function renderDashboardModule(container, ctx) {
    const loc = ctx.location;
    const cards = JSON.parse(JSON.stringify(Storage().getVault().dashboardCards || []));
    container.innerHTML = `<div class="loading-state">Assembling multi-domain live workstation dashboard for ${UI().esc(loc.name)}…</div>`;

    const [nws, alerts, aq, marine, space, raob] = await Promise.all([
      Sources().fetchNwsLocationBundle(loc, false).catch(() => null),
      Sources().fetchSevereAlertsBundle(loc, 'MI', false).catch(() => null),
      Sources().fetchAirQualityBundle(loc.lat, loc.lon, Storage().getPreferences().airNowApiKey, false).catch(() => null),
      Sources().fetchMarineBundle(loc.lat, loc.lon, loc.coopsStation, false).catch(() => null),
      Sources().fetchSpaceWeatherBundle(false).catch(() => null),
      Sources().fetchModelSounding(loc.lat, loc.lon, 0, false).catch(() => null)
    ]);

    const sndAnalysis = raob ? global.AtmosphereThermo.analyzeSounding(raob.levels) : null;
    const eph = global.AtmosphereAstronomy.computeEphemeris(new Date(), loc.lat, loc.lon, 30);

    const renderCardBody = (c) => {
      const obs = (nws && nws.currentObs) || {};
      switch (c.type) {
        case 'current_conditions':
          return `<div class="grid-metrics">
            <div class="metric-box"><span class="metric-label">Temp</span><span class="metric-val">${UI().fmtTempFromF(obs.tempF)}</span><span class="metric-sub">${UI().esc(obs.station || '')}</span></div>
            <div class="metric-box"><span class="metric-label">Dewpoint</span><span class="metric-val">${UI().fmtTempFromF(obs.dewpointF)}</span><span class="metric-sub">RH ${obs.rhPct != null ? obs.rhPct + '%' : 'N/A'}</span></div>
            <div class="metric-box"><span class="metric-label">Wind</span><span class="metric-val">${UI().fmtWindFromMph(obs.windMph)}</span><span class="metric-sub">${obs.windDirDeg || 0}°</span></div>
            <div class="metric-box"><span class="metric-label">Pressure</span><span class="metric-val">${obs.pressureInHg != null ? obs.pressureInHg + '"' : 'N/A'}</span><span class="metric-sub">${obs.pressureHpa || '--'} hPa</span></div>
          </div>`;
        case 'downriver_watch': {
          const drCount = alerts ? alerts.downriverAlerts.length : 0;
          return `<div>
            <div class="metric-val" style="color:${drCount > 0 ? 'var(--sev-tornado)' : 'var(--sev-safe)'};">
              ${drCount > 0 ? `${drCount} Active Official NWS Alert(s)` : '0 Active Warnings · All Clear'}
            </div>
            <p class="metric-sub">Flat Rock / Downriver Michigan · KDTX WSR-88D · WFO Detroit/Pontiac</p>
            <button class="btn btn-jump-mod" data-ws="severe" data-mod="alerts" type="button">Open Severe Desk</button>
          </div>`;
        }
        case 'mini_radar':
          return `<div>
            <div class="metric-val">${UI().esc(loc.radar || 'KDTX')} · Super-Res Level-3</div>
            <p class="metric-sub">0.5° Reflectivity, Velocity, CC, ZDR, KDP, HCA, Echo Tops &amp; VIL ready.</p>
            <button class="btn btn-primary btn-jump-mod" data-ws="radar" data-mod="nexrad" type="button">Launch NEXRAD Lab</button>
          </div>`;
        case 'hourly_trend': {
          const next4 = ((nws && nws.hourly) || []).slice(0, 4);
          return `<div class="grid-metrics">
            ${next4
              .map(
                (h) => `<div class="metric-box">
                  <span class="metric-label">${new Date(h.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  <span class="metric-val">${UI().fmtTempFromF(h.temperature)}</span>
                  <span class="metric-sub">${UI().esc(h.shortForecast || '')}</span>
                </div>`
              )
              .join('')}
          </div>`;
        }
        case 'instability_summary': {
          const ix = (sndAnalysis && sndAnalysis.indices) || {};
          return `<div class="grid-metrics">
            <div class="metric-box"><span class="metric-label">SBCAPE</span><span class="metric-val">${ix.sbcape != null ? ix.sbcape : '--'}</span><span class="metric-sub">J/kg</span></div>
            <div class="metric-box"><span class="metric-label">0–6km Shear</span><span class="metric-val">${ix.bulkShear0_6Kt != null ? ix.bulkShear0_6Kt : '--'} kt</span><span class="metric-sub">SRH3: ${ix.srh0_3 != null ? ix.srh0_3 : '--'}</span></div>
          </div>`;
        }
        case 'hydro_coops':
          return `<div class="grid-metrics">
            <div class="metric-box"><span class="metric-label">Lake Erie (${UI().esc((marine && marine.stationMeta && marine.stationMeta.id) || '9044020')})</span><span class="metric-val">${marine && marine.latestWaterLevelFt != null ? marine.latestWaterLevelFt.toFixed(2) + ' ft' : 'N/A'}</span><span class="metric-sub">${UI().esc((marine && marine.datum) || 'IGLD')}</span></div>
          </div>`;
        case 'air_quality':
          return `<div class="grid-metrics">
            <div class="metric-box"><span class="metric-label">US EPA AQI</span><span class="metric-val">${aq && aq.current.us_aqi != null ? aq.current.us_aqi : 'N/A'}</span><span class="metric-sub">PM2.5: ${aq && aq.current.pm2_5 != null ? aq.current.pm2_5 + ' µg/m³' : 'N/A'}</span></div>
            <div class="metric-box"><span class="metric-label">UV Index</span><span class="metric-val">${aq && aq.current.uv_index != null ? aq.current.uv_index : '0'}</span><span class="metric-sub">Clear-sky/Cloud</span></div>
          </div>`;
        case 'space_astro':
          return `<div class="grid-metrics">
            <div class="metric-box"><span class="metric-label">Planetary Kp</span><span class="metric-val">${space && space.latestKp != null ? space.latestKp : '--'}</span><span class="metric-sub">SW ${space && space.solarWindSpeedKms ? space.solarWindSpeedKms + ' km/s' : '--'}</span></div>
            <div class="metric-box"><span class="metric-label">Lunar Phase</span><span class="metric-val">${eph.moonIllum.illuminationPct}%</span><span class="metric-sub">${UI().esc(eph.moonIllum.phaseName)}</span></div>
          </div>`;
        default:
          return `<p class="metric-sub">Telemetry card ready.</p>`;
      }
    };

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module AE · Custom Dashboard Builder</h1>
          <p class="module-subtitle">Configure, reorder, resize, and persist live meteorological telemetry cards</p>
        </div>
        <button class="btn" id="btn-toggle-dash-edit" type="button">${ctx.dashEditMode ? 'Done Customizing' : 'Customize Layout'}</button>
      </div>

      ${
        ctx.dashEditMode
          ? `<section class="panel" style="margin-bottom:12px;">
              <div class="panel-title"><span>Card Layout &amp; Visibility Editor</span></div>
              <div class="data-table-wrap">
                <table class="data-table">
                  <thead><tr><th>Visible</th><th>Card Title</th><th>Width</th><th>Order</th></tr></thead>
                  <tbody>
                    ${cards
                      .map(
                        (c, i) => `<tr>
                          <td><input type="checkbox" class="dash-vis-chk" data-idx="${i}" ${c.visible ? 'checked' : ''} /></td>
                          <td><strong>${UI().esc(c.title)}</strong></td>
                          <td>
                            <select class="dash-size-sel" data-idx="${i}">
                              <option value="normal" ${c.size === 'normal' ? 'selected' : ''}>Standard</option>
                              <option value="wide" ${c.size === 'wide' ? 'selected' : ''}>Wide (2-Col)</option>
                            </select>
                          </td>
                          <td class="control-row">
                            <button class="icon-btn dash-up" data-idx="${i}" type="button" ${i === 0 ? 'disabled' : ''}>↑</button>
                            <button class="icon-btn dash-down" data-idx="${i}" type="button" ${i === cards.length - 1 ? 'disabled' : ''}>↓</button>
                          </td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </section>`
          : ''
      }

      <div class="grid-2">
        ${cards
          .filter((c) => c.visible)
          .map(
            (c) => `<section class="panel" style="${c.size === 'wide' ? 'grid-column: 1 / -1;' : ''}">
              <div class="panel-title"><span>${UI().esc(c.title)}</span><span class="mono">${UI().esc(loc.name)}</span></div>
              ${renderCardBody(c)}
            </section>`
          )
          .join('')}
      </div>

      ${UI().renderProvenanceBar([nws && nws.provenance, aq && aq.provenance, marine && marine.provenance, space && space.provenance])}
    `;

    container.querySelector('#btn-toggle-dash-edit').addEventListener('click', () => {
      ctx.dashEditMode = !ctx.dashEditMode;
      renderDashboardModule(container, ctx);
    });

    container.querySelectorAll('.btn-jump-mod').forEach((b) => {
      b.addEventListener('click', () => ctx.navigate(b.dataset.ws, b.dataset.mod));
    });

    container.querySelectorAll('.dash-vis-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const i = Number(chk.dataset.idx);
        cards[i].visible = chk.checked;
        Storage().saveDashboardCards(cards);
        renderDashboardModule(container, ctx);
      });
    });

    container.querySelectorAll('.dash-size-sel').forEach((sel) => {
      sel.addEventListener('change', () => {
        const i = Number(sel.dataset.idx);
        cards[i].size = sel.value;
        Storage().saveDashboardCards(cards);
        renderDashboardModule(container, ctx);
      });
    });

    container.querySelectorAll('.dash-up').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.idx);
        if (i > 0) {
          const tmp = cards[i - 1];
          cards[i - 1] = cards[i];
          cards[i] = tmp;
          Storage().saveDashboardCards(cards);
          renderDashboardModule(container, ctx);
        }
      });
    });

    container.querySelectorAll('.dash-down').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.idx);
        if (i < cards.length - 1) {
          const tmp = cards[i + 1];
          cards[i + 1] = cards[i];
          cards[i] = tmp;
          Storage().saveDashboardCards(cards);
          renderDashboardModule(container, ctx);
        }
      });
    });
  }

  // ---------------- MODULE AF: iOS Widgets Studio ----------------
  async function renderWidgetsModule(container, ctx) {
    const loc = ctx.location;
    const wCfg = Storage().getVault().widgetConfigs || {};
    container.innerHTML = `<div class="loading-state">Rendering live iOS Home Screen &amp; Lock Screen widget payloads for ${UI().esc(loc.name)}…</div>`;

    const [nws, alerts, aq] = await Promise.all([
      Sources().fetchNwsLocationBundle(loc, false).catch(() => null),
      Sources().fetchSevereAlertsBundle(loc, 'MI', false).catch(() => null),
      Sources().fetchAirQualityBundle(loc.lat, loc.lon, '', false).catch(() => null)
    ]);

    const obs = (nws && nws.currentObs) || {};
    const activeWarnings = alerts ? alerts.localAlerts.length : 0;
    const aqi = aq && aq.current.us_aqi != null ? aq.current.us_aqi : '--';

    // Sync real live snapshot payload to native iOS App Group storage when inside Atmosphere.app
    Storage().updateWidgetConfigs(
      Object.assign({}, wCfg, {
        liveSnapshot: {
          locationName: loc.name,
          radar: loc.radar,
          temp: UI().fmtTempFromF(obs.tempF),
          condition: obs.description || 'Observed',
          wind: UI().fmtWindFromMph(obs.windMph),
          alertsCount: activeWarnings,
          aqi,
          updatedAt: new Date().toISOString()
        }
      })
    );

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module AF · iOS Widgets Studio</h1>
          <p class="module-subtitle">Live Home Screen (systemSmall / Medium / Large) &amp; Lock Screen Widget configurations synced to iOS App Group vault</p>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>Configure Widget Targets</span></div>
          <div class="control-row">
            <label>Primary Widget Metric:
              <select id="wid-small-metric">
                <option value="temp_wind" ${wCfg.small && wCfg.small.metric === 'temp_wind' ? 'selected' : ''}>Temperature &amp; Wind</option>
                <option value="aqi_uv" ${wCfg.small && wCfg.small.metric === 'aqi_uv' ? 'selected' : ''}>EPA Air Quality &amp; UV</option>
                <option value="pressure" ${wCfg.small && wCfg.small.metric === 'pressure' ? 'selected' : ''}>Barometric Pressure</option>
              </select>
            </label>
            <label>Radar Station:
              <input type="text" id="wid-radar-site" value="${UI().esc((wCfg.medium && wCfg.medium.radarSite) || loc.radar || 'KDTX')}" maxlength="4" style="width:86px;" />
            </label>
            <button class="btn btn-primary" id="btn-save-widgets" type="button">Sync to iOS Widget Vault</button>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><span>Live Rendered iOS Widget Previews (Real Data)</span></div>
          <div class="ios-widget-grid">
            <div class="ios-widget-small">
              <div>
                <div style="font-size:0.68rem;color:#38bdf8;font-weight:700;text-transform:uppercase;">${UI().esc(loc.name)}</div>
                <div style="font-size:1.75rem;font-weight:800;font-family:var(--font-mono);margin-top:2px;">
                  ${
                    wCfg.small && wCfg.small.metric === 'aqi_uv'
                      ? `AQI ${aqi}`
                      : wCfg.small && wCfg.small.metric === 'pressure'
                      ? `${obs.pressureInHg || '--'}"`
                      : UI().fmtTempFromF(obs.tempF)
                  }
                </div>
              </div>
              <div>
                <div style="font-size:0.74rem;font-weight:600;">${UI().esc(obs.description || 'Live ASOS')}</div>
                <div style="font-size:0.66rem;color:#94a3b8;font-family:var(--font-mono);">Wind ${UI().fmtWindFromMph(obs.windMph)}</div>
              </div>
            </div>

            <div class="ios-widget-medium">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <div>
                  <div style="font-size:0.7rem;color:#38bdf8;font-weight:700;">DOWNRIVER &amp; ${UI().esc((wCfg.medium && wCfg.medium.radarSite) || 'KDTX')} MONITOR</div>
                  <div style="font-size:1.45rem;font-weight:800;font-family:var(--font-mono);">${UI().fmtTempFromF(obs.tempF)} · ${UI().esc(loc.name)}</div>
                </div>
                <span class="badge ${activeWarnings > 0 ? 'badge-alert' : 'badge-official'}">${activeWarnings > 0 ? `${activeWarnings} WARNING` : 'NWS CLEAR'}</span>
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px;font-family:var(--font-mono);font-size:0.72rem;">
                <div><div style="color:#94a3b8;font-size:0.62rem;">DEWPOINT</div>${UI().fmtTempFromF(obs.dewpointF)}</div>
                <div><div style="color:#94a3b8;font-size:0.62rem;">WIND</div>${UI().fmtWindFromMph(obs.windMph)}</div>
                <div><div style="color:#94a3b8;font-size:0.62rem;">US AQI</div>${aqi}</div>
              </div>
            </div>

            <div class="ios-widget-large">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:0.72rem;font-weight:700;color:#38bdf8;">ATMOSPHERE WORKSTATION · ${UI().esc(loc.wfo)}</span>
                  <span style="font-size:0.65rem;color:#94a3b8;font-family:var(--font-mono);">${UI().esc(obs.station || loc.asos)}</span>
                </div>
                <div style="font-size:2rem;font-weight:800;font-family:var(--font-mono);margin:4px 0;">${UI().fmtTempFromF(obs.tempF)}</div>
                <div style="font-size:0.8rem;color:#cbd5e1;">${UI().esc(obs.description || '')} · Baro ${obs.pressureHpa || '--'} hPa</div>
              </div>
              <div style="border-top:1px solid rgba(148,163,184,0.18);padding-top:10px;">
                <div style="font-size:0.68rem;color:#94a3b8;text-transform:uppercase;margin-bottom:6px;">Upcoming Official NWS Periods</div>
                ${((nws && nws.periods) || [])
                  .slice(0, 4)
                  .map(
                    (p) => `<div style="display:flex;justify-content:space-between;font-size:0.75rem;padding:3px 0;">
                      <span>${UI().esc(p.name)}</span>
                      <span class="mono">${UI().fmtTempFromF(p.temperature)} · ${UI().esc((p.shortForecast || '').slice(0, 22))}</span>
                    </div>`
                  )
                  .join('')}
              </div>
              <div style="font-size:0.64rem;color:#64748b;font-family:var(--font-mono);">Synced ${new Date().toISOString().slice(11, 19)}Z · Native WidgetKit JSON Ready</div>
            </div>
          </div>
        </section>
      </div>

      ${UI().renderProvenanceBar([nws && nws.provenance, alerts && alerts.provenance, aq && aq.provenance], {
        note: 'Note: Sideloaded ad-hoc IPAs store live WidgetKit timeline JSON in the native App Container; Home Screen WidgetKit extensions require an Apple Developer App Group provisioning profile when compiled via Xcode (AtmosphereWidget.swift source is included in src/ios/).'
      })}
    `;

    container.querySelector('#btn-save-widgets').addEventListener('click', () => {
      const metric = container.querySelector('#wid-small-metric').value;
      const radarSite = (container.querySelector('#wid-radar-site').value.trim() || 'KDTX').toUpperCase();
      Storage().updateWidgetConfigs({
        small: { style: 'conditions', locationId: loc.id, metric },
        medium: { style: 'downriver_severe', locationId: loc.id, radarSite }
      });
      renderWidgetsModule(container, ctx);
    });
  }

  // ---------------- MODULE Y: Personal Weather Station Integration ----------------
  async function renderPwsModule(container, ctx) {
    const loc = ctx.location;
    const prefs = Storage().getPreferences();
    const pws = prefs.pwsConfig || {};
    const stationList = Array.from(new Set([loc.asos || 'KDTW'].concat(loc.secondaryAsos || ['KONZ', 'KTTF', 'KYIP', 'KARB'])));

    container.innerHTML = `<div class="loading-state">Querying local surface mesonet (${stationList.join(', ')}) and PWS configuration…</div>`;

    const avn = await Sources().fetchAviationStations(stationList, ctx.forceRefresh);
    let customPwsData = null;
    let customPwsErr = null;

    if (pws.provider === 'json' && pws.customUrl) {
      try {
        const r = await global.AtmosphereHTTP.fetchWithProvenance(pws.customUrl, {
          sourceId: 'PWS_CONNECTOR',
          ttlSec: 120
        });
        customPwsData = r.data;
      } catch (e) {
        customPwsErr = e.message;
      }
    } else if (pws.provider === 'tempest' && pws.stationId && pws.apiKey) {
      try {
        const u = `https://swd.weatherflow.com/swd/rest/observations/station/${encodeURIComponent(pws.stationId)}?token=${encodeURIComponent(pws.apiKey)}`;
        const r = await global.AtmosphereHTTP.fetchWithProvenance(u, { sourceId: 'PWS_CONNECTOR', ttlSec: 60 });
        customPwsData = r.data;
      } catch (e) {
        customPwsErr = e.message;
      }
    } else if (pws.provider === 'wu' && pws.stationId && pws.apiKey) {
      try {
        const u = `https://api.weather.com/v2/pws/observations/current?stationId=${encodeURIComponent(pws.stationId)}&format=json&units=e&apiKey=${encodeURIComponent(pws.apiKey)}`;
        const r = await global.AtmosphereHTTP.fetchWithProvenance(u, { sourceId: 'PWS_CONNECTOR', ttlSec: 60 });
        customPwsData = r.data;
      } catch (e) {
        customPwsErr = e.message;
      }
    } else if (pws.provider === 'ambient' && pws.apiKey && pws.appKey) {
      try {
        const u = `https://rt.ambientweather.net/v1/devices?apiKey=${encodeURIComponent(pws.apiKey)}&applicationKey=${encodeURIComponent(pws.appKey)}`;
        const r = await global.AtmosphereHTTP.fetchWithProvenance(u, { sourceId: 'PWS_CONNECTOR', ttlSec: 60 });
        customPwsData = r.data;
      } catch (e) {
        customPwsErr = e.message;
      }
    }

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module Y · Personal Weather Station &amp; Mesonet Integration</h1>
          <p class="module-subtitle">Live nearby ASOS/AWOS/CWOP stations plus direct Ambient Weather, Tempest WeatherFlow, WU &amp; JSON PWS connectors</p>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>Regional Surface Mesonet Around ${UI().esc(loc.name)}</span>${UI().authorityBadge(true, 'ASOS / AWOS')}</div>
          <div class="data-table-wrap">
            <table class="data-table">
              <thead><tr><th>Station</th><th>Time (UTC)</th><th>Temp</th><th>Dewpoint</th><th>Wind</th><th>Altimeter</th><th>Flight Cat</th></tr></thead>
              <tbody>
                ${avn.stations
                  .map((s) =>
                    s.error
                      ? `<tr><td class="mono">${UI().esc(s.icao)}</td><td colspan="6">${UI().esc(s.error)}</td></tr>`
                      : `<tr>
                          <td class="mono"><strong>${UI().esc(s.icao)}</strong></td>
                          <td class="mono">${UI().esc(s.obsTime ? s.obsTime.slice(11, 16) + 'Z' : '--')}</td>
                          <td class="mono">${UI().fmtTempFromC(s.tempC)}</td>
                          <td class="mono">${UI().fmtTempFromC(s.dewpointC)}</td>
                          <td class="mono">${s.windDirDeg != null ? s.windDirDeg + '°' : 'VRB'} @ ${s.windKt || 0} kt${s.windGustKt ? ' G' + s.windGustKt : ''}</td>
                          <td class="mono">${s.altimeterInHg || '--'} inHg</td>
                          <td><span class="badge badge-official">${UI().esc(s.flightCategory)}</span></td>
                        </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><span>Connect Personal Weather Station (Owner Hardware API)</span></div>
          <form id="pws-config-form" class="stack-md">
            <div class="control-row">
              <label>Provider:
                <select id="pws-provider">
                  <option value="cwop" ${pws.provider === 'cwop' ? 'selected' : ''}>Public NWS / MADIS / CWOP Station ID</option>
                  <option value="tempest" ${pws.provider === 'tempest' ? 'selected' : ''}>Tempest WeatherFlow REST Token</option>
                  <option value="ambient" ${pws.provider === 'ambient' ? 'selected' : ''}>Ambient Weather Network API</option>
                  <option value="wu" ${pws.provider === 'wu' ? 'selected' : ''}>Weather Underground PWS API</option>
                  <option value="json" ${pws.provider === 'json' ? 'selected' : ''}>Local / Custom JSON Endpoint (Ecowitt / WeeWX)</option>
                </select>
              </label>
              <input type="text" id="pws-station" placeholder="Station ID (e.g. KONZ or Tempest ID)" value="${UI().esc(pws.stationId || '')}" />
              <input type="text" id="pws-apikey" placeholder="API Key / Personal Token (stored locally only)" value="${UI().esc(pws.apiKey || '')}" />
              <input type="text" id="pws-custom-url" placeholder="Custom JSON URL (if Custom JSON selected)" value="${UI().esc(pws.customUrl || '')}" />
              <button class="btn btn-primary" type="submit">Save &amp; Poll PWS</button>
            </div>
          </form>
          ${
            customPwsErr
              ? `<div class="error-state" style="margin-top:10px;">PWS Connection Error: ${UI().esc(customPwsErr)}</div>`
              : customPwsData
              ? `<div class="bulletin-pre" style="margin-top:10px;">${UI().esc(JSON.stringify(customPwsData, null, 2).slice(0, 2000))}</div>`
              : `<p class="metric-sub" style="margin-top:8px;">Keys never leave your device except to query your chosen PWS provider endpoint directly.</p>`
          }
        </section>
      </div>

      ${UI().renderProvenanceBar(avn.provenance)}
    `;

    container.querySelector('#pws-config-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const next = {
        provider: container.querySelector('#pws-provider').value,
        stationId: container.querySelector('#pws-station').value.trim(),
        apiKey: container.querySelector('#pws-apikey').value.trim(),
        appKey: pws.appKey || '',
        customUrl: container.querySelector('#pws-custom-url').value.trim()
      };
      Storage().updatePreferences({ pwsConfig: next });
      if (next.provider === 'cwop' && next.stationId) {
        loc.asos = next.stationId.toUpperCase();
      }
      renderPwsModule(container, Object.assign({}, ctx, { forceRefresh: true }));
    });
  }

  global.AtmosphereModulesObserve = {
    forecast: renderForecastModule,
    multiloc: renderMultiLocModule,
    dashboard: renderDashboardModule,
    widgets: renderWidgetsModule,
    pws: renderPwsModule
  };
})(typeof window !== 'undefined' ? window : globalThis);
