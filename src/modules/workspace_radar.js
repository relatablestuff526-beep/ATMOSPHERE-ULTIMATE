/* ============================================================================
 * ATMOSPHERE ULTIMATE — Workspace 2: RADAR & GIS
 * Modules: B (NEXRAD Level-3 Binary Radar Lab), D (Storm Analysis & Tracking),
 *          G (GOES-19/18 Satellite), H (Lightning GLM), R (Interactive GIS Map)
 * ============================================================================ */

(function (global) {
  'use strict';

  const UI = () => global.AtmosphereUI;
  const Storage = () => global.AtmosphereStorage;
  const Sources = () => global.AtmosphereSources;
  const Nexrad = () => global.AtmosphereNexrad;

  let activeRadarLoopTimer = null;
  let activeLeafletMap = null;

  function cleanupMapAndTimers() {
    if (activeRadarLoopTimer) {
      clearInterval(activeRadarLoopTimer);
      activeRadarLoopTimer = null;
    }
    if (activeLeafletMap) {
      try { activeLeafletMap.remove(); } catch (_) {}
      activeLeafletMap = null;
    }
  }

  // ---------------- MODULE B: Advanced NEXRAD Radar Laboratory ----------------
  async function renderNexradModule(container, ctx) {
    cleanupMapAndTimers();
    const prefs = Storage().getPreferences();
    const stationId = prefs.activeRadarSite || ctx.location.radar || 'KDTX';
    const prodCode = prefs.activeRadarProduct || 'N0B';
    const products = global.AtmosphereConfig.NEXRAD_PRODUCTS;
    const stations = global.AtmosphereConfig.NEXRAD_STATIONS;
    const stationMeta =
      stations.find((s) => s.id === stationId) ||
      { id: stationId, name: stationId, lat: 42.7000, lon: -83.4717, elevFt: 1216, wfo: 'DTX' };
    const prodDef = products.find((p) => p.code === prodCode) || products[0];
    const presets = Storage().getVault().radarPresets || [];

    container.innerHTML = `<div class="loading-state">Downloading &amp; BZIP2-decoding live binary NOAA WSR-88D Level-3 radial gates for <strong>${UI().esc(stationId)}</strong> (${UI().esc(prodDef.name)})…</div>`;

    const [radarBundle, alertsBundle] = await Promise.all([
      Nexrad().fetchAndDecodeProduct(stationId, prodCode, 5),
      Sources().fetchSevereAlertsBundle(ctx.location, stationMeta.state || 'MI', false).catch(() => null)
    ]);

    let frameIdx = radarBundle.frames.length ? radarBundle.frames.length - 1 : 0;
    let isPlaying = false;
    let showRangeRings = true;
    let showWarnings = true;

    const latest = radarBundle.latest;
    const flatRockSample = latest ? Nexrad().sampleAtLatLon(latest, 42.0964, -83.2888) : null;

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module B · Advanced NEXRAD Level-3 Radar Lab</h1>
          <p class="module-subtitle">Georeferenced binary ICD 2620001 polar radial decoding · ${UI().esc(stationMeta.id)} (${UI().esc(stationMeta.name)}, ${stationMeta.elevFt} ft MSL)</p>
        </div>
        <div class="control-row">
          ${UI().authorityBadge(true, 'LIVE WSR-88D LEVEL-3 BINARY')}
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="control-row" style="justify-content:space-between;">
            <div class="control-row">
              <label>Station:
                <select id="nexrad-station-sel">
                  ${stations
                    .map((s) => `<option value="${UI().esc(s.id)}" ${s.id === stationId ? 'selected' : ''}>${UI().esc(s.id)} — ${UI().esc(s.name)}</option>`)
                    .join('')}
                </select>
              </label>
              <label>Product:
                <select id="nexrad-prod-sel">
                  ${products
                    .map((p) => `<option value="${UI().esc(p.code)}" ${p.code === prodCode ? 'selected' : ''}>${UI().esc(p.code)} · ${UI().esc(p.name)}</option>`)
                    .join('')}
                </select>
              </label>
              <button class="btn" id="btn-save-radar-preset" type="button">+ Save Preset</button>
            </div>
            <div class="control-row">
              <button class="btn" id="btn-radar-prev" type="button" ${!radarBundle.available ? 'disabled' : ''}>◀</button>
              <button class="btn btn-primary" id="btn-radar-play" type="button" ${radarBundle.frames.length < 2 ? 'disabled' : ''}>▶ Loop (${radarBundle.frames.length})</button>
              <button class="btn" id="btn-radar-next" type="button" ${!radarBundle.available ? 'disabled' : ''}>▶|</button>
              <label style="font-size:0.75rem;">Speed:
                <select id="radar-speed-sel">
                  <option value="750" ${prefs.radarAnimSpeedMs === 750 ? 'selected' : ''}>Slow</option>
                  <option value="450" ${prefs.radarAnimSpeedMs === 450 ? 'selected' : ''}>Normal</option>
                  <option value="220" ${prefs.radarAnimSpeedMs === 220 ? 'selected' : ''}>Fast</option>
                </select>
              </label>
            </div>
          </div>

          ${
            presets.length
              ? `<div class="control-row" style="margin-top:8px;">
                  <span class="metric-label">Saved Presets:</span>
                  ${presets
                    .map(
                      (pr) => `<button class="mod-pill radar-preset-btn" data-station="${UI().esc(pr.station)}" data-prod="${UI().esc(pr.product)}" type="button">${UI().esc(pr.name)}</button>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </section>

        ${
          !radarBundle.available
            ? `<div class="empty-state">
                <strong>Radar Product Currently Unavailable (${UI().esc(stationId)} · ${UI().esc(prodCode)})</strong>
                <p style="margin:6px 0 0;">${UI().esc(radarBundle.reason)}</p>
                <p class="metric-sub">ATMOSPHERE never fabricates or substitutes fake imagery when a WSR-88D product is absent from the active VCP.</p>
              </div>`
            : latest && latest.nullProductText
            ? `<div class="panel">
                <div class="panel-title"><span>WSR-88D Null Product Status (${UI().esc(latest.awipsId)})</span><span class="mono">VCP ${latest.vcp} (${UI().esc(latest.opModeLabel)})</span></div>
                <p>${UI().esc(latest.nullProductText)}</p>
              </div>`
            : ''
        }

        <section class="panel">
          <div class="panel-title">
            <span id="radar-frame-label">
              ${
                latest
                  ? `${UI().esc(stationId)} ${UI().esc(radarBundle.resolvedProduct)} · Scan ${UI().fmtUtcAndLocal(latest.scanTimestamp)} · VCP ${latest.vcp} (${UI().esc(latest.opModeLabel)}) · Tilt ${latest.elevAngleDeg}°`
                  : `${UI().esc(stationId)} · No Active Radial Frame`
              }
            </span>
            <span class="mono" id="radar-frame-counter">${radarBundle.frames.length ? `Frame ${frameIdx + 1}/${radarBundle.frames.length}` : '0/0'}</span>
          </div>

          <div id="nexrad-map" class="map-viewport"></div>

          <div class="radar-legend">
            <span><strong>${UI().esc(prodDef.shortName)} (${UI().esc(prodDef.unit)}):</strong></span>
            ${
              prodDef.isCategorical && prodDef.categories
                ? Object.entries(prodDef.categories)
                    .map(
                      ([k, c]) => `<span class="legend-chip"><span class="legend-swatch" style="background:${c.color}"></span>${UI().esc(c.label)}</span>`
                    )
                    .join('')
                : (prodDef.palette || [])
                    .map(
                      ([val, hex]) => `<span class="legend-chip"><span class="legend-swatch" style="background:${hex}"></span>${val}</span>`
                    )
                    .join('')
            }
          </div>
          <p class="metric-sub" style="margin:6px 0 0;">${UI().esc(prodDef.description)} Tap anywhere on the map to sample exact polar gate value &amp; 4/3-Earth beam altitude.</p>
        </section>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>Gate &amp; 4/3-Earth Beam Inspector</span><span class="mono">Click Map to Probe</span></div>
            <div id="radar-gate-probe" class="grid-metrics">
              ${
                flatRockSample
                  ? `<div class="metric-box"><span class="metric-label">Target</span><span class="metric-val" style="font-size:0.95rem;">Flat Rock, MI</span><span class="metric-sub">42.0964, -83.2888</span></div>
                     <div class="metric-box"><span class="metric-label">Gate Value</span><span class="metric-val">${flatRockSample.value != null ? `${typeof flatRockSample.value === 'number' ? flatRockSample.value.toFixed(1) : flatRockSample.value} ${UI().esc(prodDef.unit)}` : 'Below Thresh'}</span><span class="metric-sub">Raw bin ${flatRockSample.rawLevel || 0}</span></div>
                     <div class="metric-box"><span class="metric-label">Range / Azimuth</span><span class="metric-val">${flatRockSample.rangeNm} nm</span><span class="metric-sub">${flatRockSample.rangeKm} km @ ${flatRockSample.azDeg}°</span></div>
                     <div class="metric-box"><span class="metric-label">Beam Center Alt</span><span class="metric-val">${flatRockSample.beam.arlFt} ft ARL</span><span class="metric-sub">${flatRockSample.beam.mslFt} ft MSL</span></div>`
                  : `<div class="metric-sub">No active radial frame loaded.</div>`
              }
            </div>
          </section>

          <section class="panel">
            <div class="panel-title"><span>Volume Scan Metadata &amp; Overlays</span></div>
            <div class="grid-metrics">
              <div class="metric-box"><span class="metric-label">Radials × Gates</span><span class="metric-val">${latest ? `${latest.numRadials} × ${latest.numBins}` : 'N/A'}</span><span class="metric-sub">${latest ? `${latest.gateSpacingKm} km gate` : ''}</span></div>
              <div class="metric-box"><span class="metric-label">Scan Min / Max</span><span class="metric-val">${latest && latest.stats.maxVal != null ? `${latest.stats.maxVal} ${prodDef.unit}` : 'N/A'}</span><span class="metric-sub">Min: ${latest && latest.stats.minVal != null ? latest.stats.minVal : '--'}</span></div>
              <div class="metric-box"><span class="metric-label">Active Gates</span><span class="metric-val">${latest ? latest.stats.activeGates.toLocaleString() : '0'}</span><span class="metric-sub">RF: ${latest ? latest.stats.rfGates : 0}</span></div>
              <div class="metric-box"><span class="metric-label">Max Coverage</span><span class="metric-val">${latest ? `${latest.maxRangeKm} km` : '460 km'}</span><span class="metric-sub">Feedhorn ${stationMeta.elevFt} ft</span></div>
            </div>
            <div class="control-row" style="margin-top:10px;">
              <label><input type="checkbox" id="chk-radar-rings" checked /> Range Rings (50/100/150/230 km)</label>
              <label><input type="checkbox" id="chk-radar-warns" checked /> NWS Warning Polygons</label>
            </div>
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar([radarBundle.provenance, alertsBundle && alertsBundle.provenance])}
    `;

    // Initialize Leaflet Map + Georeferenced Polar Canvas Overlay
    const mapEl = container.querySelector('#nexrad-map');
    if (mapEl && global.L) {
      const L = global.L;
      const map = L.map(mapEl, {
        center: [stationMeta.lat, stationMeta.lon],
        zoom: stationId === 'KDTX' ? 8 : 7,
        zoomControl: true,
        attributionControl: true
      });
      activeLeafletMap = map;

      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 15,
        attribution: '&copy; OpenStreetMap &copy; CARTO · NOAA NEXRAD'
      }).addTo(map);

      // Marker for active monitored user location & radar site
      L.circleMarker([ctx.location.lat, ctx.location.lon], {
        radius: 6,
        color: '#38bdf8',
        fillColor: '#0284c7',
        fillOpacity: 0.9,
        weight: 2
      })
        .bindPopup(`<strong>${UI().esc(ctx.location.name)}</strong>`)
        .addTo(map);

      L.circleMarker([stationMeta.lat, stationMeta.lon], {
        radius: 5,
        color: '#fbbf24',
        fillColor: '#f59e0b',
        fillOpacity: 1,
        weight: 2
      })
        .bindPopup(`<strong>${UI().esc(stationMeta.id)} WSR-88D</strong>`)
        .addTo(map);

      const ringsGroup = L.layerGroup().addTo(map);
      const drawRings = () => {
        ringsGroup.clearLayers();
        if (!showRangeRings) return;
        [50000, 100000, 150000, 230000].forEach((rM) => {
          L.circle([stationMeta.lat, stationMeta.lon], {
            radius: rM,
            color: 'rgba(148, 163, 184, 0.35)',
            weight: 1,
            fill: false,
            dashArray: '4 4'
          }).addTo(ringsGroup);
        });
      };
      drawRings();

      const warnGroup = L.layerGroup().addTo(map);
      const drawWarnings = () => {
        warnGroup.clearLayers();
        if (!showWarnings || !alertsBundle) return;
        for (const al of alertsBundle.stateAlerts || []) {
          if (!al.geometry) continue;
          const col =
            /tornado/i.test(al.event) ? '#ef4444' : /severe thunderstorm/i.test(al.event) ? '#f97316' : '#38bdf8';
          L.geoJSON(al.geometry, {
            style: { color: col, weight: 2, fillOpacity: 0.16 }
          })
            .bindPopup(`<strong>${UI().esc(al.event)}</strong><br/>${UI().esc(al.headline)}`)
            .addTo(warnGroup);
        }
      };
      drawWarnings();

      // Custom Georeferenced Polar Radar Canvas Pane mounted inside map container
      const radarCanvas = document.createElement('canvas');
      radarCanvas.style.position = 'absolute';
      radarCanvas.style.top = '0';
      radarCanvas.style.left = '0';
      radarCanvas.style.pointerEvents = 'none';
      radarCanvas.style.zIndex = '420';
      mapEl.appendChild(radarCanvas);

      const paintCurrentFrame = () => {
        if (activeLeafletMap !== map || !map._loaded) return;
        const size = map.getSize();
        radarCanvas.width = size.x;
        radarCanvas.height = size.y;
        const scan = radarBundle.frames[frameIdx];
        if (!scan || !scan.radials || !scan.radials.length) {
          const c2d = radarCanvas.getContext('2d');
          c2d.clearRect(0, 0, size.x, size.y);
          return;
        }
        const projectors = {
          yToLat: (py) => map.containerPointToLatLng([0, py]).lat,
          xToLon: (px) => map.containerPointToLatLng([px, 0]).lng
        };
        Nexrad().renderScanToCanvas(radarCanvas, scan, prodDef, projectors, {
          opacity: 0.84,
          showClearAir: true
        });
        const lbl = container.querySelector('#radar-frame-label');
        const cnt = container.querySelector('#radar-frame-counter');
        if (lbl) {
          lbl.textContent = `${stationId} ${radarBundle.resolvedProduct} · Scan ${UI().fmtUtcAndLocal(scan.scanTimestamp)} · VCP ${scan.vcp} (${scan.opModeLabel}) · Tilt ${scan.elevAngleDeg}°`;
        }
        if (cnt) {
          cnt.textContent = `Frame ${frameIdx + 1}/${radarBundle.frames.length}`;
        }
      };

      map.on('moveend zoomend resize', paintCurrentFrame);
      paintCurrentFrame();
      setTimeout(paintCurrentFrame, 60);

      // Gate Probe on Map Click
      map.on('click', (ev) => {
        const scan = radarBundle.frames[frameIdx];
        if (!scan) return;
        const s = Nexrad().sampleAtLatLon(scan, ev.latlng.lat, ev.latlng.lng);
        const probeEl = container.querySelector('#radar-gate-probe');
        if (!probeEl || !s) return;
        let valText = 'Below Threshold';
        if (s.value === 'RF') valText = 'Range Folded (RF)';
        else if (s.value != null) {
          if (prodDef.isCategorical && prodDef.categories && prodDef.categories[s.value]) {
            valText = prodDef.categories[s.value].label;
          } else if (typeof s.value === 'number') {
            valText = `${s.value.toFixed(2)} ${prodDef.unit}`;
          }
        }
        probeEl.innerHTML = `
          <div class="metric-box"><span class="metric-label">Probed Lat / Lon</span><span class="metric-val" style="font-size:0.95rem;">${ev.latlng.lat.toFixed(3)}, ${ev.latlng.lng.toFixed(3)}</span><span class="metric-sub">${s.inRange ? 'Inside Radar Dome' : 'Out of Range'}</span></div>
          <div class="metric-box"><span class="metric-label">Gate Value</span><span class="metric-val">${UI().esc(valText)}</span><span class="metric-sub">Raw level ${s.rawLevel || 0}</span></div>
          <div class="metric-box"><span class="metric-label">Range / Azimuth</span><span class="metric-val">${s.rangeNm} nm</span><span class="metric-sub">${s.rangeKm} km @ ${s.azDeg}°</span></div>
          <div class="metric-box"><span class="metric-label">Beam Center Alt</span><span class="metric-val">${s.beam.arlFt} ft ARL</span><span class="metric-sub">${s.beam.mslFt} ft MSL</span></div>
        `;
      });

      const chkRings = container.querySelector('#chk-radar-rings');
      if (chkRings) {
        chkRings.addEventListener('change', () => {
          showRangeRings = chkRings.checked;
          drawRings();
        });
      }
      const chkWarns = container.querySelector('#chk-radar-warns');
      if (chkWarns) {
        chkWarns.addEventListener('change', () => {
          showWarnings = chkWarns.checked;
          drawWarnings();
        });
      }

      // Animation controls
      const btnPrev = container.querySelector('#btn-radar-prev');
      const btnNext = container.querySelector('#btn-radar-next');
      const btnPlay = container.querySelector('#btn-radar-play');
      const spdSel = container.querySelector('#radar-speed-sel');

      if (btnPrev) {
        btnPrev.addEventListener('click', () => {
          if (!radarBundle.frames.length) return;
          frameIdx = (frameIdx - 1 + radarBundle.frames.length) % radarBundle.frames.length;
          paintCurrentFrame();
        });
      }
      if (btnNext) {
        btnNext.addEventListener('click', () => {
          if (!radarBundle.frames.length) return;
          frameIdx = (frameIdx + 1) % radarBundle.frames.length;
          paintCurrentFrame();
        });
      }
      const startLoop = () => {
        if (activeRadarLoopTimer) clearInterval(activeRadarLoopTimer);
        const speed = Number((spdSel && spdSel.value) || 450);
        Storage().updatePreferences({ radarAnimSpeedMs: speed });
        activeRadarLoopTimer = setInterval(() => {
          if (!radarBundle.frames.length) return;
          frameIdx = (frameIdx + 1) % radarBundle.frames.length;
          paintCurrentFrame();
        }, speed);
      };
      if (btnPlay) {
        btnPlay.addEventListener('click', () => {
          isPlaying = !isPlaying;
          btnPlay.textContent = isPlaying ? '⏸ Pause' : `▶ Loop (${radarBundle.frames.length})`;
          if (isPlaying) startLoop();
          else if (activeRadarLoopTimer) {
            clearInterval(activeRadarLoopTimer);
            activeRadarLoopTimer = null;
          }
        });
      }
      if (spdSel) {
        spdSel.addEventListener('change', () => {
          Storage().updatePreferences({ radarAnimSpeedMs: Number(spdSel.value) });
          if (isPlaying) startLoop();
        });
      }
    }

    // Station & Product selectors
    container.querySelector('#nexrad-station-sel').addEventListener('change', (e) => {
      Storage().updatePreferences({ activeRadarSite: e.target.value });
      renderNexradModule(container, ctx);
    });
    container.querySelector('#nexrad-prod-sel').addEventListener('change', (e) => {
      Storage().updatePreferences({ activeRadarProduct: e.target.value });
      renderNexradModule(container, ctx);
    });
    container.querySelector('#btn-save-radar-preset').addEventListener('click', () => {
      Storage().saveRadarPreset({
        name: `${stationId} ${prodCode}`,
        station: stationId,
        product: prodCode,
        rangeRings: true,
        warnings: true
      });
      renderNexradModule(container, ctx);
    });
    container.querySelectorAll('.radar-preset-btn').forEach((b) => {
      b.addEventListener('click', () => {
        Storage().updatePreferences({
          activeRadarSite: b.dataset.station,
          activeRadarProduct: b.dataset.prod
        });
        renderNexradModule(container, ctx);
      });
    });
  }

  // ---------------- MODULE D: Storm Analysis & Tracking ----------------
  async function renderStormTrackModule(container, ctx) {
    cleanupMapAndTimers();
    const prefs = Storage().getPreferences();
    const stationId = prefs.activeRadarSite || ctx.location.radar || 'KDTX';

    container.innerHTML = `<div class="loading-state">Decoding WSR-88D SCIT Storm Tracking Information (NST) &amp; Base Reflectivity cores for ${UI().esc(stationId)}…</div>`;

    const [nstBundle, n0bBundle, alertsBundle] = await Promise.all([
      Nexrad().fetchAndDecodeProduct(stationId, 'NST', 1).catch(() => ({ available: false, frames: [] })),
      Nexrad().fetchAndDecodeProduct(stationId, 'N0B', 1).catch(() => ({ available: false, frames: [] })),
      Sources().fetchSevereAlertsBundle(ctx.location, 'MI', false).catch(() => null)
    ]);

    const scitCells = (nstBundle.latest && nstBundle.latest.stormCells) || [];
    const algClusters = n0bBundle.latest ? Nexrad().detectReflectivityCentroids(n0bBundle.latest, 35) : [];
    const nstTextLines =
      nstBundle.latest && nstBundle.latest.alphaPages && nstBundle.latest.alphaPages.length
        ? nstBundle.latest.alphaPages.map((p) => p.join('\n')).join('\n---\n')
        : 'No convective storm cells identified by WSR-88D SCIT in the current volume scan.';

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module D · Storm Analysis &amp; Tracking</h1>
          <p class="module-subtitle">WSR-88D SCIT Storm Cell Identification &amp; Tracking (NST) + Reflectivity Core Kinematics (${UI().esc(stationId)})</p>
        </div>
        <div class="control-row">
          <span class="badge badge-official">OFFICIAL WSR-88D NST</span>
          <span class="badge badge-model">ALGORITHMIC CORE CLUSTER</span>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title">
            <span>Scientific Integrity &amp; Warning Authority Notice</span>
            <span>Active Local NWS Warnings: ${alertsBundle ? alertsBundle.localAlerts.length : 0}</span>
          </div>
          <p class="metric-sub" style="margin:0;">Automated storm cell vectors (WSR-88D SCIT and reflectivity centroids) indicate radar echo motion and intensity only. An algorithmic vortex, hail, or core signature is <strong>never</strong> confirmation of a tornado. Official NWS Tornado and Severe Thunderstorm Warnings in Module C are the sole authoritative life-safety warnings.</p>
        </section>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>WSR-88D SCIT Tracked Storm Cells (${scitCells.length})</span>${UI().authorityBadge(true, 'NEXRAD NST')}</div>
            ${
              scitCells.length === 0
                ? `<div class="empty-state">No discrete convective storm cells currently meet WSR-88D SCIT tracking thresholds on ${UI().esc(stationId)}.</div>`
                : `<div class="data-table-wrap">
                    <table class="data-table">
                      <thead><tr><th>Cell ID</th><th>Az / Range</th><th>Motion</th><th>Max dBZ</th><th>Dist to Target</th></tr></thead>
                      <tbody>
                        ${scitCells
                          .map((c) => {
                            const distMi = (Sources().haversineKm(ctx.location.lat, ctx.location.lon, c.lat, c.lon) * 0.621371).toFixed(1);
                            return `<tr>
                              <td class="mono"><strong>${UI().esc(c.id)}</strong></td>
                              <td class="mono">${c.azDeg}° / ${c.rangeNm} nm</td>
                              <td class="mono">${c.moveFromDeg != null ? `From ${c.moveFromDeg}° @ ${c.speedKt} kt` : 'NEW'}</td>
                              <td class="mono">${c.maxDbz != null ? `${c.maxDbz} dBZ` : '--'}</td>
                              <td class="mono">${distMi} mi</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>`
            }
            <div class="bulletin-pre" style="margin-top:10px;max-height:190px;">${UI().esc(nstTextLines)}</div>
          </section>

          <section class="panel">
            <div class="panel-title"><span>Algorithmic Reflectivity Cores &ge; 35 dBZ (${algClusters.length})</span>${UI().authorityBadge(false, 'EXPERIMENTAL')}</div>
            ${
              algClusters.length === 0
                ? `<div class="empty-state">No echoes &ge; 35 dBZ detected in latest ${UI().esc(stationId)} 0.5° scan (Max scan echo: ${n0bBundle.latest && n0bBundle.latest.stats.maxVal != null ? n0bBundle.latest.stats.maxVal + ' dBZ' : 'Clear Air'}).</div>`
                : `<div class="data-table-wrap">
                    <table class="data-table">
                      <thead><tr><th>Cluster</th><th>Peak</th><th>Az / Range</th><th>Classification</th></tr></thead>
                      <tbody>
                        ${algClusters
                          .map(
                            (cl) => `<tr>
                              <td class="mono">${UI().esc(cl.id)}</td>
                              <td class="mono"><strong>${cl.maxDbz} dBZ</strong></td>
                              <td class="mono">${cl.azDeg}° / ${cl.rangeNm} nm</td>
                              <td>${UI().esc(cl.classification)}</td>
                            </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>`
            }
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar([nstBundle.provenance, n0bBundle.provenance])}
    `;
  }

  // ---------------- MODULE G: GOES-19 / GOES-18 Satellite Imagery ----------------
  async function renderGoesModule(container, ctx) {
    cleanupMapAndTimers();
    const state = ctx.goesState || (ctx.goesState = { sat: 'GOES19', sector: 'cgl', band: 'GEOCOLOR' });

    const sectors = [
      { id: 'cgl', label: 'Central Great Lakes (Michigan / Flat Rock)', res: '600x600', hiRes: '1200x1200', type: 'SECTOR' },
      { id: 'CONUS', label: 'CONUS (Continental US)', res: '1250x750', hiRes: '2500x1500', type: 'CONUS' },
      { id: 'ne', label: 'Northeast US', res: '600x600', hiRes: '1200x1200', type: 'SECTOR' },
      { id: 'se', label: 'Southeast US', res: '600x600', hiRes: '1200x1200', type: 'SECTOR' },
      { id: 'sp', label: 'Southern Plains', res: '600x600', hiRes: '1200x1200', type: 'SECTOR' },
      { id: 'np', label: 'Northern Plains', res: '600x600', hiRes: '1200x1200', type: 'SECTOR' },
      { id: 'gm', label: 'Gulf of Mexico', res: '1000x1000', hiRes: '1000x1000', type: 'SECTOR' },
      { id: 'taw', label: 'Tropical Atlantic Wide', res: '900x540', hiRes: '1800x1080', type: 'SECTOR' },
      { id: 'FD', label: 'Full Disk Earth', res: '678x678', hiRes: '1808x1808', type: 'FD' }
    ];

    const bands = [
      { id: 'GEOCOLOR', label: 'GeoColor (True Color Day / Multispectral IR Night)', desc: 'True-color daytime RGB blended with nocturnal low-cloud/fog + IR cloud-top imagery.' },
      { id: '02', label: 'Band 02 · Red Visible (0.64 µm)', desc: 'Highest spatial resolution (0.5 km) daytime cloud texture, overshooting tops, and lake-effect bands.' },
      { id: '07', label: 'Band 07 · Shortwave IR (3.9 µm)', desc: 'Detects nocturnal fog/stratus, wildfire thermal hotspots, and ice vs liquid cloud phase.' },
      { id: '08', label: 'Band 08 · Upper-Level Water Vapor (6.2 µm)', desc: 'Tracks upper-tropospheric jet streaks, vorticity maxima, and tropopause folds (~300 hPa).' },
      { id: '09', label: 'Band 09 · Mid-Level Water Vapor (6.9 µm)', desc: 'Mid-tropospheric moisture & dry intrusions (~450 hPa).' },
      { id: '10', label: 'Band 10 · Lower-Level Water Vapor (7.3 µm)', desc: 'Low-to-mid level moisture gradients, downslope drying, and cap strength (~650 hPa).' },
      { id: '13', label: 'Band 13 · Clean Longwave IR Window (10.3 µm)', desc: 'Cloud-top brightness temperature minimal atmospheric water vapor absorption; primary severe anvil gauge.' },
      { id: '14', label: 'Band 14 · Longwave IR (11.2 µm)', desc: 'Standard thermal infrared cloud-top temperature monitoring.' },
      { id: 'AirMass', label: 'AirMass RGB Composite', desc: 'Differentiates polar vs tropical air masses, PV anomalies, and cyclogenesis Sting Jets.' },
      { id: 'Sandwich', label: 'Vis/IR Sandwich RGB', desc: 'Combines 0.5 km visible cloud-top texture with Clean IR cold anvil temperatures for severe storms.' }
    ];

    const secObj = sectors.find((s) => s.id === state.sector) || sectors[0];
    const bandObj = bands.find((b) => b.id === state.band) || bands[0];
    const pathPart = secObj.type === 'SECTOR' ? `ABI/SECTOR/${secObj.id}` : `ABI/${secObj.type}`;
    const cacheBust = Math.floor(Date.now() / 300000); // 5-min NOAA STAR cadence
    const imgUrl = `https://cdn.star.nesdis.noaa.gov/${state.sat}/${pathPart}/${state.band}/${secObj.res}.jpg?t=${cacheBust}`;
    const hiResUrl = `https://cdn.star.nesdis.noaa.gov/${state.sat}/${pathPart}/${state.band}/latest.jpg`;

    const prov = global.AtmosphereHTTP.buildProvenance('NOAA_GOES', {
      url: imgUrl,
      ttlSec: 300
    });

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module G · GOES-19 &amp; GOES-18 Satellite Laboratory</h1>
          <p class="module-subtitle">Live NOAA NESDIS STAR Advanced Baseline Imager (ABI) multispectral sectors &amp; RGB composites</p>
        </div>
        ${UI().authorityBadge(true, 'NOAA NESDIS STAR')}
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="control-row">
            <label>Spacecraft:
              <select id="goes-sat-sel">
                <option value="GOES19" ${state.sat === 'GOES19' ? 'selected' : ''}>GOES-19 (GOES-East · 75.2°W Operational)</option>
                <option value="GOES18" ${state.sat === 'GOES18' ? 'selected' : ''}>GOES-18 (GOES-West · 137.0°W Operational)</option>
              </select>
            </label>
            <label>Sector:
              <select id="goes-sec-sel">
                ${sectors.map((s) => `<option value="${UI().esc(s.id)}" ${s.id === state.sector ? 'selected' : ''}>${UI().esc(s.label)}</option>`).join('')}
              </select>
            </label>
            <label>Spectral Band:
              <select id="goes-band-sel">
                ${bands.map((b) => `<option value="${UI().esc(b.id)}" ${b.id === state.band ? 'selected' : ''}>${UI().esc(b.label)}</option>`).join('')}
              </select>
            </label>
          </div>
          <p class="metric-sub" style="margin:8px 0 0;"><strong>Band Physics:</strong> ${UI().esc(bandObj.desc)}</p>
        </section>

        <section class="panel" style="text-align:center;">
          <div class="panel-title">
            <span>${UI().esc(state.sat)} · ${UI().esc(secObj.label)} · ${UI().esc(bandObj.label)}</span>
            <a href="${UI().esc(hiResUrl)}" target="_blank" rel="noopener" class="mono" style="color:var(--accent);">Full-Resolution Frame ↗</a>
          </div>
          <div id="goes-img-status" class="metric-sub" style="margin-bottom:6px;">Loading live NOAA NESDIS STAR frame…</div>
          <img id="goes-live-img" src="${UI().esc(imgUrl)}" alt="Live NOAA GOES ABI Satellite Frame" style="max-width:100%;max-height:560px;border-radius:8px;border:1px solid var(--border-strong);background:#04070d;" />
        </section>
      </div>

      ${UI().renderProvenanceBar(prov)}
    `;

    const imgEl = container.querySelector('#goes-live-img');
    const stEl = container.querySelector('#goes-img-status');
    imgEl.addEventListener('load', () => {
      stEl.textContent = `Live frame loaded (${imgEl.naturalWidth}×${imgEl.naturalHeight} px · 5-minute NESDIS STAR cadence)`;
    });
    imgEl.addEventListener('error', () => {
      stEl.textContent = `This sector/band combination is not published for ${state.sat} (try GOES-19 for Eastern/Central US or Full Disk for GOES-18).`;
    });

    container.querySelector('#goes-sat-sel').addEventListener('change', (e) => {
      state.sat = e.target.value;
      if (state.sat === 'GOES18' && state.sector === 'cgl') state.sector = 'CONUS';
      renderGoesModule(container, ctx);
    });
    container.querySelector('#goes-sec-sel').addEventListener('change', (e) => {
      state.sector = e.target.value;
      renderGoesModule(container, ctx);
    });
    container.querySelector('#goes-band-sel').addEventListener('change', (e) => {
      state.band = e.target.value;
      renderGoesModule(container, ctx);
    });
  }

  // ---------------- MODULE H: Lightning Monitoring ----------------
  async function renderLightningModule(container, ctx) {
    cleanupMapAndTimers();
    const loc = ctx.location;
    container.innerHTML = `<div class="loading-state">Loading NOAA GOES-19 Geostationary Lightning Mapper (GLM) Flash Extent Density &amp; NWS Thunder Grids…</div>`;

    const nws = await Sources().fetchNwsLocationBundle(loc, ctx.forceRefresh);
    const sector = loc.lon > -100 && loc.lat > 36 && loc.lon < -75 ? 'SECTOR/cgl' : 'CONUS';
    const dim = sector === 'CONUS' ? '1250x750' : '600x600';
    const glmUrl = `https://cdn.star.nesdis.noaa.gov/GOES19/GLM/${sector}/EXTENT3/${dim}.jpg?t=${Math.floor(Date.now() / 180000)}`;
    const glmProv = global.AtmosphereHTTP.buildProvenance('GOES_GLM', {
      url: glmUrl,
      ttlSec: 180,
      uncertainty: 'GOES-19 GLM measures total optical flash extent (in-cloud + cloud-to-ground) at ~8 km nadir resolution; it is not a commercial pinpoint CG ground-stroke detector.'
    });

    const maxThunder = (nws.gridDiagnostics && nws.gridDiagnostics.maxThunderProbPct) || 0;
    const lal = nws.gridDiagnostics && nws.gridDiagnostics.maxLightningLevel;

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module H · Lightning Monitoring Workstation</h1>
          <p class="module-subtitle">NOAA GOES-19 Geostationary Lightning Mapper (GLM EXTENT3) + NWS Thunderstorm Probability &amp; Acoustic Range Tool</p>
        </div>
        ${UI().authorityBadge(true, 'NOAA GOES-19 GLM')}
      </div>

      <div class="stack-md">
        <div class="grid-3">
          <div class="metric-box">
            <span class="metric-label">NWS 12h Thunder Prob</span>
            <span class="metric-val">${maxThunder}%</span>
            <span class="metric-sub">${UI().esc(loc.name)} Gridpoint</span>
          </div>
          <div class="metric-box">
            <span class="metric-label">Lightning Activity Level</span>
            <span class="metric-val">${lal != null ? `LAL ${lal}` : 'LAL 1 (None)'}</span>
            <span class="metric-sub">NWS Fire/Convective Grid</span>
          </div>
          <div class="metric-box">
            <span class="metric-label">Safety Threshold</span>
            <span class="metric-val">${Storage().getPreferences().notificationRules.lightningProximityMiles} mi</span>
            <span class="metric-sub">30-Min All-Clear Rule</span>
          </div>
        </div>

        <div class="grid-2">
          <section class="panel" style="text-align:center;">
            <div class="panel-title"><span>GOES-19 GLM Flash Extent Density (${UI().esc(sector)})</span><span class="mono">5-Min Composite</span></div>
            <img src="${UI().esc(glmUrl)}" alt="GOES-19 GLM Flash Extent Density" style="max-width:100%;max-height:420px;border-radius:8px;border:1px solid var(--border-strong);" />
          </section>

          <section class="panel">
            <div class="panel-title"><span>Flash-to-Bang Acoustic Distance &amp; Shelter Calculator</span></div>
            <p class="metric-sub">Measure seconds elapsed between visible lightning flash and thunder arrival (speed of sound adjusted for current ambient temperature ${UI().fmtTempFromF(nws.currentObs && nws.currentObs.tempF)}).</p>
            <div class="control-row" style="margin-top:10px;">
              <input type="number" id="ltg-sec-input" value="15" min="0" max="120" step="0.5" style="width:110px;" />
              <span>seconds</span>
              <button class="btn btn-primary" id="btn-calc-ltg" type="button">Calculate Distance</button>
            </div>
            <div id="ltg-calc-out" class="bulletin-pre" style="margin-top:10px;">15.0 sec ≈ 3.16 miles (5.08 km) — DANGER: Within 6-mile lightning strike radius. Seek enclosed building or hard-topped vehicle immediately.</div>
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar([glmProv, nws.provenance])}
    `;

    const calcBtn = container.querySelector('#btn-calc-ltg');
    const secIn = container.querySelector('#ltg-sec-input');
    const outEl = container.querySelector('#ltg-calc-out');
    const updateCalc = () => {
      const s = Math.max(0, parseFloat(secIn.value) || 0);
      const tC = (nws.currentObs && nws.currentObs.tempC != null) ? nws.currentObs.tempC : 15;
      const speedMps = 331.3 + 0.606 * tC;
      const distKm = (s * speedMps) / 1000.0;
      const distMi = distKm * 0.621371;
      const risk =
        distMi <= 6
          ? 'IMMEDIATE DANGER (<6 mi): Seek substantial shelter immediately; wait 30 minutes after last thunder.'
          : distMi <= 12
          ? 'CAUTION (6–12 mi): Storm within striking reach (bolts from the blue can travel 10–15 miles).'
          : 'DISTANT (>12 mi): Monitor storm approach vector on NEXRAD Lab.';
      outEl.textContent = `${s.toFixed(1)} sec @ c=${speedMps.toFixed(1)} m/s -> ${distMi.toFixed(2)} miles (${distKm.toFixed(2)} km)\n${risk}`;
    };
    calcBtn.addEventListener('click', updateCalc);
  }

  // ---------------- MODULE R: Interactive GIS & Weather Mapping ----------------
  async function renderGisModule(container, ctx) {
    cleanupMapAndTimers();
    const loc = ctx.location;
    container.innerHTML = `<div class="loading-state">Initializing multi-layer GIS workstation (NOAA MRMS WMS, RainViewer Global Radar, NWS Warning Polygons, SPC Outlooks, USGS Quakes &amp; NIFC Wildfires)…</div>`;

    const [rv, alerts, spc, quakes, fires] = await Promise.all([
      Sources().fetchRainViewerTimeline(false).catch(() => null),
      Sources().fetchSevereAlertsBundle(loc, 'MI', false).catch(() => null),
      Sources().fetchSpcOutlooks(loc, false).catch(() => null),
      Sources().fetchEarthquakesBundle(loc, 3.0, 7, false).catch(() => null),
      Sources().fetchWildfireBundle(loc, false).catch(() => null)
    ]);

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module R · Interactive GIS &amp; Weather Mapping</h1>
          <p class="module-subtitle">Multi-layer meteorological &amp; geophysical GIS workstation centered on ${UI().esc(loc.name)}</p>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="control-row">
            <label>Base Map:
              <select id="gis-base-sel">
                <option value="dark">Dark Workstation</option>
                <option value="osm">Street / Topographic</option>
              </select>
            </label>
            <label>NOAA MRMS / Radar Layer:
              <select id="gis-radar-layer">
                <option value="mrms_bref">NOAA OpenGeo CONUS Base Reflectivity (WMS)</option>
                <option value="mrms_cref">NOAA OpenGeo CONUS Composite Reflectivity (WMS)</option>
                <option value="mrms_ptyp">NOAA MRMS Precipitation Type (Rain/Snow/Ice)</option>
                <option value="mrms_eet">NOAA MRMS Echo Tops (18 dBZ)</option>
                <option value="rainviewer">RainViewer Global Composite Radar</option>
                <option value="iem_n0q">IEM NEXRAD N0Q Composite Tiles</option>
                <option value="none">None</option>
              </select>
            </label>
            <label><input type="checkbox" id="gis-chk-alerts" checked /> NWS Warnings (${alerts ? alerts.stateAlerts.length : 0})</label>
            <label><input type="checkbox" id="gis-chk-spc" checked /> SPC Day 1 Outlook</label>
            <label><input type="checkbox" id="gis-chk-quakes" checked /> USGS Quakes (${quakes ? quakes.events.length : 0})</label>
            <label><input type="checkbox" id="gis-chk-fires" /> Wildfires (${fires ? fires.usFires.length : 0})</label>
          </div>
        </section>

        <section class="panel">
          <div id="gis-map-canvas" class="map-viewport" style="height:490px;"></div>
        </section>
      </div>

      ${UI().renderProvenanceBar([
        global.AtmosphereHTTP.buildProvenance('NOAA_OPENGEO', { url: 'https://opengeo.ncep.noaa.gov/geoserver/ows' }),
        rv && rv.provenance,
        alerts && alerts.provenance,
        spc && spc.provenance,
        quakes && quakes.provenance
      ])}
    `;

    const mapEl = container.querySelector('#gis-map-canvas');
    if (mapEl && global.L) {
      const L = global.L;
      const map = L.map(mapEl, { center: [loc.lat, loc.lon], zoom: 6 });
      activeLeafletMap = map;

      const baseDark = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 16,
        attribution: '&copy; OSM &copy; CARTO'
      }).addTo(map);
      const baseOsm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 16,
        attribution: '&copy; OpenStreetMap'
      });

      let activeWeatherOverlay = null;
      const setWeatherOverlay = (mode) => {
        if (activeWeatherOverlay) {
          map.removeLayer(activeWeatherOverlay);
          activeWeatherOverlay = null;
        }
        if (mode === 'none') return;
        if (mode.startsWith('mrms_')) {
          const layerMap = {
            mrms_bref: 'conus:conus_bref_qcd',
            mrms_cref: 'conus:conus_cref_qcd',
            mrms_ptyp: 'conus:conus_pcpn_typ',
            mrms_eet: 'conus:conus_neet_v18'
          };
          activeWeatherOverlay = L.tileLayer.wms('https://opengeo.ncep.noaa.gov/geoserver/ows?', {
            layers: layerMap[mode],
            format: 'image/png',
            transparent: true,
            opacity: 0.72,
            attribution: 'NOAA/NCEP GeoServer'
          }).addTo(map);
        } else if (mode === 'rainviewer' && rv && rv.past.length) {
          const latestFrame = rv.past[rv.past.length - 1];
          activeWeatherOverlay = L.tileLayer(`${rv.host}${latestFrame.path}/256/{z}/{x}/{y}/2/1_1.png`, {
            opacity: 0.75,
            attribution: 'RainViewer'
          }).addTo(map);
        } else if (mode === 'iem_n0q') {
          activeWeatherOverlay = L.tileLayer(
            'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png',
            { opacity: 0.75, attribution: 'IEM NEXRAD' }
          ).addTo(map);
        }
      };
      setWeatherOverlay('mrms_bref');

      const alertsGrp = L.layerGroup().addTo(map);
      const spcGrp = L.layerGroup().addTo(map);
      const quakesGrp = L.layerGroup().addTo(map);
      const firesGrp = L.layerGroup();

      if (alerts && alerts.stateAlerts) {
        alerts.stateAlerts.forEach((al) => {
          if (al.geometry) {
            L.geoJSON(al.geometry, {
              style: { color: '#ef4444', weight: 2, fillOpacity: 0.2 }
            })
              .bindPopup(`<strong>${UI().esc(al.event)}</strong><br/>${UI().esc(al.areaDesc)}`)
              .addTo(alertsGrp);
          }
        });
      }
      if (spc && spc.day1GeoJson) {
        L.geoJSON(spc.day1GeoJson, {
          style: (f) => ({
            color: (f.properties && f.properties.stroke) || '#22c55e',
            fillColor: (f.properties && f.properties.fill) || '#22c55e',
            weight: 1.5,
            fillOpacity: 0.16
          })
        })
          .bindPopup((l) => `SPC Day 1: ${(l.feature.properties && l.feature.properties.LABEL2) || 'Outlook'}`)
          .addTo(spcGrp);
      }
      if (quakes && quakes.events) {
        quakes.events.slice(0, 50).forEach((q) => {
          L.circleMarker([q.lat, q.lon], {
            radius: Math.max(4, q.mag * 1.8),
            color: '#fbbf24',
            fillColor: '#f59e0b',
            fillOpacity: 0.7,
            weight: 1
          })
            .bindPopup(`<strong>M${q.mag}</strong> · ${UI().esc(q.place)}<br/>Depth ${q.depthKm} km`)
            .addTo(quakesGrp);
        });
      }
      if (fires && fires.usFires) {
        fires.usFires.forEach((f) => {
          if (f.lat != null && f.lon != null) {
            L.circleMarker([f.lat, f.lon], {
              radius: 5,
              color: '#fb7185',
              fillColor: '#e11d48',
              fillOpacity: 0.8
            })
              .bindPopup(`<strong>${UI().esc(f.name)} (${UI().esc(f.state)})</strong><br/>${f.acres.toLocaleString()} acres`)
              .addTo(firesGrp);
          }
        });
      }

      L.circleMarker([loc.lat, loc.lon], {
        radius: 6,
        color: '#38bdf8',
        fillColor: '#0284c7',
        fillOpacity: 1
      })
        .bindPopup(`<strong>${UI().esc(loc.name)}</strong>`)
        .addTo(map);

      container.querySelector('#gis-base-sel').addEventListener('change', (e) => {
        if (e.target.value === 'osm') {
          map.removeLayer(baseDark);
          baseOsm.addTo(map);
        } else {
          map.removeLayer(baseOsm);
          baseDark.addTo(map);
        }
      });
      container.querySelector('#gis-radar-layer').addEventListener('change', (e) => setWeatherOverlay(e.target.value));
      container.querySelector('#gis-chk-alerts').addEventListener('change', (e) =>
        e.target.checked ? alertsGrp.addTo(map) : map.removeLayer(alertsGrp)
      );
      container.querySelector('#gis-chk-spc').addEventListener('change', (e) =>
        e.target.checked ? spcGrp.addTo(map) : map.removeLayer(spcGrp)
      );
      container.querySelector('#gis-chk-quakes').addEventListener('change', (e) =>
        e.target.checked ? quakesGrp.addTo(map) : map.removeLayer(quakesGrp)
      );
      container.querySelector('#gis-chk-fires').addEventListener('change', (e) =>
        e.target.checked ? firesGrp.addTo(map) : map.removeLayer(firesGrp)
      );
    }
  }

  global.AtmosphereModulesRadar = {
    nexrad: renderNexradModule,
    stormtrack: renderStormTrackModule,
    goes: renderGoesModule,
    lightning: renderLightningModule,
    gis: renderGisModule,
    cleanupMapAndTimers
  };
})(typeof window !== 'undefined' ? window : globalThis);
