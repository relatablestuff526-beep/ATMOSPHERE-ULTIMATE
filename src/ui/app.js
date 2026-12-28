/* ============================================================================
 * ATMOSPHERE ULTIMATE — Master Workstation Shell, Navigation & Native Bridge
 * ============================================================================ */

(function (global) {
  'use strict';

  const Cfg = () => global.AtmosphereConfig;
  const UI = () => global.AtmosphereUI;
  const Storage = () => global.AtmosphereStorage;
  const Sources = () => global.AtmosphereSources;

  let gpsPendingCallback = null;
  let refreshTimer = null;
  let liveAlertCount = 0;
  let liveAlertHeadline = '';

  global.__atmosphereNativeLocationCallback = function (lat, lon, errMsg) {
    const cb = gpsPendingCallback;
    gpsPendingCallback = null;
    if (errMsg) {
      alert(`Location Error: ${errMsg}`);
      return;
    }
    if (cb && Number.isFinite(lat) && Number.isFinite(lon)) {
      cb({ lat, lon });
    }
  };

  function triggerHaptic(style) {
    if (global.webkit && global.webkit.messageHandlers && global.webkit.messageHandlers.nativeBridge) {
      try {
        global.webkit.messageHandlers.nativeBridge.postMessage({ action: 'haptic', style: style || 'light' });
      } catch (_) {}
    }
  }

  function applyThemeAndPreferences() {
    const prefs = Storage().getPreferences();
    document.documentElement.setAttribute('data-theme', prefs.theme || 'dark');
    document.documentElement.setAttribute('data-accent', prefs.accentScheme || 'cyan');
    document.documentElement.style.setProperty('--font-scale', String(prefs.fontScale || 1.0));

    if (global.webkit && global.webkit.messageHandlers && global.webkit.messageHandlers.nativeBridge) {
      try {
        global.webkit.messageHandlers.nativeBridge.postMessage({
          action: 'setStatusBar',
          style: prefs.theme === 'light' ? 'dark' : 'light'
        });
      } catch (_) {}
    }

    if (refreshTimer) clearInterval(refreshTimer);
    const min = Math.max(2, Number(prefs.refreshIntervalMin || 5));
    refreshTimer = setInterval(() => {
      if (!Storage().getPreferences().offlineSimulate && document.visibilityState !== 'hidden') {
        pollHeaderAlertsQuietly();
      }
    }, min * 60000);
  }

  function getAllModuleRenderers() {
    return Object.assign(
      {},
      global.AtmosphereModulesObserve || {},
      global.AtmosphereModulesRadar || {},
      global.AtmosphereModulesSevere || {},
      global.AtmosphereModulesScience || {},
      global.AtmosphereModulesDomain || {},
      global.AtmosphereModulesResearch || {}
    );
  }

  function exportFile(filename, content) {
    if (global.webkit && global.webkit.messageHandlers && global.webkit.messageHandlers.nativeBridge) {
      global.webkit.messageHandlers.nativeBridge.postMessage({
        action: 'exportFile',
        filename,
        content
      });
      return;
    }
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }

  function requestOptInGps(onSuccess) {
    Storage().updatePreferences({ locationConsentGranted: true });
    if (
      global.__NATIVE_IOS__ &&
      global.webkit &&
      global.webkit.messageHandlers &&
      global.webkit.messageHandlers.nativeBridge
    ) {
      gpsPendingCallback = onSuccess;
      global.webkit.messageHandlers.nativeBridge.postMessage({ action: 'requestLocation' });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => onSuccess({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        (err) => alert(`GPS permission or fix unavailable: ${err.message}`),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    } else {
      alert('Geolocation hardware unavailable in this environment.');
    }
  }

  const moduleContext = {
    forceRefresh: false,
    get location() {
      return Storage().getActiveLocation();
    },
    navigate(wsId, modId) {
      navigateTo(wsId, modId, false);
    },
    onSelectLocation(locId) {
      Storage().setActiveLocation(locId);
      triggerHaptic('medium');
      renderShellHeaderAndNav();
      renderActiveModule(false);
    },
    onRefreshShell() {
      renderShellHeaderAndNav();
    },
    requestOptInGps,
    exportFile
  };

  async function pollHeaderAlertsQuietly() {
    try {
      const loc = Storage().getActiveLocation();
      const al = await Sources().fetchSevereAlertsBundle(loc, 'MI', false);
      const combined = al.localAlerts.length + al.downriverAlerts.length;
      liveAlertCount = al.localAlerts.length || al.downriverAlerts.length;
      liveAlertHeadline =
        (al.localAlerts[0] && al.localAlerts[0].headline) ||
        (al.downriverAlerts[0] && al.downriverAlerts[0].headline) ||
        '';
      renderBannersAndBadges(combined > 0);
    } catch (_) {}
  }

  function renderBannersAndBadges() {
    const bannerHost = document.getElementById('ws-banners');
    const prefs = Storage().getPreferences();
    if (bannerHost) {
      const parts = [];
      if (prefs.offlineSimulate || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        parts.push(
          `<div class="status-banner offline">
            <span>OFFLINE FIELD VAULT ACTIVE — Displaying cached data only with explicit offline provenance tags.</span>
            <button class="btn" id="btn-exit-offline" type="button" style="min-height:26px;padding:2px 8px;">Go Live</button>
          </div>`
        );
      }
      if (liveAlertCount > 0 && liveAlertHeadline) {
        parts.push(
          `<div class="status-banner warning">
            <span>OFFICIAL NWS ALERT: ${UI().esc(liveAlertHeadline)}</span>
            <button class="btn btn-danger" id="btn-banner-open-alerts" type="button" style="min-height:26px;padding:2px 8px;">Inspect</button>
          </div>`
        );
      }
      bannerHost.innerHTML = parts.join('');
      const exitOff = document.getElementById('btn-exit-offline');
      if (exitOff) {
        exitOff.addEventListener('click', () => {
          Storage().updatePreferences({ offlineSimulate: false });
          renderShellHeaderAndNav();
          renderActiveModule(true);
        });
      }
      const openAl = document.getElementById('btn-banner-open-alerts');
      if (openAl) {
        openAl.addEventListener('click', () => navigateTo('severe', 'alerts', false));
      }
    }

    const sevBadge = document.getElementById('tab-badge-severe');
    if (sevBadge) {
      sevBadge.style.display = liveAlertCount > 0 ? 'inline-block' : 'none';
      sevBadge.textContent = String(liveAlertCount);
    }
  }

  function renderShellHeaderAndNav() {
    const prefs = Storage().getPreferences();
    const loc = Storage().getActiveLocation();
    const wsId = prefs.activeWorkspace || 'observe';
    const modId = prefs.activeModule || 'forecast';

    const locBtn = document.getElementById('btn-open-locations');
    if (locBtn) {
      locBtn.innerHTML = `
        <span class="ws-loc-name">${UI().esc(loc.name)} ▾</span>
        <span class="ws-loc-meta">${loc.lat.toFixed(3)}°N, ${Math.abs(loc.lon).toFixed(3)}°W · ${UI().esc(loc.radar || 'KDTX')} · WFO ${UI().esc(loc.wfo || 'DTX')}</span>
      `;
    }

    // Module strip for active workspace
    const strip = document.getElementById('ws-module-strip');
    if (strip) {
      const wsMods = Cfg().MODULES_REGISTRY.filter((m) => m.workspace === wsId);
      strip.innerHTML = wsMods
        .map(
          (m) => `<button type="button" class="mod-pill ${m.id === modId ? 'active' : ''}" data-mod="${UI().esc(m.id)}" id="mod-pill-${UI().esc(m.id)}">
            <span class="mod-code">${UI().esc(m.code)}</span>
            <span>${UI().esc(m.shortTitle)}</span>
          </button>`
        )
        .join('');

      strip.querySelectorAll('.mod-pill').forEach((btn) => {
        btn.addEventListener('click', () => navigateTo(wsId, btn.dataset.mod, false));
      });
    }

    // Bottom 6-tab bar
    const tabBar = document.getElementById('ws-tabbar-inner');
    if (tabBar) {
      tabBar.innerHTML = Cfg()
        .WORKSPACES.map(
          (w) => `<button type="button" class="tab-btn ${w.id === wsId ? 'active' : ''}" data-ws="${UI().esc(w.id)}" id="tab-ws-${UI().esc(w.id)}">
            ${UI().iconSvg(w.icon)}
            <span>${UI().esc(w.label)}</span>
            ${w.id === 'severe' ? `<span class="tab-badge" id="tab-badge-severe" style="display:${liveAlertCount > 0 ? 'inline-block' : 'none'};">${liveAlertCount}</span>` : ''}
          </button>`
        )
        .join('');

      tabBar.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetWs = btn.dataset.ws;
          const firstMod = Cfg().MODULES_REGISTRY.find((m) => m.workspace === targetWs);
          navigateTo(targetWs, firstMod ? firstMod.id : 'forecast', false);
        });
      });
    }

    renderBannersAndBadges();
  }

  let activeRenderSeq = 0;

  async function renderActiveModule(forceRefresh) {
    const seq = ++activeRenderSeq;
    // Clean up any existing Leaflet maps or radar timers before switching views
    if (global.AtmosphereModulesRadar && global.AtmosphereModulesRadar.cleanupMapAndTimers) {
      global.AtmosphereModulesRadar.cleanupMapAndTimers();
    }
    if (global.AtmosphereModulesSevere && global.AtmosphereModulesSevere.cleanupSevereMap) {
      global.AtmosphereModulesSevere.cleanupSevereMap();
    }

    const prefs = Storage().getPreferences();
    const modId = prefs.activeModule || 'forecast';
    const mainEl = document.getElementById('ws-main-viewport');
    if (!mainEl) return;

    const mountHost = document.createElement('div');
    mainEl.innerHTML = '';
    mainEl.appendChild(mountHost);

    const renderers = getAllModuleRenderers();
    const fn = renderers[modId] || renderers.forecast;
    moduleContext.forceRefresh = Boolean(forceRefresh);

    try {
      await fn(mountHost, moduleContext);
    } catch (err) {
      if (seq !== activeRenderSeq) return;
      mountHost.innerHTML = `
        <div class="error-state">
          <strong>Data Acquisition / Module Error (${UI().esc(modId)})</strong>
          <p style="margin:6px 0;">${UI().esc(err.message || String(err))}</p>
          <p class="metric-sub">ATMOSPHERE never hides failed API requests or substitutes fabricated numbers. Check connectivity or Offline Vault settings and retry.</p>
          <button class="btn btn-primary" id="btn-err-retry" type="button">Retry Live Request</button>
        </div>
      `;
      const retryBtn = mountHost.querySelector('#btn-err-retry');
      if (retryBtn) retryBtn.addEventListener('click', () => renderActiveModule(true));
    }
  }

  function navigateTo(wsId, modId, forceRefresh) {
    const modMeta = Cfg().MODULES_REGISTRY.find((m) => m.id === modId);
    const resolvedWs = modMeta ? modMeta.workspace : wsId;
    Storage().updatePreferences({
      activeWorkspace: resolvedWs,
      activeModule: modId
    });
    triggerHaptic('light');
    renderShellHeaderAndNav();
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderActiveModule(forceRefresh);
  }

  // ---------------- Modals: Location Switcher, 34-Module Launcher & Settings ----------------
  function openModal(htmlContent, onMount) {
    closeModal();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.id = 'ws-active-modal';
    backdrop.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true">${htmlContent}</div>`;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.body.appendChild(backdrop);
    if (typeof onMount === 'function') onMount(backdrop);
  }

  function closeModal() {
    const existing = document.getElementById('ws-active-modal');
    if (existing) existing.remove();
  }

  function openLocationsModal() {
    const locs = Storage().getLocations();
    const activeId = Storage().getPreferences().activeLocationId;
    const favs = new Set(Storage().getVault().favorites || []);
    openModal(
      `
      <div class="panel-title">
        <span>Saved &amp; Downriver Michigan Monitoring Locations</span>
        <button class="icon-btn" id="btn-modal-close" type="button">✕</button>
      </div>
      <input type="search" id="modal-loc-filter" placeholder="Search saved locations (Flat Rock, Wyandotte, KDTW, Norman)…" style="width:100%;margin-bottom:10px;" />
      <div class="stack-md" id="modal-loc-list" style="max-height:360px;overflow-y:auto;">
        ${locs
          .map(
            (l) => `<button type="button" class="metric-box modal-loc-pick" data-id="${UI().esc(l.id)}" style="text-align:left;cursor:pointer;${l.id === activeId ? 'border-color:var(--accent);' : ''}">
              <div style="display:flex;justify-content:space-between;width:100%;">
                <strong>${favs.has(l.id) ? '★ ' : ''}${UI().esc(l.name)}</strong>
                <span class="mono" style="font-size:0.72rem;color:var(--accent);">${UI().esc(l.radar || 'KDTX')} · ${UI().esc(l.wfo || 'DTX')}</span>
              </div>
              <span class="metric-sub">${UI().esc(l.region || '')} (${l.lat.toFixed(3)}, ${l.lon.toFixed(3)})</span>
            </button>`
          )
          .join('')}
      </div>
      <div class="control-row" style="margin-top:12px;justify-content:space-between;">
        <button class="btn" id="btn-modal-manage-locs" type="button">+ Add / Manage Custom Sites (Module AC)</button>
      </div>
    `,
      (modal) => {
        modal.querySelector('#btn-modal-close').addEventListener('click', closeModal);
        modal.querySelectorAll('.modal-loc-pick').forEach((b) => {
          b.addEventListener('click', () => {
            closeModal();
            moduleContext.onSelectLocation(b.dataset.id);
          });
        });
        modal.querySelector('#btn-modal-manage-locs').addEventListener('click', () => {
          closeModal();
          navigateTo('observe', 'multiloc', false);
        });
        const fIn = modal.querySelector('#modal-loc-filter');
        fIn.addEventListener('input', () => {
          const q = fIn.value.toLowerCase();
          modal.querySelectorAll('.modal-loc-pick').forEach((el) => {
            el.style.display = el.textContent.toLowerCase().includes(q) ? '' : 'none';
          });
        });
      }
    );
  }

  function openAllModulesLauncher() {
    const mods = Cfg().MODULES_REGISTRY;
    const activeMod = Storage().getPreferences().activeModule;
    openModal(
      `
      <div class="panel-title">
        <span>All 34 Workstation Modules (A through AH)</span>
        <button class="icon-btn" id="btn-modal-close" type="button">✕</button>
      </div>
      <input type="search" id="modal-mod-search" placeholder="Jump to any module (Radar, Skew-T, Flat Rock, Hydro, Space, Export)…" style="width:100%;margin-bottom:10px;" />
      <div class="grid-2" id="modal-mod-grid" style="max-height:430px;overflow-y:auto;">
        ${mods
          .map(
            (m) => `<button type="button" class="metric-box modal-mod-pick" data-ws="${UI().esc(m.workspace)}" data-mod="${UI().esc(m.id)}" style="text-align:left;cursor:pointer;${m.id === activeMod ? 'border-color:var(--accent);' : ''}">
              <div style="display:flex;justify-content:space-between;width:100%;">
                <strong>Module ${UI().esc(m.code)} · ${UI().esc(m.shortTitle)}</strong>
                <span class="mono" style="font-size:0.66rem;color:var(--text-muted);">${UI().esc(m.workspace)}</span>
              </div>
              <span class="metric-sub">${UI().esc(m.title)}</span>
            </button>`
          )
          .join('')}
      </div>
    `,
      (modal) => {
        modal.querySelector('#btn-modal-close').addEventListener('click', closeModal);
        modal.querySelectorAll('.modal-mod-pick').forEach((b) => {
          b.addEventListener('click', () => {
            closeModal();
            navigateTo(b.dataset.ws, b.dataset.mod, false);
          });
        });
        const sIn = modal.querySelector('#modal-mod-search');
        sIn.focus();
        sIn.addEventListener('input', () => {
          const q = sIn.value.toLowerCase();
          modal.querySelectorAll('.modal-mod-pick').forEach((el) => {
            el.style.display = el.textContent.toLowerCase().includes(q) ? '' : 'none';
          });
        });
      }
    );
  }

  function openSettingsModal() {
    const p = Storage().getPreferences();
    openModal(
      `
      <div class="panel-title">
        <span>Workstation Appearance, Units, Accessibility &amp; Battery</span>
        <button class="icon-btn" id="btn-modal-close" type="button">✕</button>
      </div>
      <form id="settings-modal-form" class="stack-md">
        <label>Color Mode:
          <select id="set-theme" style="width:100%;margin-top:4px;">
            <option value="dark" ${p.theme === 'dark' ? 'selected' : ''}>Dark Workstation (Default)</option>
            <option value="oled" ${p.theme === 'oled' ? 'selected' : ''}>True-Black OLED Night Desk</option>
            <option value="light" ${p.theme === 'light' ? 'selected' : ''}>Daylight High-Contrast Light</option>
          </select>
        </label>
        <label>Accent Palette:
          <select id="set-accent" style="width:100%;margin-top:4px;">
            <option value="cyan" ${p.accentScheme === 'cyan' ? 'selected' : ''}>Doppler Cyan</option>
            <option value="amber" ${p.accentScheme === 'amber' ? 'selected' : ''}>Radiosonde Amber</option>
            <option value="emerald" ${p.accentScheme === 'emerald' ? 'selected' : ''}>Mesonet Emerald</option>
          </select>
        </label>
        <label>Measurement Units:
          <select id="set-units" style="width:100%;margin-top:4px;">
            <option value="imperial" ${p.units === 'imperial' ? 'selected' : ''}>US Operational (°F, mph, in, inHg)</option>
            <option value="metric" ${p.units === 'metric' ? 'selected' : ''}>Metric WMO (°C, km/h, mm, hPa)</option>
            <option value="scientific" ${p.units === 'scientific' ? 'selected' : ''}>Atmospheric Physics SI (K, m/s, mm, hPa)</option>
          </select>
        </label>
        <label>Dynamic Type / Accessibility Font Scale (${Number(p.fontScale || 1).toFixed(2)}×):
          <input type="range" id="set-font-scale" min="0.85" max="1.30" step="0.05" value="${p.fontScale || 1.0}" style="width:100%;" />
        </label>
        <label>Battery-Conscious Auto-Refresh Cadence:
          <select id="set-refresh" style="width:100%;margin-top:4px;">
            <option value="2" ${p.refreshIntervalMin === 2 ? 'selected' : ''}>2 Minutes (Active Severe Operations)</option>
            <option value="5" ${p.refreshIntervalMin === 5 ? 'selected' : ''}>5 Minutes (Balanced Default)</option>
            <option value="15" ${p.refreshIntervalMin === 15 ? 'selected' : ''}>15 Minutes (Low-Power Field Conservation)</option>
          </select>
        </label>
        <div class="control-row" style="justify-content:flex-end;">
          <button type="submit" class="btn btn-primary">Apply &amp; Persist Preferences</button>
        </div>
      </form>
    `,
      (modal) => {
        modal.querySelector('#btn-modal-close').addEventListener('click', closeModal);
        modal.querySelector('#settings-modal-form').addEventListener('submit', (e) => {
          e.preventDefault();
          Storage().updatePreferences({
            theme: modal.querySelector('#set-theme').value,
            accentScheme: modal.querySelector('#set-accent').value,
            units: modal.querySelector('#set-units').value,
            fontScale: parseFloat(modal.querySelector('#set-font-scale').value) || 1.0,
            refreshIntervalMin: parseInt(modal.querySelector('#set-refresh').value, 10) || 5
          });
          applyThemeAndPreferences();
          closeModal();
          renderActiveModule(false);
        });
      }
    );
  }

  function mountWorkstation() {
    const root = document.getElementById('app');
    if (!root) return;

    root.innerHTML = `
      <header class="ws-topbar">
        <div class="ws-topbar-inner">
          <div class="ws-brand-loc">
            <div class="ws-app-mark" title="ATMOSPHERE ULTIMATE v1.0.0">ATM</div>
            <button type="button" class="ws-loc-btn" id="btn-open-locations" aria-label="Select Monitoring Location"></button>
          </div>
          <div class="ws-top-actions">
            <button type="button" class="icon-btn" id="btn-open-modules" title="All 34 Modules">${UI().iconSvg('grid')} <span>34 Modules</span></button>
            <button type="button" class="icon-btn" id="btn-force-refresh" title="Refresh Live Data">${UI().iconSvg('refresh')}</button>
            <button type="button" class="icon-btn" id="btn-open-settings" title="Preferences &amp; Accessibility">${UI().iconSvg('settings')}</button>
          </div>
        </div>
        <nav class="ws-modstrip" id="ws-module-strip" aria-label="Workspace Modules"></nav>
      </header>

      <div id="ws-banners"></div>

      <main class="ws-main" id="ws-main-viewport" role="main"></main>

      <nav class="ws-tabbar" aria-label="Primary Workspaces">
        <div class="ws-tabbar-inner" id="ws-tabbar-inner"></div>
      </nav>
    `;

    document.getElementById('btn-open-locations').addEventListener('click', openLocationsModal);
    document.getElementById('btn-open-modules').addEventListener('click', openAllModulesLauncher);
    document.getElementById('btn-open-settings').addEventListener('click', openSettingsModal);
    document.getElementById('btn-force-refresh').addEventListener('click', () => {
      triggerHaptic('medium');
      renderActiveModule(true);
      pollHeaderAlertsQuietly();
    });

    // Keyboard shortcut Cmd/Ctrl+K for 34-Module Launcher
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openAllModulesLauncher();
      } else if (e.key === 'Escape') {
        closeModal();
      }
    });

    applyThemeAndPreferences();
    renderShellHeaderAndNav();
    renderActiveModule(false);
    pollHeaderAlertsQuietly();
  }

  global.AtmosphereApp = {
    mountWorkstation,
    navigateTo,
    openAllModulesLauncher,
    openLocationsModal,
    openSettingsModal,
    closeModal
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mountWorkstation);
    } else {
      mountWorkstation();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
