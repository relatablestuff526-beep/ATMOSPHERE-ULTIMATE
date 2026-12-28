/* ============================================================================
 * ATMOSPHERE ULTIMATE — UI Primitives, Provenance Footer, Units & Retina Charts
 * ============================================================================ */

(function (global) {
  'use strict';

  function esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getUnits() {
    return (global.AtmosphereStorage && global.AtmosphereStorage.getPreferences().units) || 'imperial';
  }

  function fmtTempFromF(f) {
    if (f == null || !Number.isFinite(Number(f))) return 'N/A';
    const valF = Number(f);
    const u = getUnits();
    if (u === 'metric') return `${(((valF - 32) * 5) / 9).toFixed(1)}°C`;
    if (u === 'scientific') return `${(((valF - 32) * 5) / 9 + 273.15).toFixed(1)} K`;
    return `${valF.toFixed(1)}°F`;
  }

  function fmtTempFromC(c) {
    if (c == null || !Number.isFinite(Number(c))) return 'N/A';
    const valC = Number(c);
    const u = getUnits();
    if (u === 'metric') return `${valC.toFixed(1)}°C`;
    if (u === 'scientific') return `${(valC + 273.15).toFixed(1)} K`;
    return `${((valC * 9) / 5 + 32).toFixed(1)}°F`;
  }

  function fmtWindFromMph(mph) {
    if (mph == null || !Number.isFinite(Number(mph))) return 'N/A';
    const v = Number(mph);
    const u = getUnits();
    if (u === 'metric') return `${(v * 1.60934).toFixed(1)} km/h`;
    if (u === 'scientific') return `${(v * 0.44704).toFixed(1)} m/s`;
    return `${v.toFixed(1)} mph`;
  }

  function fmtPresFromHpa(hpa) {
    if (hpa == null || !Number.isFinite(Number(hpa))) return 'N/A';
    const v = Number(hpa);
    const u = getUnits();
    if (u === 'imperial') return `${(v * 0.02953).toFixed(2)} inHg (${v.toFixed(1)} hPa)`;
    return `${v.toFixed(1)} hPa`;
  }

  function fmtPrecipFromIn(inches) {
    if (inches == null || !Number.isFinite(Number(inches))) return 'N/A';
    const v = Number(inches);
    if (getUnits() !== 'imperial') return `${(v * 25.4).toFixed(1)} mm`;
    return `${v.toFixed(2)} in`;
  }

  function fmtUtcAndLocal(iso) {
    if (!iso) return 'Timestamp unavailable';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    const utc = d.toISOString().slice(11, 16) + 'Z';
    const loc = d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    return `${loc} (${utc})`;
  }

  function freshnessBadge(freshness) {
    const f = freshness || 'FRESH';
    const cls =
      f === 'FRESH'
        ? 'badge-fresh'
        : f === 'AGING'
        ? 'badge-aging'
        : 'badge-stale';
    return `<span class="badge ${cls}">${esc(f.replace('_', ' '))}</span>`;
  }

  function authorityBadge(isOfficial, customLabel) {
    if (isOfficial) {
      return `<span class="badge badge-official">${esc(customLabel || 'OFFICIAL NOAA / NWS')}</span>`;
    }
    return `<span class="badge badge-model">${esc(customLabel || 'MODEL / ANALYTICAL GUIDANCE')}</span>`;
  }

  // Mandatory Scientific Provenance Footer for every data-driven screen
  function renderProvenanceBar(provList, options) {
    const list = (Array.isArray(provList) ? provList : [provList]).filter(Boolean);
    const opts = options || {};
    const disclaimer =
      (global.AtmosphereConfig && global.AtmosphereConfig.APP_META.safetyDisclaimer) || '';

    if (!list.length) {
      return `<footer class="provenance-bar">
        <div class="provenance-row">
          <span class="badge badge-model">LOCAL / DETERMINISTIC ENGINE</span>
          <span>Computed on-device · Verified formulas</span>
        </div>
        <div class="safety-note">${esc(disclaimer)}</div>
      </footer>`;
    }

    const rowsHtml = list
      .map((p) => {
        const unc = p.uncertainty
          ? `<div class="provenance-uncertainty">Uncertainty / Scope: ${esc(p.uncertainty)}</div>`
          : '';
        return `<div class="provenance-row">
          ${authorityBadge(p.official, p.official ? 'OFFICIAL SOURCE' : 'GUIDANCE / REANALYSIS')}
          ${freshnessBadge(p.freshness)}
          <span><strong>Source:</strong> ${esc(p.sourceName)}</span>
          <span><strong>Obs/Issued:</strong> ${esc(p.issuedAt ? fmtUtcAndLocal(p.issuedAt) : 'Live Endpoint')}</span>
          <span><strong>Last Update:</strong> ${esc(fmtUtcAndLocal(p.fetchedAt))} (${esc(p.ageHuman || 'now')})</span>
          <span><strong>License:</strong> ${esc(p.license || 'Public')}</span>
        </div>${unc}`;
      })
      .join('');

    const extraNote = opts.note ? `<div class="provenance-uncertainty">${esc(opts.note)}</div>` : '';

    return `<footer class="provenance-bar" data-testid="provenance-footer">
      ${rowsHtml}
      ${extraNote}
      <div class="safety-note">${esc(disclaimer)}</div>
    </footer>`;
  }

  // Crisp Retina HTML5 Canvas Multi-Series Line & Threshold Chart
  function drawMultiLineChart(canvas, config) {
    if (!canvas) return;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const rectW = canvas.clientWidth || 640;
    const rectH = canvas.clientHeight || 220;
    canvas.width = Math.round(rectW * dpr);
    canvas.height = Math.round(rectH * dpr);

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rectW, rectH);

    const series = (config.series || []).filter((s) => Array.isArray(s.values) && s.values.length > 0);
    const labels = config.labels || [];
    const pad = { l: 48, r: 16, t: 24, b: 28 };
    const pw = Math.max(40, rectW - pad.l - pad.r);
    const ph = Math.max(40, rectH - pad.t - pad.b);

    let yMin = config.yMin != null ? config.yMin : Infinity;
    let yMax = config.yMax != null ? config.yMax : -Infinity;
    for (const s of series) {
      for (const v of s.values) {
        if (v != null && Number.isFinite(v)) {
          if (v < yMin) yMin = v;
          if (v > yMax) yMax = v;
        }
      }
    }
    for (const th of config.thresholds || []) {
      if (th.value != null && Number.isFinite(th.value)) {
        if (th.value < yMin) yMin = th.value;
        if (th.value > yMax) yMax = th.value;
      }
    }
    if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px sans-serif';
      ctx.fillText('No numeric series values available for this window.', 20, rectH / 2);
      return;
    }
    if (Math.abs(yMax - yMin) < 1e-3) {
      yMin -= 1;
      yMax += 1;
    } else {
      const margin = (yMax - yMin) * 0.08;
      if (config.yMin == null) yMin -= margin;
      if (config.yMax == null) yMax += margin;
    }

    const nPts = Math.max(2, ...series.map((s) => s.values.length));
    const xAt = (i) => pad.l + (i / (nPts - 1)) * pw;
    const yAt = (v) => pad.t + ph - ((v - yMin) / (yMax - yMin)) * ph;

    // Horizontal gridlines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    for (let g = 0; g <= 4; g++) {
      const val = yMin + ((yMax - yMin) * g) / 4;
      const y = yAt(val);
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + pw, y);
      ctx.stroke();
      ctx.fillText(`${val.toFixed(config.decimals != null ? config.decimals : 1)}${config.unit || ''}`, pad.l - 5, y + 3);
    }

    // Threshold reference lines (e.g. Flood Stage, Freezing 32°F)
    for (const th of config.thresholds || []) {
      if (th.value == null || !Number.isFinite(th.value)) continue;
      const y = yAt(th.value);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = th.color || '#f59e0b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + pw, y);
      ctx.stroke();
      ctx.fillStyle = th.color || '#f59e0b';
      ctx.textAlign = 'left';
      ctx.fillText(th.label || '', pad.l + 4, y - 3);
      ctx.restore();
    }

    // Series traces
    series.forEach((s) => {
      if (s.type === 'bar') {
        const bw = Math.max(2, (pw / nPts) * 0.65);
        ctx.fillStyle = s.color || 'rgba(56, 189, 248, 0.45)';
        s.values.forEach((v, i) => {
          if (v == null || !Number.isFinite(v)) return;
          const x = xAt(i) - bw / 2;
          const y = yAt(v);
          const y0 = yAt(Math.max(0, yMin));
          ctx.fillRect(x, Math.min(y, y0), bw, Math.abs(y0 - y));
        });
        return;
      }

      ctx.save();
      if (s.dashed) ctx.setLineDash([5, 4]);
      ctx.strokeStyle = s.color || '#38bdf8';
      ctx.lineWidth = s.width || 2.1;
      ctx.beginPath();
      let started = false;
      s.values.forEach((v, i) => {
        if (v == null || !Number.isFinite(v)) {
          started = false;
          return;
        }
        const x = xAt(i);
        const y = yAt(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
      ctx.restore();
    });

    // X-axis labels
    if (labels.length) {
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      const step = Math.max(1, Math.floor(labels.length / 6));
      for (let i = 0; i < labels.length; i += step) {
        ctx.fillText(String(labels[i]), xAt(i), pad.t + ph + 16);
      }
    }

    // Legend row at top
    let lx = pad.l;
    ctx.textAlign = 'left';
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, sans-serif';
    for (const s of series) {
      ctx.fillStyle = s.color || '#38bdf8';
      ctx.fillRect(lx, 7, 10, 8);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(s.label || '', lx + 14, 15);
      lx += ctx.measureText(s.label || '').width + 28;
    }
  }

  function iconSvg(name) {
    const icons = {
      sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>',
      radar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6.3-6.3"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
      alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      skewt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M6 16l4-5 3 2 6-8"/></svg>',
      globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg>',
      archive: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v9a2 2 0 002 2h12a2 2 0 002-2V9"/><path d="M10 13h4"/></svg>',
      refresh: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/></svg>',
      grid: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
      settings: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>'
    };
    return icons[name] || icons.sun;
  }

  global.AtmosphereUI = {
    esc,
    getUnits,
    fmtTempFromF,
    fmtTempFromC,
    fmtWindFromMph,
    fmtPresFromHpa,
    fmtPrecipFromIn,
    fmtUtcAndLocal,
    freshnessBadge,
    authorityBadge,
    renderProvenanceBar,
    drawMultiLineChart,
    iconSvg
  };
})(typeof window !== 'undefined' ? window : globalThis);
