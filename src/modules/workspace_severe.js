/* ============================================================================
 * ATMOSPHERE ULTIMATE — Workspace 3: SEVERE & SAFETY
 * Modules: C (Severe Weather & Flat Rock/Downriver Monitor), I (Storm Spotter),
 *          Q (NOAA Weather Radio Center), S (Notifications), AB (Preparedness)
 * ============================================================================ */

(function (global) {
  'use strict';

  const UI = () => global.AtmosphereUI;
  const Storage = () => global.AtmosphereStorage;
  const Sources = () => global.AtmosphereSources;

  let severeLeafletMap = null;

  function cleanupSevereMap() {
    if (severeLeafletMap) {
      try { severeLeafletMap.remove(); } catch (_) {}
      severeLeafletMap = null;
    }
  }

  // ---------------- MODULE C: Severe Weather Monitoring ----------------
  async function renderAlertsModule(container, ctx) {
    cleanupSevereMap();
    const loc = ctx.location;
    const stState = ctx.severeFilterState || (ctx.severeFilterState = { stateCode: 'MI', category: 'ALL' });

    container.innerHTML = `<div class="loading-state">Polling official NWS CAP/GeoJSON warnings (Flat Rock / Downriver MI &amp; ${UI().esc(stState.stateCode)}), SPC Day 1–3 Convective Outlooks, and WFO DTX Hazardous Weather Outlook…</div>`;

    const [alerts, spc, hwo] = await Promise.all([
      Sources().fetchSevereAlertsBundle(loc, stState.stateCode, ctx.forceRefresh),
      Sources().fetchSpcOutlooks(loc, ctx.forceRefresh),
      Sources().fetchWfoProduct(loc.wfo || 'DTX', 'HWO', false).catch(() => null)
    ]);

    const matchCategory = (al) => {
      if (stState.category === 'ALL') return true;
      const ev = (al.event || '').toLowerCase();
      if (stState.category === 'TOR') return ev.includes('tornado');
      if (stState.category === 'SVR') return ev.includes('severe thunderstorm') || ev.includes('special weather');
      if (stState.category === 'FFW') return ev.includes('flash flood');
      if (stState.category === 'FLD') return ev.includes('flood');
      if (stState.category === 'WIN') return /winter|blizzard|ice|snow|freeze|wind chill|frost/.test(ev);
      return true;
    };

    const filteredAlerts = (alerts.stateAlerts || []).filter(matchCategory);
    const history = Storage().getVault().alertsHistory || [];

    const states = ['MI', 'OH', 'IN', 'IL', 'WI', 'MN', 'IA', 'MO', 'OK', 'KS', 'TX', 'AL', 'FL', 'GA', 'NC', 'NY', 'PA', 'CO', 'CA', 'WA'];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module C · Severe Weather Monitoring Center</h1>
          <p class="module-subtitle">Authoritative NWS Watch/Warning Polygons, Flat Rock / Downriver Michigan Watch Desk &amp; SPC Convective Outlooks</p>
        </div>
        <div class="control-row">
          <span class="badge badge-official">OFFICIAL NWS CAP ALERTS</span>
          <span class="badge badge-model">SPC CONVECTIVE OUTLOOK</span>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel" style="border-color: ${alerts.downriverAlerts.length ? 'var(--sev-tornado)' : 'var(--border-strong)'};">
          <div class="panel-title">
            <span>Dedicated Local Desk · Flat Rock &amp; Downriver Michigan (KDTX / WFO DTX)</span>
            <span class="badge ${alerts.downriverAlerts.length ? 'badge-alert' : 'badge-official'}">
              ${alerts.downriverAlerts.length ? `${alerts.downriverAlerts.length} ACTIVE OFFICIAL ALERT(S)` : '0 ACTIVE WARNINGS · ALL CLEAR'}
            </span>
          </div>
          <div class="grid-metrics">
            <div class="metric-box"><span class="metric-label">Primary Zone</span><span class="metric-val" style="font-size:0.95rem;">Wayne / Monroe MI</span><span class="metric-sub">SAME 026163 / 026115</span></div>
            <div class="metric-box"><span class="metric-label">Radar / Office</span><span class="metric-val" style="font-size:0.95rem;">KDTX · WFO DTX</span><span class="metric-sub">Detroit / Pontiac, MI</span></div>
            <div class="metric-box"><span class="metric-label">SPC Day 1 (Flat Rock)</span><span class="metric-val" style="font-size:0.92rem;">${UI().esc(spc.downriverDay1Risk.code)}</span><span class="metric-sub">${UI().esc(spc.downriverDay1Risk.label)}</span></div>
            <div class="metric-box"><span class="metric-label">Active Target (${UI().esc(loc.name)})</span><span class="metric-val" style="font-size:0.95rem;">${alerts.localAlerts.length} Alert(s)</span><span class="metric-sub">SPC D1: ${UI().esc(spc.localDay1Risk.code)} · D2: ${UI().esc(spc.localDay2Risk.code)} · D3: ${UI().esc(spc.localDay3Risk.code)}</span></div>
          </div>
        </section>

        <section class="panel">
          <div class="control-row" style="justify-content:space-between;">
            <div class="control-row">
              <label>Monitor State:
                <select id="sev-state-sel">
                  ${states.map((s) => `<option value="${s}" ${s === stState.stateCode ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
              </label>
              <label>Hazard Filter:
                <select id="sev-cat-sel">
                  <option value="ALL" ${stState.category === 'ALL' ? 'selected' : ''}>All Active Alerts (${alerts.stateAlerts.length})</option>
                  <option value="TOR" ${stState.category === 'TOR' ? 'selected' : ''}>Tornado Warnings / Watches</option>
                  <option value="SVR" ${stState.category === 'SVR' ? 'selected' : ''}>Severe Thunderstorm</option>
                  <option value="FFW" ${stState.category === 'FFW' ? 'selected' : ''}>Flash Flood Warnings</option>
                  <option value="FLD" ${stState.category === 'FLD' ? 'selected' : ''}>Flood Watches &amp; Warnings</option>
                  <option value="WIN" ${stState.category === 'WIN' ? 'selected' : ''}>Winter Weather Alerts</option>
                </select>
              </label>
            </div>
            <span class="mono">Showing ${filteredAlerts.length} official bulletin(s)</span>
          </div>
        </section>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>Warning Polygons &amp; SPC Day 1 Risk Map</span></div>
            <div id="severe-map" class="map-viewport" style="height:360px;"></div>
          </section>

          <section class="panel">
            <div class="panel-title"><span>Active Official NWS Bulletins (${UI().esc(stState.stateCode)})</span>${UI().authorityBadge(true, 'AUTHORITATIVE')}</div>
            ${
              filteredAlerts.length === 0
                ? `<div class="empty-state">No active official NWS alerts match filter <strong>${UI().esc(stState.category)}</strong> in <strong>${UI().esc(stState.stateCode)}</strong> right now.</div>`
                : `<div class="stack-md" style="max-height:360px;overflow-y:auto;">
                    ${filteredAlerts
                      .map(
                        (al) => `<article class="metric-box" style="border-left:3px solid ${/tornado|extreme/i.test(al.event + al.severity) ? 'var(--sev-tornado)' : 'var(--sev-warning)'};">
                          <div style="display:flex;justify-content:space-between;gap:6px;">
                            <strong>${UI().esc(al.event)}</strong>
                            <span class="badge badge-alert">${UI().esc(al.severity)}</span>
                          </div>
                          <div class="metric-sub"><strong>Office:</strong> ${UI().esc(al.senderName)} · <strong>Expires:</strong> ${UI().esc(UI().fmtUtcAndLocal(al.expires))}</div>
                          <div class="metric-sub"><strong>Areas:</strong> ${UI().esc(al.areaDesc)}</div>
                          ${al.vtec ? `<div class="mono" style="font-size:0.66rem;color:var(--accent);">VTEC: ${UI().esc(al.vtec)}</div>` : ''}
                          <details style="margin-top:4px;font-size:0.74rem;">
                            <summary style="cursor:pointer;color:var(--accent);">Official Bulletin &amp; Safety Instructions</summary>
                            <pre class="bulletin-pre" style="margin-top:6px;max-height:180px;">${UI().esc(al.description)}\n\nACTION: ${UI().esc(al.instruction || 'Monitor local media and NOAA Weather Radio.')}</pre>
                          </details>
                        </article>`
                      )
                      .join('')}
                  </div>`
            }
          </section>
        </div>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>WFO ${UI().esc(loc.wfo || 'DTX')} Hazardous Weather Outlook (HWO)</span>${UI().authorityBadge(true, 'NWS HWO')}</div>
            <div class="bulletin-pre" style="max-height:240px;">${UI().esc((hwo && hwo.productText) || 'Hazardous Weather Outlook unavailable.')}</div>
          </section>

          <section class="panel">
            <div class="panel-title"><span>Persisted Alert History Archive (${history.length})</span></div>
            ${
              history.length === 0
                ? `<div class="empty-state">Official NWS alerts encountered during workstation monitoring are automatically archived here.</div>`
                : `<div class="data-table-wrap" style="max-height:240px;overflow-y:auto;">
                    <table class="data-table">
                      <thead><tr><th>Event</th><th>Office</th><th>Expires</th></tr></thead>
                      <tbody>
                        ${history
                          .slice(0, 20)
                          .map(
                            (h) => `<tr>
                              <td><strong>${UI().esc(h.event)}</strong><div class="metric-sub">${UI().esc((h.areaDesc || '').slice(0, 50))}</div></td>
                              <td>${UI().esc(h.senderName || '')}</td>
                              <td class="mono">${UI().esc(UI().fmtUtcAndLocal(h.expires))}</td>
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

      ${UI().renderProvenanceBar([alerts.provenance, spc.provenance, hwo && hwo.provenance])}
    `;

    const mapEl = container.querySelector('#severe-map');
    if (mapEl && global.L) {
      const L = global.L;
      const map = L.map(mapEl, { center: [loc.lat, loc.lon], zoom: 6 });
      severeLeafletMap = map;
      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 14,
        attribution: '&copy; OSM &copy; CARTO'
      }).addTo(map);

      if (spc.day1GeoJson) {
        L.geoJSON(spc.day1GeoJson, {
          style: (f) => ({
            color: (f.properties && f.properties.stroke) || '#22c55e',
            fillColor: (f.properties && f.properties.fill) || '#22c55e',
            weight: 1.5,
            fillOpacity: 0.15
          })
        }).addTo(map);
      }
      filteredAlerts.forEach((al) => {
        if (al.geometry) {
          L.geoJSON(al.geometry, {
            style: { color: '#ef4444', weight: 2.2, fillOpacity: 0.25 }
          })
            .bindPopup(`<strong>${UI().esc(al.event)}</strong><br/>${UI().esc(al.headline)}`)
            .addTo(map);
        }
      });
      L.circleMarker([42.0964, -83.2888], { radius: 6, color: '#38bdf8', fillColor: '#0284c7', fillOpacity: 1 })
        .bindPopup('Flat Rock, MI (Downriver Watch Desk)')
        .addTo(map);
    }

    container.querySelector('#sev-state-sel').addEventListener('change', (e) => {
      stState.stateCode = e.target.value;
      renderAlertsModule(container, ctx);
    });
    container.querySelector('#sev-cat-sel').addEventListener('change', (e) => {
      stState.category = e.target.value;
      renderAlertsModule(container, ctx);
    });
  }

  // ---------------- MODULE I: Storm Spotter Workstation ----------------
  async function renderSpotterModule(container, ctx) {
    cleanupSevereMap();
    const loc = ctx.location;
    const reports = Storage().getVault().spotterReports || [];
    const stations = global.AtmosphereConfig.NEXRAD_STATIONS;
    const rad = stations.find((s) => s.id === (loc.radar || 'KDTX')) || stations[0];
    const polar = global.AtmosphereNexrad.latLonToPolar(rad.lat, rad.lon, loc.lat, loc.lon);
    const beam = global.AtmosphereNexrad.computeBeamHeight(polar.rangeKm, 0.5, rad.elevFt * 0.3048);

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module I · SKYWARN Storm Spotter Workstation</h1>
          <p class="module-subtitle">Field observation logger, ${UI().esc(rad.id)} 0.5° beam elevation awareness &amp; NWS Local Storm Report (LSR) formatter</p>
        </div>
        <button class="btn" id="btn-spotter-gps" type="button">Acquire Opt-In GPS Fix</button>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>Spotter Radar Horizon Awareness (${UI().esc(rad.id)} → ${UI().esc(loc.name)})</span></div>
          <div class="grid-metrics">
            <div class="metric-box"><span class="metric-label">Distance to ${UI().esc(rad.id)}</span><span class="metric-val">${(polar.rangeKm / 1.852).toFixed(1)} nm</span><span class="metric-sub">${polar.rangeKm.toFixed(1)} km @ ${polar.azDeg.toFixed(0)}°</span></div>
            <div class="metric-box"><span class="metric-label">0.5° Beam Center</span><span class="metric-val">${beam.arlFt} ft ARL</span><span class="metric-sub">${beam.mslFt} ft MSL</span></div>
            <div class="metric-box"><span class="metric-label">Sub-Beam Blind Zone</span><span class="metric-val">0–${beam.arlFt} ft</span><span class="metric-sub">Visual ground truth critical</span></div>
            <div class="metric-box"><span class="metric-label">Target WFO</span><span class="metric-val">NWS ${UI().esc(loc.wfo || 'DTX')}</span><span class="metric-sub">SKYWARN Reporting Office</span></div>
          </div>
        </section>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>Log Field Weather Observation</span></div>
            <form id="spotter-form" class="stack-md">
              <div class="control-row">
                <select id="spot-type" required>
                  <option value="Tornado">Tornado (On Ground)</option>
                  <option value="Funnel Cloud">Funnel Cloud (Aloft)</option>
                  <option value="Rotating Wall Cloud">Rotating Wall Cloud</option>
                  <option value="Hail">Hail (Specify Diameter in inches)</option>
                  <option value="Thunderstorm Wind Gust">Severe Wind Gust (&ge;58 mph) / Damage</option>
                  <option value="Flash Flood">Flash Flooding / Roadway Submersion</option>
                  <option value="Heavy Snow">Heavy Snow / Blizzard Measurement</option>
                  <option value="Freezing Rain">Freezing Rain / Ice Accretion</option>
                </select>
                <input type="text" id="spot-mag" placeholder="Magnitude (e.g. 1.75 in / 64 mph)" />
              </div>
              <div class="control-row">
                <input type="number" id="spot-lat" step="0.0001" value="${loc.lat.toFixed(4)}" required style="width:130px;" />
                <input type="number" id="spot-lon" step="0.0001" value="${loc.lon.toFixed(4)}" required style="width:130px;" />
                <input type="text" id="spot-place" value="${UI().esc(loc.name)}" placeholder="Location Reference" style="flex:1;" />
              </div>
              <textarea id="spot-notes" rows="3" placeholder="Structural/tree damage notes, storm motion, cloud base rotation, visibility…"></textarea>
              <div class="control-row">
                <button class="btn btn-primary" type="submit">Save to Local Spotter Log</button>
                <button class="btn" id="btn-export-lsr" type="button">Export Spotter Log (JSON/LSR)</button>
              </div>
            </form>
          </section>

          <section class="panel">
            <div class="panel-title"><span>NWS Hail Diameter &amp; Wind Damage Quick Reference</span></div>
            <div class="data-table-wrap">
              <table class="data-table">
                <thead><tr><th>Hail Diameter</th><th>Object Reference</th><th>Threshold</th></tr></thead>
                <tbody>
                  <tr><td class="mono">0.75 in</td><td>Penny</td><td>Sub-severe</td></tr>
                  <tr><td class="mono"><strong>1.00 in</strong></td><td><strong>Quarter</strong></td><td><strong>NWS Severe Criteria</strong></td></tr>
                  <tr><td class="mono">1.75 in</td><td>Golf Ball</td><td>Significant Hail</td></tr>
                  <tr><td class="mono">2.00 in</td><td>Hen Egg</td><td>Significant Hail (SIG)</td></tr>
                  <tr><td class="mono">2.75 in</td><td>Baseball</td><td>Destructive Warning Tag</td></tr>
                  <tr><td class="mono">4.00 in</td><td>Softball</td><td>Extreme Updraft (&gt;110 mph)</td></tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section class="panel">
          <div class="panel-title"><span>Logged Field Spotter Reports (${reports.length})</span></div>
          ${
            reports.length === 0
              ? `<div class="empty-state">No local spotter reports logged yet. Reports remain 100% private on-device until you explicitly export or share them.</div>`
              : `<div class="data-table-wrap">
                  <table class="data-table">
                    <thead><tr><th>Time (UTC)</th><th>Event</th><th>Magnitude</th><th>Coordinates / Site</th><th>Notes</th><th></th></tr></thead>
                    <tbody>
                      ${reports
                        .map(
                          (r) => `<tr>
                            <td class="mono">${UI().esc(UI().fmtUtcAndLocal(r.createdAt))}</td>
                            <td><strong>${UI().esc(r.eventType)}</strong></td>
                            <td class="mono">${UI().esc(r.magnitude || '—')}</td>
                            <td class="mono">${UI().esc(r.place)} (${Number(r.lat).toFixed(3)}, ${Number(r.lon).toFixed(3)})</td>
                            <td>${UI().esc(r.notes || '')}</td>
                            <td><button class="btn btn-danger btn-del-spot" data-id="${UI().esc(r.id)}" type="button">×</button></td>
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

    container.querySelector('#spotter-form').addEventListener('submit', (e) => {
      e.preventDefault();
      Storage().addSpotterReport({
        eventType: container.querySelector('#spot-type').value,
        magnitude: container.querySelector('#spot-mag').value.trim(),
        lat: parseFloat(container.querySelector('#spot-lat').value),
        lon: parseFloat(container.querySelector('#spot-lon').value),
        place: container.querySelector('#spot-place').value.trim(),
        notes: container.querySelector('#spot-notes').value.trim()
      });
      renderSpotterModule(container, ctx);
    });

    container.querySelectorAll('.btn-del-spot').forEach((b) => {
      b.addEventListener('click', () => {
        Storage().deleteSpotterReport(b.dataset.id);
        renderSpotterModule(container, ctx);
      });
    });

    container.querySelector('#btn-spotter-gps').addEventListener('click', () => {
      ctx.requestOptInGps((coords) => {
        container.querySelector('#spot-lat').value = coords.lat.toFixed(4);
        container.querySelector('#spot-lon').value = coords.lon.toFixed(4);
      });
    });

    container.querySelector('#btn-export-lsr').addEventListener('click', () => {
      ctx.exportFile('atmosphere-spotter-reports.json', JSON.stringify(Storage().getVault().spotterReports, null, 2));
    });
  }

  // ---------------- MODULE Q: NOAA Weather Radio Reference Center ----------------
  async function renderNwrModule(container) {
    cleanupSevereMap();
    const stations = global.AtmosphereConfig.NOAA_WEATHER_RADIO_STATIONS;

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module Q · NOAA Weather Radio (NWR) &amp; SAME/VTEC Center</h1>
          <p class="module-subtitle">Official VHF Public Alert Frequencies (162.400–162.550 MHz), Downriver Michigan SAME FIPS Codes &amp; VTEC Decoder</p>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>All-Hazards VHF Channel Allocation Plan</span></div>
          <div class="grid-metrics">
            ${[
              ['WX1', '162.550 MHz', 'KEC63 Detroit Primary'],
              ['WX2', '162.400 MHz', 'WXM40 Lansing / Onondaga'],
              ['WX3', '162.475 MHz', 'Regional NWR'],
              ['WX4', '162.425 MHz', 'WXM33 Flint / Clio'],
              ['WX5', '162.450 MHz', 'WNG647 Adrian / Monroe'],
              ['WX6', '162.500 MHz', 'WXL51 Toledo / Lake Erie'],
              ['WX7', '162.525 MHz', 'WNG574 Thumb / Sandusky']
            ]
              .map(
                ([ch, f, note]) => `<div class="metric-box"><span class="metric-label">Channel ${ch}</span><span class="metric-val" style="font-size:1.0rem;">${f}</span><span class="metric-sub">${note}</span></div>`
              )
              .join('')}
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><span>NWR Transmitter &amp; SAME County Code Directory</span><input type="search" id="nwr-search" placeholder="Filter by city, call sign, or SAME code (026163)…" style="width:270px;" /></div>
          <div class="data-table-wrap">
            <table class="data-table" id="nwr-table">
              <thead><tr><th>Call Sign</th><th>Transmitter Site</th><th>Frequency</th><th>Ch</th><th>WFO</th><th>Power</th><th>SAME County Coverage</th></tr></thead>
              <tbody>
                ${stations
                  .map(
                    (s) => `<tr>
                      <td class="mono"><strong>${UI().esc(s.call)}</strong></td>
                      <td>${UI().esc(s.city)}</td>
                      <td class="mono">${UI().esc(s.freq)}</td>
                      <td class="mono">${UI().esc(s.ch)}</td>
                      <td class="mono">${UI().esc(s.wfo)}</td>
                      <td class="mono">${s.powerW} W</td>
                      <td>${UI().esc(s.counties.join(', '))}</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><span>NWS Valid Time Event Code (VTEC) Interactive Decoder</span></div>
          <div class="control-row">
            <input type="text" id="vtec-input" value="/O.NEW.KDTX.TO.W.0014.260618T2115Z-260618T2200Z/" style="flex:1;font-family:var(--font-mono);" />
            <button class="btn btn-primary" id="btn-decode-vtec" type="button">Decode VTEC</button>
          </div>
          <div id="vtec-output" class="bulletin-pre" style="margin-top:8px;"></div>
        </section>
      </div>

      ${UI().renderProvenanceBar(null)}
    `;

    const searchIn = container.querySelector('#nwr-search');
    searchIn.addEventListener('input', () => {
      const q = searchIn.value.toLowerCase();
      container.querySelectorAll('#nwr-table tbody tr').forEach((tr) => {
        tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    });

    const phenomMap = { TO: 'Tornado', SV: 'Severe Thunderstorm', FF: 'Flash Flood', FL: 'Flood', WS: 'Winter Storm', BZ: 'Blizzard', IS: 'Ice Storm', WW: 'Winter Weather', WC: 'Wind Chill', EH: 'Excessive Heat', FW: 'Fire Weather', MA: 'Marine' };
    const sigMap = { W: 'Warning', A: 'Watch', Y: 'Advisory', S: 'Statement' };
    const actMap = { NEW: 'New Issuance', CON: 'Continued', EXT: 'Extended in Time', EXA: 'Expanded in Area', EXP: 'Expiring', CAN: 'Cancelled', UPG: 'Upgraded' };

    const decodeVtec = () => {
      const raw = container.querySelector('#vtec-input').value.trim().replace(/\//g, '');
      const parts = raw.split('.');
      const out = container.querySelector('#vtec-output');
      if (parts.length < 7) {
        out.textContent = 'Invalid VTEC syntax. Expected /Class.Action.Office.Phenomena.Significance.ETN.Begin-End/';
        return;
      }
      out.textContent =
        `Product Class : ${parts[0]} (${parts[0] === 'O' ? 'Operational' : 'Test/Experimental'})\n` +
        `Action        : ${parts[1]} — ${actMap[parts[1]] || parts[1]}\n` +
        `Issuing WFO   : ${parts[2]}\n` +
        `Hazard        : ${phenomMap[parts[3]] || parts[3]} ${sigMap[parts[4]] || parts[4]} (${parts[3]}.${parts[4]})\n` +
        `Event Number  : #${parts[5]}\n` +
        `Valid Window  : ${parts[6]}`;
    };
    decodeVtec();
    container.querySelector('#btn-decode-vtec').addEventListener('click', decodeVtec);
  }

  // ---------------- MODULE S: Notifications & Alert Automation ----------------
  async function renderNotificationsModule(container, ctx) {
    cleanupSevereMap();
    const rules = Storage().getPreferences().notificationRules;
    const loc = ctx.location;

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module S · Notifications &amp; Alert Automation</h1>
          <p class="module-subtitle">iOS UNUserNotificationCenter local alerts, threshold triggers, geographic filters &amp; background execution transparency</p>
        </div>
        <div class="control-row">
          <button class="btn" id="btn-req-notif-perm" type="button">Request iOS / OS Notification Permission</button>
          <button class="btn btn-primary" id="btn-eval-rules-now" type="button">Evaluate Live Thresholds Now</button>
        </div>
      </div>

      <div class="stack-md">
        <section class="panel">
          <div class="panel-title"><span>iOS Background Execution &amp; Life-Safety Disclosure</span></div>
          <p class="metric-sub" style="margin:0;">Per Apple iOS operating system limits, <code>BGAppRefreshTask</code> background checks are scheduled opportunistically by iOS based on battery level, thermal state, and usage patterns — continuous 24/7 background polling is not permitted by iOS without an external APNs push server. Always keep Wireless Emergency Alerts (WEA) enabled in iOS Settings and use a dedicated battery-backed NOAA Weather Radio (Module Q: KEC63 162.550 MHz) for nocturnal tornado warnings.</p>
        </section>

        <form id="notif-rules-form" class="grid-2">
          <section class="panel stack-md">
            <div class="panel-title"><span>Official NWS Hazard Triggers</span></div>
            <label><input type="checkbox" id="nr-enabled" ${rules.enabled ? 'checked' : ''} /> Master Notification Engine Enabled</label>
            <label><input type="checkbox" id="nr-tor" ${rules.tornadoWarning ? 'checked' : ''} /> Tornado Warnings (Critical Priority)</label>
            <label><input type="checkbox" id="nr-svr" ${rules.severeTstormWarning ? 'checked' : ''} /> Severe Thunderstorm Warnings</label>
            <label><input type="checkbox" id="nr-ffw" ${rules.flashFloodWarning ? 'checked' : ''} /> Flash Flood &amp; River Flood Warnings</label>
            <label><input type="checkbox" id="nr-watch" ${rules.watches ? 'checked' : ''} /> SPC Tornado / Severe Thunderstorm Watches</label>
            <label><input type="checkbox" id="nr-win" ${rules.winterAlerts ? 'checked' : ''} /> Winter Storm / Blizzard / Ice Warnings</label>
            <label><input type="checkbox" id="nr-downriver" ${rules.downriverPriority ? 'checked' : ''} /> Dedicated Flat Rock &amp; Downriver MI Watch</label>
            <label>Geographic Alert Radius (miles):
              <input type="number" id="nr-radius" value="${rules.geoFilterRadiusMiles}" min="5" max="250" style="width:90px;" />
            </label>
          </section>

          <section class="panel stack-md">
            <div class="panel-title"><span>Environmental Threshold Automation</span></div>
            <div class="control-row">
              <label><input type="checkbox" id="nr-thi-on" ${rules.tempHighEnabled ? 'checked' : ''} /> High Temp &ge;</label>
              <input type="number" id="nr-thi" value="${rules.tempHighF}" style="width:80px;" /> <span>°F</span>
            </div>
            <div class="control-row">
              <label><input type="checkbox" id="nr-tlo-on" ${rules.tempLowEnabled ? 'checked' : ''} /> Freeze / Low Temp &le;</label>
              <input type="number" id="nr-tlo" value="${rules.tempLowF}" style="width:80px;" /> <span>°F</span>
            </div>
            <div class="control-row">
              <label><input type="checkbox" id="nr-wind-on" ${rules.windGustEnabled ? 'checked' : ''} /> Wind Gust &ge;</label>
              <input type="number" id="nr-wind" value="${rules.windGustMph}" style="width:80px;" /> <span>mph</span>
            </div>
            <div class="control-row">
              <label><input type="checkbox" id="nr-snow-on" ${rules.snowfallEnabled ? 'checked' : ''} /> 48h Forecast Snow &ge;</label>
              <input type="number" id="nr-snow" value="${rules.snowfallIn}" step="0.5" style="width:80px;" /> <span>in</span>
            </div>
            <div class="control-row">
              <label>Lightning Proximity Radius:</label>
              <input type="number" id="nr-ltg" value="${rules.lightningProximityMiles}" style="width:80px;" /> <span>mi</span>
            </div>
            <label><input type="checkbox" id="nr-flood" ${rules.floodStageAlert ? 'checked' : ''} /> NWPS River Flood-Stage Threshold Alert</label>
            <label><input type="checkbox" id="nr-daily" ${rules.dailyForecastEnabled ? 'checked' : ''} /> Daily Morning Forecast Summary</label>
            <button class="btn btn-primary" type="submit">Save Notification Automation Rules</button>
          </section>
        </form>

        <section class="panel">
          <div class="panel-title"><span>Rule Evaluation &amp; Delivery Diagnostic Output</span></div>
          <div id="notif-eval-log" class="bulletin-pre">Ready. Tap "Evaluate Live Thresholds Now" to check current ${UI().esc(loc.name)} NWS alerts and ASOS observations against your configured thresholds.</div>
        </section>
      </div>

      ${UI().renderProvenanceBar(null)}
    `;

    container.querySelector('#notif-rules-form').addEventListener('submit', (e) => {
      e.preventDefault();
      Storage().updateNotificationRules({
        enabled: container.querySelector('#nr-enabled').checked,
        tornadoWarning: container.querySelector('#nr-tor').checked,
        severeTstormWarning: container.querySelector('#nr-svr').checked,
        flashFloodWarning: container.querySelector('#nr-ffw').checked,
        watches: container.querySelector('#nr-watch').checked,
        winterAlerts: container.querySelector('#nr-win').checked,
        downriverPriority: container.querySelector('#nr-downriver').checked,
        geoFilterRadiusMiles: Number(container.querySelector('#nr-radius').value) || 35,
        tempHighEnabled: container.querySelector('#nr-thi-on').checked,
        tempHighF: Number(container.querySelector('#nr-thi').value),
        tempLowEnabled: container.querySelector('#nr-tlo-on').checked,
        tempLowF: Number(container.querySelector('#nr-tlo').value),
        windGustEnabled: container.querySelector('#nr-wind-on').checked,
        windGustMph: Number(container.querySelector('#nr-wind').value),
        snowfallEnabled: container.querySelector('#nr-snow-on').checked,
        snowfallIn: Number(container.querySelector('#nr-snow').value),
        lightningProximityMiles: Number(container.querySelector('#nr-ltg').value),
        floodStageAlert: container.querySelector('#nr-flood').checked,
        dailyForecastEnabled: container.querySelector('#nr-daily').checked
      });
      container.querySelector('#notif-eval-log').textContent = `Saved notification automation rules at ${new Date().toISOString()}.`;
    });

    container.querySelector('#btn-req-notif-perm').addEventListener('click', async () => {
      const logEl = container.querySelector('#notif-eval-log');
      if (global.webkit && global.webkit.messageHandlers && global.webkit.messageHandlers.nativeBridge) {
        global.webkit.messageHandlers.nativeBridge.postMessage({ action: 'requestNotificationPermission' });
        logEl.textContent = 'Dispatched native iOS UNUserNotificationCenter authorization request.';
      } else if (typeof Notification !== 'undefined') {
        const perm = await Notification.requestPermission();
        logEl.textContent = `Browser Notification permission status: ${perm}`;
      } else {
        logEl.textContent = 'OS Notification API not exposed in this webview context.';
      }
    });

    container.querySelector('#btn-eval-rules-now').addEventListener('click', async () => {
      const logEl = container.querySelector('#notif-eval-log');
      logEl.textContent = `Polling live NWS alerts & ${loc.asos} surface data for ${loc.name}…`;
      const [nws, al] = await Promise.all([
        Sources().fetchNwsLocationBundle(loc, false),
        Sources().fetchSevereAlertsBundle(loc, 'MI', false)
      ]);
      const r = Storage().getPreferences().notificationRules;
      const triggered = [];
      for (const a of al.localAlerts) {
        triggered.push(`OFFICIAL NWS ALERT: ${a.event} — ${a.headline}`);
      }
      const obs = nws.currentObs || {};
      if (r.tempHighEnabled && obs.tempF != null && obs.tempF >= r.tempHighF) {
        triggered.push(`HIGH TEMP THRESHOLD: ${obs.tempF}°F >= ${r.tempHighF}°F`);
      }
      if (r.tempLowEnabled && obs.tempF != null && obs.tempF <= r.tempLowF) {
        triggered.push(`LOW TEMP THRESHOLD: ${obs.tempF}°F <= ${r.tempLowF}°F`);
      }
      if (r.windGustEnabled && (obs.windGustMph || obs.windMph || 0) >= r.windGustMph) {
        triggered.push(`WIND THRESHOLD: ${obs.windGustMph || obs.windMph} mph >= ${r.windGustMph} mph`);
      }
      if (r.snowfallEnabled && (nws.gridDiagnostics.snowNext48hIn || 0) >= r.snowfallIn) {
        triggered.push(`SNOWFALL THRESHOLD: ${nws.gridDiagnostics.snowNext48hIn}" >= ${r.snowfallIn}"`);
      }

      const summary = triggered.length
        ? `TRIGGERED (${triggered.length}):\n- ${triggered.join('\n- ')}`
        : `ALL THRESHOLDS CLEAR for ${loc.name} (Obs: ${obs.tempF}°F, Wind ${obs.windMph || 0} mph, 48h Snow ${nws.gridDiagnostics.snowNext48hIn || 0}", Active Local Alerts: 0).`;
      logEl.textContent = summary;

      if (global.webkit && global.webkit.messageHandlers && global.webkit.messageHandlers.nativeBridge) {
        global.webkit.messageHandlers.nativeBridge.postMessage({
          action: 'scheduleNotification',
          title: triggered.length ? `ATMOSPHERE Alert (${loc.name})` : `ATMOSPHERE Status Check (${loc.name})`,
          body: triggered.length ? triggered[0] : `All configured thresholds clear · ${obs.tempF}°F`
        });
      }
    });
  }

  // ---------------- MODULE AB: Emergency Preparedness Center ----------------
  async function renderPreparednessModule(container) {
    cleanupSevereMap();
    const plan = Storage().getVault().emergencyPlan || { checkedItems: {} };

    const kitItems = [
      ['nwr-radio', 'Battery / Hand-Crank NOAA Weather Radio with SAME tone alert (KEC63 162.550 MHz)'],
      ['water-3day', 'Potable Water (1 gallon per person per day for at least 3 days)'],
      ['first-aid', 'Trauma & First-Aid Kit + tourniquet / sterile dressings'],
      ['flashlight-bat', 'High-lumen LED Flashlights & spare lithium batteries'],
      ['power-bank', 'Charged USB-C Power Bank for iPhone & emergency communications'],
      ['medications', '7-day supply of essential prescription medications'],
      ['important-docs', 'Waterproof pouch with IDs, insurance policies & emergency contacts'],
      ['winter-blanket', 'Thermal wool/Mylar blankets, boots & vehicle winter stranded kit'],
      ['helmets-shoes', 'Hard-soled shoes & bicycle/batting helmets in tornado shelter room']
    ];

    container.innerHTML = `
      <div class="module-header">
        <div>
          <h1>Module AB · Emergency Preparedness &amp; Life-Safety Center</h1>
          <p class="module-subtitle">Official NWS hazard shelter protocols &amp; persisted local household emergency readiness plan</p>
        </div>
      </div>

      <div class="stack-md">
        <div class="grid-3">
          <section class="panel">
            <div class="panel-title"><span>Tornado Warning Protocol</span></div>
            <p class="metric-sub">Move immediately to a basement or small interior room on the lowest floor away from windows. Cover head/neck with arms, cushions, or helmets. Never shelter under highway overpasses; abandon mobile homes for sturdy shelter.</p>
          </section>
          <section class="panel">
            <div class="panel-title"><span>Flash Flood Protocol</span></div>
            <p class="metric-sub"><strong>Turn Around, Don't Drown.</strong> Just 6 inches of fast-moving water knocks adults off their feet; 12–18 inches sweeps away most vehicles and SUVs. Move immediately to higher ground.</p>
          </section>
          <section class="panel">
            <div class="panel-title"><span>Blizzard &amp; Ice Storm Protocol</span></div>
            <p class="metric-sub">If stranded in a vehicle, stay with the vehicle, clear snow from the exhaust tailpipe to prevent fatal carbon monoxide poisoning, run engine sparingly for heat, and never operate generators indoors or in garages.</p>
          </section>
        </div>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-title"><span>Emergency Readiness Kit Checklist</span></div>
            <div class="stack-md">
              ${kitItems
                .map(
                  ([key, label]) => `<label style="display:flex;gap:8px;align-items:flex-start;font-size:0.83rem;">
                    <input type="checkbox" class="kit-chk" data-key="${key}" ${plan.checkedItems && plan.checkedItems[key] ? 'checked' : ''} />
                    <span>${UI().esc(label)}</span>
                  </label>`
                )
                .join('')}
            </div>
          </section>

          <section class="panel">
            <div class="panel-title"><span>Household Shelter &amp; Rally Plan (Local Vault)</span></div>
            <form id="prep-plan-form" class="stack-md">
              <label>Designated Tornado Safe Room:<br/>
                <input type="text" id="plan-shelter" value="${UI().esc(plan.shelterRoom || '')}" style="width:100%;" />
              </label>
              <label>Family Evacuation Rally Point:<br/>
                <input type="text" id="plan-rally" value="${UI().esc(plan.rallyPoint || '')}" placeholder="e.g. Neighbor's house / Community shelter" style="width:100%;" />
              </label>
              <label>Out-of-Area Emergency Contact:<br/>
                <input type="text" id="plan-contact" value="${UI().esc(plan.emergencyContact || '')}" placeholder="Name &amp; Phone" style="width:100%;" />
              </label>
              <button class="btn btn-primary" type="submit">Save Household Safety Plan</button>
            </form>
          </section>
        </div>
      </div>

      ${UI().renderProvenanceBar(null)}
    `;

    container.querySelectorAll('.kit-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const cur = Object.assign({}, Storage().getVault().emergencyPlan.checkedItems);
        cur[chk.dataset.key] = chk.checked;
        Storage().updateEmergencyPlan({ checkedItems: cur });
      });
    });

    container.querySelector('#prep-plan-form').addEventListener('submit', (e) => {
      e.preventDefault();
      Storage().updateEmergencyPlan({
        shelterRoom: container.querySelector('#plan-shelter').value.trim(),
        rallyPoint: container.querySelector('#plan-rally').value.trim(),
        emergencyContact: container.querySelector('#plan-contact').value.trim()
      });
    });
  }

  global.AtmosphereModulesSevere = {
    alerts: renderAlertsModule,
    spotter: renderSpotterModule,
    nwr: renderNwrModule,
    notifications: renderNotificationsModule,
    preparedness: renderPreparednessModule,
    cleanupSevereMap
  };
})(typeof window !== 'undefined' ? window : globalThis);
