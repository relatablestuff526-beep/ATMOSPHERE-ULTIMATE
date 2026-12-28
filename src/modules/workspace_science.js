/* ============================================================================
 * ATMOSPHERE ULTIMATE — Workspace 4: SCIENCE
 * Modules: E (Instability & Sounding Skew-T/Hodograph Lab), F (NWP Model Lab),
 *          K (Winter Weather Lab), T (Weather Intelligence & AFD),
 *          AA (Forecast Verification Lab)
 * ============================================================================ */

(function (global) {
  'use strict';

  const UI = () => global.AtmosphereUI;
  const Storage = () => global.AtmosphereStorage;
  const Sources = () => global.AtmosphereSources;
  const Thermo = () => global.AtmosphereThermo;

  const PARAM_EXPLANATIONS = {
    sbcape: 'Surface-Based CAPE (J/kg): Vertically integrated positive virtual-temperature buoyancy of an air parcel lifted from the surface from LFC to EL. >1000 moderate, >2500 strong, >4000 extreme instability.',
    mlcape: '100-hPa Mixed-Layer CAPE (J/kg): Buoyancy of a parcel using mean potential temperature and mixing ratio in the lowest 100 hPa — more representative of well-mixed daytime boundary-layer updrafts.',
    mucape: 'Most-Unstable CAPE (J/kg): Buoyancy of the highest-theta-e parcel in the lowest 300 hPa; essential for diagnosing elevated nocturnal thunderstorms above a cold surface inversion.',
    sbcin: 'Convective Inhibition (CIN, J/kg): Negative buoyancy energy ("the cap") a parcel must overcome to reach its LFC. Values between -25 and -75 J/kg allow discrete supercell initiation; < -200 J/kg strongly suppresses convection.',
    li: 'Lifted Index (°C): T_env(500 hPa) minus T_parcel(500 hPa). Negative values denote instability: -3 to -6 moderate, < -6 strong severe potential.',
    si: 'Showalter Index (°C): Parcel lifted from 850 hPa to 500 hPa; measures mid-level elevated instability independent of shallow surface cooling.',
    kIndex: 'K-Index: (T850 - T500) + Td850 - (T700 - Td700). Combines mid-level lapse rate and low/mid tropospheric moisture; >30 favors numerous thunderstorms & heavy rain.',
    tt: 'Total Totals Index: (T850 + Td850) - 2*T500. Values >= 50 support severe thunderstorms, >= 55 support supercells/hail.',
    bwd1: '0–1 km Bulk Wind Shear (kt): Vector wind difference between surface and 1 km AGL. >= 20–30 kt strongly enhances low-level mesocyclogenesis and tornado risk.',
    bwd6: '0–6 km Bulk Wind Shear (kt): Deep-layer vector wind difference. <20 kt single-cell, 25–35 kt multicell, >= 35–40 kt organized supercells.',
    ebwd: 'Effective Bulk Shear (kt): Wind difference from effective inflow base to 50% of equilibrium-level height (Thompson et al. 2007); adapts dynamically to tall vs low-topped storms.',
    srh1: '0–1 km Storm-Relative Helicity (m²/s²): Streamwise vorticity ingested in the lowest 1 km relative to Bunkers Right-Moving supercell motion. >150 m²/s² significantly elevates tornado potential.',
    srh3: '0–3 km Storm-Relative Helicity (m²/s²): Cyclonic updraft rotation potential; >150–250 m²/s² supports rotating supercells.',
    lcl: 'Lifting Condensation Level (hPa / m AGL): Altitude where a lifted surface parcel reaches saturation (cloud base). Low LCLs (<1000 m AGL) limit sub-cloud evaporative cooling and favor tornadogenesis.',
    lfc: 'Level of Free Convection (hPa / m AGL): Altitude above which a saturated parcel becomes warmer (more buoyant) than its environment.',
    el: 'Equilibrium Level (hPa / m AGL): Storm anvil summit altitude where parcel buoyancy returns to zero.',
    pwat: 'Precipitable Water (in / mm): Total mass-weighted column water vapor depth; >1.50"–2.00" indicates flash-flood-capable moisture.',
    lapse: 'Environmental Lapse Rates (°C/km): 0–3 km and 700–500 hPa temperature decrease per km. >= 7.5–8.0 °C/km indicates steep elevated mixed layers (EML) and large hail threat.',
    frz: 'Freezing Level (0°C) & Wet-Bulb Zero (WBZ): Altitudes where ambient T and Wet-Bulb Tw cross 0°C. WBZ between 7,000 and 10,500 ft AGL optimizes large surface hail survival.',
    stp: 'Significant Tornado Parameter (STP, Thompson et al. 2003): Composite of MLCAPE, MLLCL, 0–1 km SRH, and 0–6 km Bulk Shear. STP >= 1.0 highlights environments associated with EF2+ tornadoes.',
    scp: 'Supercell Composite Parameter (SCP): Composite of MUCAPE, 0–3 km SRH, and Effective Bulk Shear. SCP >= 1.0 favors right-moving supercells.',
    dcape: 'Downdraft CAPE (J/kg): Negative buoyancy energy released by evaporatively cooled mid-level (700–400 hPa) air descending to the surface. >800–1000 J/kg signals damaging downburst/microburst wind potential.'
  };

  // ---------------- MODULE E: Atmospheric Instability & Sounding Lab ----------------
  async function renderSoundingModule(container, ctx) {
    const loc = ctx.location;
    const st = ctx.soundingState || (ctx.soundingState = {
      mode: 'raob', // 'raob' | 'model'
      raobStation: loc.raobStation || 'KDTX',
      fhr: 0,
      compareOverlay: true
    });

    container.innerHTML = `<div class="loading-state">Retrieving &amp; integrating vertical atmospheric sounding (${st.mode === 'raob' ? `Observed Radiosonde ${st.raobStation}` : `Model Profile +${st.fhr}h`}) via RK4 parcel solver…</div>`;

    let primaryRaw = null;
    let compareRaw = null;
    try {
      if (st.mode === 'raob') {
        primaryRaw = await Sources().fetchObservedRaobSounding(st.raobStation, ctx.forceRefresh);
        if (st.compareOverlay) {
          compareRaw = await Sources().fetchModelSounding(loc.lat, loc.lon, st.fhr, false).catch(() => null);
        }
      } else {
        primaryRaw = await Sources().fetchModelSounding(loc.lat, loc.lon, st.fhr, ctx.forceRefresh);
        if (st.compareOverlay) {
          compareRaw = await Sources().fetchObservedRaobSounding(st.raobStation, false).catch(() => null);
        }
      }
    } catch (err) {
      // Fallback to model sounding if requested RAOB site is inactive
      primaryRaw = await Sources().fetchModelSounding(loc.lat, loc.lon, st.fhr, ctx.forceRefresh);
    }

    const analysis = Thermo().analyzeSounding(primaryRaw.levels, {
      station: primaryRaw.station,
      validTime: primaryRaw.validTime,
      sourceType: primaryRaw.sourceType
    });
    const compAnalysis = compareRaw ? Thermo().analyzeSounding(compareRaw.levels, { station: compareRaw.station }) : null;
    const ix = analysis.indices;

    const raobSites = ['KDTX', 'KGRB', 'KILN', 'KBUF', 'KILX', 'KDVN', 'KMPX', 'KOAX', 'KTOP', 'KOUN', 'KFWD', 'KBMX', 'KMFL', 'KIAD', 'KOKX', 'KDNR', 'KOAK', 'KUIL'];

    const paramCards = [
      ['sbcape', 'SBCAPE', `${ix.sbcape} J/kg`, `CIN ${ix.sbcin} J/kg`],
      ['mlcape', 'MLCAPE (100 hPa)', `${ix.mlcape} J/kg`, `MLCIN ${ix.mlcin} J/kg`],
      ['mucape', 'MUCAPE (300 hPa)', `${ix.mucape} J/kg`, `MUCIN ${ix.mucin} J/kg`],
      ['sbcin', 'SBCIN (Cap)', `${ix.sbcin} J/kg`, 'Inhibition'],
      ['li', 'Lifted Index (LI)', ix.liftedIndex != null ? `${ix.liftedIndex}°C` : 'N/A', '500 hPa Parcel'],
      ['si', 'Showalter Index', ix.showalterIndex != null ? `${ix.showalterIndex}°C` : 'N/A', '850→500 hPa'],
      ['kIndex', 'K-Index', ix.kIndex != null ? `${ix.kIndex}` : 'N/A', 'Moisture/Lapse'],
      ['tt', 'Total Totals (TT)', ix.totalTotals != null ? `${ix.totalTotals}` : 'N/A', '850/500 Diff'],
      ['bwd1', '0–1 km Bulk Shear', `${ix.bulkShear0_1Kt} kt`, 'Low-Level Shear'],
      ['bwd6', '0–6 km Bulk Shear', `${ix.bulkShear0_6Kt} kt`, 'Deep-Layer Shear'],
      ['ebwd', 'Effective Bulk Shear', `${ix.effectiveBulkShearKt} kt`, 'Inflow→50% EL'],
      ['srh1', '0–1 km SRH', `${ix.srh0_1} m²/s²`, 'Bunkers RM'],
      ['srh3', '0–3 km SRH', `${ix.srh0_3} m²/s²`, `RM ${ix.bunkersRM.dirDeg}°/${ix.bunkersRM.spdKt}kt`],
      ['lcl', 'LCL (Cloud Base)', `${ix.lclPresHpa} hPa`, `${ix.lclAglM != null ? ix.lclAglM + ' m AGL' : ''}`],
      ['lfc', 'LFC', ix.lfcPresHpa ? `${ix.lfcPresHpa} hPa` : 'None', ix.lfcAglM != null ? `${ix.lfcAglM} m AGL` : 'Capped'],
      ['el', 'Equilibrium Level', ix.elPresHpa ? `${ix.elPresHpa} hPa` : 'None', ix.elAglM != null ? `${ix.elAglM} m AGL` : 'Stable'],
      ['pwat', 'Precipitable Water', `${ix.pwatIn} in`, `${ix.pwatMm} mm`],
      ['lapse', 'Lapse (0-3 / 700-500)', `${ix.lapse0_3km ?? '--'} / ${ix.lapse700_500 ?? '--'}`, '°C / km'],
      ['frz', 'Freezing / WBZ', `${ix.freezingLevelFt ?? 0} ft`, `WBZ ${ix.wetBulbZeroFt ?? 0} ft AGL`],
      ['stp', 'Sig Tornado (STP)', `${ix.stp}`, 'Fixed-Layer'],
      ['scp', 'Supercell Comp (SCP)', `${ix.scp}`, 'Effective'],
      ['dcape', 'Downdraft CAPE', `${ix.dcape} J/kg`, '700–400 hPa']
    ];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module E · Atmospheric Instability &amp; Sounding Laboratory</h1>
          <p class="module-subtitle">Source: <strong>${UI().esc(primaryRaw.sourceType)}</strong> · Station ${UI().esc(primaryRaw.station)} · Valid ${UI().esc(UI().fmtUtcAndLocal(primaryRaw.validTime))}</p>
        </div>
        ${UI().authorityBadge(primaryRaw.sourceType === 'OBSERVED_RADIOSONDE', primaryRaw.sourceType === 'OBSERVED_RADIOSONDE' ? 'OBSERVED RAOB BALLOON' : 'MODEL VERTICAL PROFILE')}
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="control-row">
            <label>Sounding Source:
              <select id="snd-mode-sel">
                <option value="raob" ${st.mode === 'raob' ? 'selected' : ''}>Observed Upper-Air Radiosonde (IEM RAOB)</option>
                <option value="model" ${st.mode === 'model' ? 'selected' : ''}>Model-Derived Profile (${UI().esc(loc.name)})</option>
              </select>
            </label>
            <label>RAOB Site:
              <select id="snd-raob-sel">
                ${raobSites.map((s) => `<option value="${s}" ${s === st.raobStation ? 'selected' : ''}>${s}${s === 'KDTX' ? ' (Detroit/Pontiac)' : ''}</option>`).join('')}
              </select>
            </label>
            <label>Model Forecast Hour:
              <select id="snd-fhr-sel">
                ${[0, 6, 12, 18, 24, 36].map((h) => `<option value="${h}" ${h === st.fhr ? 'selected' : ''}>+${h}h</option>`).join('')}
              </select>
            </label>
            <label><input type="checkbox" id="snd-compare-chk" ${st.compareOverlay ? 'checked' : ''} /> Overlay Comparison Sounding</label>
          </div>
        </section>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title">
              <span>Skew-T Log-P Thermodynamic Diagram</span>
              <span class="mono" style="font-size:0.68rem;">Red=T · Green=Td · Cyan=Tw · Gold=SB Parcel${compAnalysis ? ' · Dashed=Compare' : ''}</span>
            </div>
            <canvas id="skewt-canvas" width="600" height="500" style="width:100%;height:auto;border-radius:8px;border:1px solid var(--border-hairline);"></canvas>
          </section>

          <section class="panel">
            <div class="panel-title">
              <span>Wind Shear Hodograph &amp; Bunkers Storm Motion</span>
              <span class="mono" style="font-size:0.68rem;">0-1km Red · 1-3km Org · 3-6km Grn · 6-10km Cyn</span>
            </div>
            <canvas id="hodo-canvas" width="460" height="460" style="width:100%;max-width:440px;height:auto;display:block;margin:0 auto;border-radius:8px;border:1px solid var(--border-hairline);"></canvas>
            <div class="metric-sub" style="margin-top:8px;text-align:center;">
              Bunkers Right-Mover: <strong>${ix.bunkersRM.dirDeg}° @ ${ix.bunkersRM.spdKt} kt</strong> · Left-Mover: <strong>${ix.bunkersLM.dirDeg}° @ ${ix.bunkersLM.spdKt} kt</strong> · 0–6km Mean: <strong>${ix.meanWind0_6.dirDeg}° @ ${ix.meanWind0_6.spdKt} kt</strong>
            </div>
          </section>
        </div>

        <section class="panel">
          <div class="panel-title">
            <span>22 Thermodynamic &amp; Kinematic Indices (Tap Any Parameter for Formula &amp; Interpretation)</span>
          </div>
          <div id="snd-param-explain" class="bulletin-pre" style="margin-bottom:10px;padding:8px 10px;">Tap any parameter tile below to inspect its meteorological equation and forecasting thresholds. Thermal P-Type Diagnostic: ${UI().esc(ix.precipTypeDiag)}</div>
          <div class="grid-metrics">
            ${paramCards
              .map(
                ([key, label, val, sub]) => `<button type="button" class="metric-box snd-param-card" data-key="${key}" style="text-align:left;cursor:pointer;">
                  <span class="metric-label">${UI().esc(label)}</span>
                  <span class="metric-val">${UI().esc(val)}</span>
                  <span class="metric-sub">${UI().esc(sub)}</span>
                </button>`
              )
              .join('')}
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><span>Vertical Atmospheric Profile Table (${analysis.levels.length} Levels)</span></div>
          <div class="data-table-wrap" style="max-height:260px;overflow-y:auto;">
            <table class="data-table">
              <thead><tr><th>Pres (hPa)</th><th>Height MSL (m)</th><th>AGL (m)</th><th>Temp (°C)</th><th>Dewpoint (°C)</th><th>Wet-Bulb (°C)</th><th>θe (K)</th><th>Wind</th></tr></thead>
              <tbody>
                ${analysis.levels
                  .filter((_, idx) => idx % Math.max(1, Math.floor(analysis.levels.length / 28)) === 0)
                  .map(
                    (lv) => `<tr>
                      <td class="mono"><strong>${lv.pres.toFixed(0)}</strong></td>
                      <td class="mono">${Math.round(lv.hght)}</td>
                      <td class="mono">${Math.round(lv.hghtAgl)}</td>
                      <td class="mono">${lv.tmpc.toFixed(1)}</td>
                      <td class="mono">${lv.dwpc.toFixed(1)}</td>
                      <td class="mono">${lv.wetBulbC.toFixed(1)}</td>
                      <td class="mono">${lv.thetaEK.toFixed(1)}</td>
                      <td class="mono">${Math.round(lv.drct)}° / ${lv.sknt.toFixed(0)} kt</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      ${UI().renderProvenanceBar([primaryRaw.provenance, compareRaw && compareRaw.provenance])}
    `;

    Thermo().renderSkewT(container.querySelector('#skewt-canvas'), analysis, compAnalysis);
    Thermo().renderHodograph(container.querySelector('#hodo-canvas'), analysis);

    container.querySelectorAll('.snd-param-card').forEach((card) => {
      card.addEventListener('click', () => {
        const exp = PARAM_EXPLANATIONS[card.dataset.key] || 'Validated atmospheric parameter.';
        container.querySelector('#snd-param-explain').textContent = exp;
      });
    });

    container.querySelector('#snd-mode-sel').addEventListener('change', (e) => {
      st.mode = e.target.value;
      renderSoundingModule(container, ctx);
    });
    container.querySelector('#snd-raob-sel').addEventListener('change', (e) => {
      st.raobStation = e.target.value;
      renderSoundingModule(container, ctx);
    });
    container.querySelector('#snd-fhr-sel').addEventListener('change', (e) => {
      st.fhr = Number(e.target.value);
      renderSoundingModule(container, ctx);
    });
    container.querySelector('#snd-compare-chk').addEventListener('change', (e) => {
      st.compareOverlay = e.target.checked;
      renderSoundingModule(container, ctx);
    });
  }

  // ---------------- MODULE F: Numerical Weather Prediction Model Lab ----------------
  async function renderModelsModule(container, ctx) {
    const loc = ctx.location;
    const st = ctx.nwpState || (ctx.nwpState = { field: 'temperature_2m' });

    container.innerHTML = `<div class="loading-state">Acquiring multi-model deterministic NWP runs (NOAA GFS/HRRR, ECMWF IFS 0.25°, ECCC GEM, DWD ICON) for ${UI().esc(loc.name)}…</div>`;

    let nwp = null;
    let nwpError = null;
    let nwsBackup = null;
    try {
      nwp = await Sources().fetchMultiModelLaboratory(loc.lat, loc.lon, ctx.forceRefresh);
    } catch (err) {
      nwpError = err.message;
      nwsBackup = await Sources().fetchNwsLocationBundle(loc, false).catch(() => null);
    }
    const hm = (nwp && nwp.hourlyModels) || {};
    const times = (hm.time || []).slice(0, 72);

    const fields = [
      { id: 'temperature_2m', label: '2m Temperature (°F)', unit: '°F', dec: 1 },
      { id: 'precipitation', label: 'Hourly Precipitation (in)', unit: '"', dec: 2 },
      { id: 'snowfall', label: 'Hourly Snowfall (in)', unit: '"', dec: 2 },
      { id: 'wind_speed_10m', label: '10m Sustained Wind (mph)', unit: ' mph', dec: 1 },
      { id: 'wind_gusts_10m', label: '10m Wind Gusts (mph)', unit: ' mph', dec: 1 },
      { id: 'cape', label: 'Surface CAPE (J/kg)', unit: '', dec: 0 },
      { id: 'pressure_msl', label: 'Mean Sea-Level Pressure (hPa)', unit: ' hPa', dec: 1 }
    ];
    const fMeta = fields.find((f) => f.id === st.field) || fields[0];

    const models = [
      { suffix: 'gfs_seamless', name: 'NOAA GFS / HRRR Seamless', color: '#38bdf8' },
      { suffix: 'ecmwf_ifs025', name: 'ECMWF IFS 0.25°', color: '#f97316' },
      { suffix: 'gem_seamless', name: 'ECCC GEM (Canada)', color: '#22c55e' },
      { suffix: 'icon_seamless', name: 'DWD ICON (Global/EU)', color: '#eab308' }
    ];

    const seriesList = nwpError && nwsBackup
      ? [
          {
            label: `Official NWS NBM Hourly (${loc.wfo})`,
            color: '#22c55e',
            values: (nwsBackup.hourly || []).slice(0, 48).map((h) => Number(h.temperature))
          }
        ]
      : models.map((m) => ({
          label: m.name,
          color: m.color,
          values: (hm[`${st.field}_${m.suffix}`] || []).slice(0, 72)
        }));

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module F · Numerical Weather Prediction (NWP) Model Lab</h1>
          <p class="module-subtitle">72-hour multi-model guidance &amp; spread analysis for ${UI().esc(loc.name)} (${loc.lat.toFixed(3)}, ${loc.lon.toFixed(3)})</p>
        </div>
        ${UI().authorityBadge(false, 'RAW NWP MODEL GUIDANCE')}
      </div>

      <div class="stack-md">
        ${
          nwpError
            ? `<div class="error-state" style="text-align:left;">
                <strong>External Open-Meteo NWP Gateway Rate-Limited / Unavailable:</strong> ${UI().esc(nwpError)}
                <div class="metric-sub" style="margin-top:4px;">Displaying Official NWS NBM hourly baseline below without fabricating multi-model traces. Retry after provider quota window resets.</div>
              </div>`
            : ''
        }
        <section class="panel">
          <div class="control-row" style="justify-content:space-between;">
            <label>Diagnostic Variable:
              <select id="nwp-field-sel">
                ${fields.map((f) => `<option value="${f.id}" ${f.id === st.field ? 'selected' : ''}>${UI().esc(f.label)}</option>`).join('')}
              </select>
            </label>
            <span class="metric-sub">Note: Raw NWP guidance is not a human-edited official NWS forecast.</span>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><span>72-Hour Multi-Model Spaghetti Comparison · ${UI().esc(fMeta.label)}</span></div>
          <canvas id="nwp-spaghetti-chart" class="chart-canvas" style="height:260px;"></canvas>
        </section>

        <section class="panel">
          <div class="panel-title"><span>6-Hourly Model Consensus &amp; Spread Matrix</span></div>
          <div class="data-table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>Valid Time</th><th>NOAA GFS/HRRR</th><th>ECMWF IFS</th><th>ECCC GEM</th><th>DWD ICON</th><th>Multi-Model Mean</th><th>Spread</th></tr>
              </thead>
              <tbody>
                ${times
                  .map((t, idx) => ({ t, idx }))
                  .filter((x) => x.idx % 6 === 0)
                  .map(({ t, idx }) => {
                    const vals = seriesList.map((s) => s.values[idx]).filter((v) => v != null && Number.isFinite(v));
                    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
                    const spread = vals.length >= 2 ? Math.max(...vals) - Math.min(...vals) : 0;
                    const fmt = (v) => (v != null && Number.isFinite(v) ? v.toFixed(fMeta.dec) : '—');
                    return `<tr>
                      <td class="mono">${UI().esc(new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit' }))}</td>
                      <td class="mono">${fmt(seriesList[0] && seriesList[0].values[idx])}</td>
                      <td class="mono">${fmt(seriesList[1] && seriesList[1].values[idx])}</td>
                      <td class="mono">${fmt(seriesList[2] && seriesList[2].values[idx])}</td>
                      <td class="mono">${fmt(seriesList[3] && seriesList[3].values[idx])}</td>
                      <td class="mono"><strong>${fmt(mean)}${fMeta.unit}</strong></td>
                      <td class="mono">±${(spread / 2).toFixed(fMeta.dec)}</td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      ${UI().renderProvenanceBar([
        (nwp && nwp.provenance) ||
          (nwsBackup && nwsBackup.provenance) ||
          global.AtmosphereHTTP.buildProvenance('OPEN_METEO_NWP', { error: nwpError })
      ])}
    `;

    const chartLabels = nwpError && nwsBackup
      ? (nwsBackup.hourly || []).slice(0, 48).map((h) => new Date(h.startTime).toLocaleTimeString([], { hour: '2-digit' }))
      : times.map((t) => new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit' }));

    UI().drawMultiLineChart(container.querySelector('#nwp-spaghetti-chart'), {
      labels: chartLabels,
      decimals: fMeta.dec,
      unit: '',
      series: seriesList
    });

    container.querySelector('#nwp-field-sel').addEventListener('change', (e) => {
      st.field = e.target.value;
      renderModelsModule(container, ctx);
    });
  }

  // ---------------- MODULE K: Winter Weather Laboratory ----------------
  async function renderWinterModule(container, ctx) {
    const loc = ctx.location;
    container.innerHTML = `<div class="loading-state">Analyzing official NWS snow/ice accumulation grids, vertical thermal P-Type profile &amp; dendritic growth zone SLR for ${UI().esc(loc.name)}…</div>`;

    const [nws, modSnd] = await Promise.all([
      Sources().fetchNwsLocationBundle(loc, ctx.forceRefresh),
      Sources()
        .fetchModelSounding(loc.lat, loc.lon, 0, ctx.forceRefresh)
        .catch(() => Sources().fetchObservedRaobSounding(loc.raobStation || 'KDTX', false))
    ]);

    const snd = Thermo().analyzeSounding(modSnd.levels);
    const ix = snd.indices;
    const obs = nws.currentObs || {};
    const gd = nws.gridDiagnostics || {};

    // Estimate thermal Snow-to-Liquid Ratio (SLR) from 850-700 hPa mean temperature (DGZ is -12°C to -18°C)
    const lv850 = snd.levels.find((l) => l.pres <= 860) || snd.levels[0];
    const lv700 = snd.levels.find((l) => l.pres <= 710) || lv850;
    const midTempC = 0.5 * (lv850.tmpc + lv700.tmpc);
    let dynamicSlr = 10;
    if (obs.tempC != null && obs.tempC > 1.5) dynamicSlr = 0;
    else if (midTempC <= -12 && midTempC >= -18) dynamicSlr = 17; // Prime Dendritic Growth Zone
    else if (midTempC < -18) dynamicSlr = 14;
    else if (midTempC <= -6) dynamicSlr = 12;
    else if (midTempC <= -1) dynamicSlr = 8;

    const wcF = Thermo().computeWindChillF(obs.tempF != null ? obs.tempF : 30, obs.windMph != null ? obs.windMph : 10);

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module K · Winter Weather Laboratory</h1>
          <p class="module-subtitle">Official NWS Snow/Ice Grids, Bourgouin Thermal P-Type Profile, Dendritic Growth Zone (DGZ) SLR &amp; Wind Chill Lab</p>
        </div>
      </div>

      <div class="stack-md">
        <div class="grid-metrics">
          <div class="metric-box"><span class="metric-label">NWS 48h Snowfall</span><span class="metric-val">${gd.snowNext48hIn != null ? `${gd.snowNext48hIn} in` : '0.0 in'}</span><span class="metric-sub">Official WFO ${UI().esc(nws.wfo)} Grid</span></div>
          <div class="metric-box"><span class="metric-label">NWS 48h Ice Accretion</span><span class="metric-val">${gd.iceNext48hIn != null ? `${gd.iceNext48hIn} in` : '0.00 in'}</span><span class="metric-sub">Flat-Surface Glaze</span></div>
          <div class="metric-box"><span class="metric-label">Profile Precip Type</span><span class="metric-val" style="font-size:0.95rem;">${UI().esc(ix.precipTypeDiag.split('(')[0])}</span><span class="metric-sub">Sounding Thermal Column</span></div>
          <div class="metric-box"><span class="metric-label">850–700 hPa Mean T</span><span class="metric-val">${midTempC.toFixed(1)}°C</span><span class="metric-sub">Est. Thermal SLR ${dynamicSlr}:1</span></div>
          <div class="metric-box"><span class="metric-label">Freezing Level (0°C)</span><span class="metric-val">${ix.freezingLevelFt != null ? `${ix.freezingLevelFt} ft` : 'Surface'}</span><span class="metric-sub">WBZ: ${ix.wetBulbZeroFt != null ? `${ix.wetBulbZeroFt} ft` : 'Surface'}</span></div>
          <div class="metric-box"><span class="metric-label">Current Wind Chill</span><span class="metric-val">${UI().fmtTempFromF(wcF)}</span><span class="metric-sub">NWS 2001 Formula</span></div>
        </div>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>Interactive QPF → Snowfall SLR &amp; DGZ Calculator</span></div>
            <div class="control-row">
              <label>Liquid QPF (in): <input type="number" id="win-qpf" value="${gd.qpfNext48hIn || 0.50}" step="0.05" min="0" max="10" style="width:90px;" /></label>
              <label>Custom SLR: <input type="number" id="win-slr" value="${dynamicSlr || 12}" step="1" min="1" max="30" style="width:80px;" /> : 1</label>
              <button class="btn btn-primary" id="btn-calc-snow" type="button">Compute</button>
            </div>
            <div id="win-snow-out" class="bulletin-pre" style="margin-top:10px;"></div>
          </section>

          <section class="panel">
            <div class="panel-title"><span>NWS Wind Chill &amp; Frostbite Exposure Calculator</span></div>
            <div class="control-row">
              <label>Air Temp (°F): <input type="number" id="wc-temp" value="${obs.tempF != null ? obs.tempF : 15}" style="width:85px;" /></label>
              <label>Wind (mph): <input type="number" id="wc-wind" value="${obs.windMph != null ? obs.windMph : 20}" min="0" style="width:85px;" /></label>
              <button class="btn btn-primary" id="btn-calc-wc" type="button">Evaluate</button>
            </div>
            <div id="wc-out" class="bulletin-pre" style="margin-top:10px;"></div>
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar([nws.provenance, modSnd.provenance])}
    `;

    const calcSnow = () => {
      const q = Math.max(0, parseFloat(container.querySelector('#win-qpf').value) || 0);
      const slr = Math.max(1, parseFloat(container.querySelector('#win-slr').value) || 10);
      container.querySelector('#win-snow-out').textContent =
        `Wet Heavy Snow (7:1)       : ${(q * 7).toFixed(1)} in\n` +
        `Climatological (10:1)      : ${(q * 10).toFixed(1)} in\n` +
        `Selected / Thermal (${slr}:1) : ${(q * slr).toFixed(1)} in\n` +
        `Cold Lake-Effect DGZ (18:1): ${(q * 18).toFixed(1)} in`;
    };
    calcSnow();
    container.querySelector('#btn-calc-snow').addEventListener('click', calcSnow);

    const calcWc = () => {
      const t = parseFloat(container.querySelector('#wc-temp').value) || 0;
      const w = parseFloat(container.querySelector('#wc-wind').value) || 0;
      const wc = Thermo().computeWindChillF(t, w);
      const risk =
        wc <= -35
          ? 'EXTREME DANGER: Frostbite on exposed skin in <= 10 minutes.'
          : wc <= -18
          ? 'WARNING: Frostbite possible in 30 minutes.'
          : wc <= 0
          ? 'ADVISORY: Hypothermia & frostbite hazard with prolonged exposure.'
          : 'Low acute frostbite risk; dress for cold conditions.';
      container.querySelector('#wc-out').textContent = `Wind Chill Index: ${wc}°F (${(((wc - 32) * 5) / 9).toFixed(1)}°C)\n${risk}`;
    };
    calcWc();
    container.querySelector('#btn-calc-wc').addEventListener('click', calcWc);
  }

  // ---------------- MODULE T: Weather Intelligence & Reporting ----------------
  async function renderIntelligenceModule(container, ctx) {
    const loc = ctx.location;
    const st = ctx.intelState || (ctx.intelState = { wfo: loc.wfo || 'DTX', prod: 'AFD' });

    container.innerHTML = `<div class="loading-state">Fetching official NWS WFO ${UI().esc(st.wfo)} ${UI().esc(st.prod)} bulletin &amp; synthesizing live telemetry…</div>`;

    const [bulletin, nws, alerts] = await Promise.all([
      Sources().fetchWfoProduct(st.wfo, st.prod, ctx.forceRefresh),
      Sources().fetchNwsLocationBundle(loc, false).catch(() => null),
      Sources().fetchSevereAlertsBundle(loc, 'MI', false).catch(() => null)
    ]);

    const obs = (nws && nws.currentObs) || {};
    const prodTypes = [
      ['AFD', 'Area Forecast Discussion (Forecaster Scientific Reasoning)'],
      ['HWO', 'Hazardous Weather Outlook (Day 1–7 Hazards)'],
      ['SPS', 'Special Weather Statement (Sub-Severe / Mesoscale)'],
      ['LSR', 'Local Storm Reports (Verified Ground Truth)'],
      ['NOW', 'Short-Term Nowcast'],
      ['CLI', 'Daily Climate Summary']
    ];
    const wfos = ['DTX', 'GRR', 'APX', 'MQT', 'IWX', 'CLE', 'LOT', 'MKX', 'MPX', 'OUN', 'FWD', 'HGX', 'BMX', 'MFL', 'LWX', 'OKX', 'BOX', 'BOU', 'MTR', 'SEW'];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module T · Weather Intelligence &amp; Forecaster Discussions</h1>
          <p class="module-subtitle">Official NWS WFO Scientific Text Products (${UI().esc(st.wfo)}) + Multi-Source Automated Situation Briefing</p>
        </div>
        ${UI().authorityBadge(true, `NWS WFO ${st.wfo}`)}
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>Live Automated Workstation Situation Briefing (${UI().esc(loc.name)})</span>${UI().authorityBadge(false, 'SYNTHESIZED FROM LIVE SENSORS')}</div>
          <div class="bulletin-pre" style="max-height:160px;">STATION: ${UI().esc(loc.name)} (${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}) · WFO ${UI().esc(loc.wfo)} · RADAR ${UI().esc(loc.radar)}
SURFACE (${UI().esc(obs.station || loc.asos)}): Temp ${UI().fmtTempFromF(obs.tempF)}, Dewpoint ${UI().fmtTempFromF(obs.dewpointF)}, RH ${obs.rhPct ?? '--'}%, Wind ${obs.windDirDeg ?? 'VRB'}° @ ${UI().fmtWindFromMph(obs.windMph)}, Pressure ${obs.pressureHpa ?? '--'} hPa (${UI().esc(obs.description || 'N/A')})
HAZARD STATUS: ${alerts ? alerts.localAlerts.length : 0} active local NWS warning/advisory bulletin(s); ${alerts ? alerts.downriverAlerts.length : 0} active for Flat Rock / Downriver MI.
SHORT-TERM OFFICIAL NWS OUTLOOK: ${UI().esc((nws && nws.periods[0] && `${nws.periods[0].name}: ${nws.periods[0].detailedForecast}`) || 'Unavailable')}</div>
        </section>

        <section class="panel">
          <div class="control-row" style="margin-bottom:10px;">
            <label>NWS Forecast Office:
              <select id="intel-wfo-sel">
                ${wfos.map((w) => `<option value="${w}" ${w === st.wfo ? 'selected' : ''}>WFO ${w}${w === 'DTX' ? ' (Detroit/Pontiac)' : ''}</option>`).join('')}
              </select>
            </label>
            <label>Bulletin Type:
              <select id="intel-prod-sel">
                ${prodTypes.map(([k, lbl]) => `<option value="${k}" ${k === st.prod ? 'selected' : ''}>${k} — ${UI().esc(lbl)}</option>`).join('')}
              </select>
            </label>
          </div>

          <div class="panel-title">
            <span>${UI().esc(bulletin.productName || st.prod)} · NWS ${UI().esc(st.wfo)}</span>
            <span class="mono">Issued: ${UI().esc(UI().fmtUtcAndLocal(bulletin.issuanceTime))}</span>
          </div>
          <pre class="bulletin-pre" style="max-height:480px;">${UI().esc(bulletin.productText)}</pre>
        </section>
      </div>

      ${UI().renderProvenanceBar([bulletin.provenance, nws && nws.provenance])}
    `;

    container.querySelector('#intel-wfo-sel').addEventListener('change', (e) => {
      st.wfo = e.target.value;
      renderIntelligenceModule(container, ctx);
    });
    container.querySelector('#intel-prod-sel').addEventListener('change', (e) => {
      st.prod = e.target.value;
      renderIntelligenceModule(container, ctx);
    });
  }

  // ---------------- MODULE AA: Forecast Verification Laboratory ----------------
  async function renderVerificationModule(container, ctx) {
    const loc = ctx.location;
    container.innerHTML = `<div class="loading-state">Running 14-day empirical forecast verification (Archived NWP Runs vs ERA5 Reanalysis Actuals) for ${UI().esc(loc.name)}…</div>`;

    const [verif, nws] = await Promise.all([
      Sources().runLiveForecastVerification(loc.lat, loc.lon),
      Sources().fetchNwsLocationBundle(loc, false).catch(() => null)
    ]);

    const userLogs = Storage().getVault().verificationLogs || [];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module AA · Forecast Verification Laboratory</h1>
          <p class="module-subtitle">Objective statistical verification (MAE, RMSE, Mean Bias, POD, FAR) of NWP forecasts against observed reanalysis</p>
        </div>
        <button class="btn btn-primary" id="btn-snap-verif" type="button">+ Capture Today's Forecast Snapshot</button>
      </div>

      <div class="stack-md">
        ${
          verif.available
            ? `<section class="panel">
                <div class="panel-title"><span>14-Day Verification Metrics (${UI().esc(verif.window)} · n=${verif.sampleDays} days)</span></div>
                <div class="grid-metrics">
                  <div class="metric-box"><span class="metric-label">High Temp MAE</span><span class="metric-val">${verif.maeHighF}°F</span><span class="metric-sub">Mean Absolute Error</span></div>
                  <div class="metric-box"><span class="metric-label">High Temp RMSE</span><span class="metric-val">${verif.rmseHighF}°F</span><span class="metric-sub">Root Mean Square Error</span></div>
                  <div class="metric-box"><span class="metric-label">Mean Bias</span><span class="metric-val">${verif.biasHighF > 0 ? '+' : ''}${verif.biasHighF}°F</span><span class="metric-sub">${verif.biasHighF > 0 ? 'Warm Bias' : verif.biasHighF < 0 ? 'Cold Bias' : 'Unbiased'}</span></div>
                  <div class="metric-box"><span class="metric-label">Precip POD (&ge;0.05")</span><span class="metric-val">${(verif.precipPOD * 100).toFixed(0)}%</span><span class="metric-sub">Prob. of Detection</span></div>
                  <div class="metric-box"><span class="metric-label">Precip FAR</span><span class="metric-val">${(verif.precipFAR * 100).toFixed(0)}%</span><span class="metric-sub">False Alarm Ratio</span></div>
                </div>
                <canvas id="verif-chart" class="chart-canvas" style="margin-top:12px;"></canvas>
              </section>`
            : `<div class="empty-state">${UI().esc(verif.reason || 'Historical forecast verification window unavailable.')}</div>`
        }

        <section class="panel">
          <div class="panel-title"><span>User-Captured Forecast Verification Snapshots (${userLogs.length})</span></div>
          ${
            userLogs.length === 0
              ? `<div class="empty-state">Tap "+ Capture Today's Forecast Snapshot" above to archive the current official NWS forecast &amp; live ASOS observation for longitudinal audit.</div>`
              : `<div class="data-table-wrap">
                  <table class="data-table">
                    <thead><tr><th>Captured At</th><th>Location</th><th>Current ASOS</th><th>Forecast Period 1</th><th>Forecast Temp</th></tr></thead>
                    <tbody>
                      ${userLogs
                        .slice(0, 15)
                        .map(
                          (l) => `<tr>
                            <td class="mono">${UI().esc(UI().fmtUtcAndLocal(l.loggedAt))}</td>
                            <td>${UI().esc(l.locationName)}</td>
                            <td class="mono">${l.observedTempF != null ? l.observedTempF + '°F' : '--'} (${UI().esc(l.station || '')})</td>
                            <td>${UI().esc(l.periodName || '')}: ${UI().esc(l.shortForecast || '')}</td>
                            <td class="mono">${l.forecastTempF != null ? l.forecastTempF + '°F' : '--'}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </section>
      </div>

      ${UI().renderProvenanceBar([verif.provenance, nws && nws.provenance])}
    `;

    if (verif.available && verif.pairs.length) {
      UI().drawMultiLineChart(container.querySelector('#verif-chart'), {
        labels: verif.pairs.map((p) => p.date.slice(5)),
        unit: '°',
        decimals: 0,
        series: [
          { label: 'Observed ERA5 High (°F)', color: '#22c55e', values: verif.pairs.map((p) => p.obsHighF) },
          { label: 'Archived Forecast High (°F)', color: '#38bdf8', dashed: true, values: verif.pairs.map((p) => p.fcstHighF) }
        ]
      });
    }

    container.querySelector('#btn-snap-verif').addEventListener('click', () => {
      const p0 = nws && nws.periods && nws.periods[0];
      const obs = (nws && nws.currentObs) || {};
      Storage().addVerificationLog({
        locationName: loc.name,
        station: obs.station || loc.asos,
        observedTempF: obs.tempF,
        periodName: p0 ? p0.name : 'Current',
        forecastTempF: p0 ? p0.temperature : null,
        shortForecast: p0 ? p0.shortForecast : ''
      });
      renderVerificationModule(container, ctx);
    });
  }

  global.AtmosphereModulesScience = {
    sounding: renderSoundingModule,
    models: renderModelsModule,
    winter: renderWinterModule,
    intelligence: renderIntelligenceModule,
    verification: renderVerificationModule
  };
})(typeof window !== 'undefined' ? window : globalThis);
