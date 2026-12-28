/* ============================================================================
 * ATMOSPHERE ULTIMATE — Persistent Storage, Schema Migration & Native Vault
 * Supports IndexedDB + localStorage + iOS NSDocumentDirectory Native Bridge
 * ============================================================================ */

(function (global) {
  'use strict';

  const SCHEMA_VERSION = 2;
  const VAULT_STORAGE_KEY = 'atmosphere_ultimate_vault_v2';
  const LEGACY_VAULT_KEY = 'atmosphere_ultimate_vault_v1';
  const IDB_NAME = 'AtmosphereCacheDB';
  const IDB_VERSION = 1;
  const IDB_STORE = 'http_cache';

  function defaultVault() {
    const cfg = global.AtmosphereConfig || { DEFAULT_LOCATIONS: [] };
    return {
      schemaVersion: SCHEMA_VERSION,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      preferences: {
        theme: 'dark', // 'dark' | 'light' | 'oled'
        accentScheme: 'cyan', // 'cyan' | 'amber' | 'emerald'
        units: 'imperial', // 'imperial' | 'metric' | 'scientific'
        fontScale: 1.0, // Dynamic Type multiplier (0.85 - 1.35)
        activeLocationId: 'flat-rock-mi',
        activeWorkspace: 'observe',
        activeModule: 'forecast',
        activeRadarSite: 'KDTX',
        activeRadarProduct: 'N0B',
        radarAnimSpeedMs: 450,
        refreshIntervalMin: 5,
        offlineSimulate: false,
        locationConsentGranted: false,
        airNowApiKey: '',
        pwsConfig: {
          provider: 'cwop', // 'cwop' | 'ambient' | 'wu' | 'tempest' | 'json'
          stationId: 'KDTW',
          apiKey: '',
          appKey: '',
          customUrl: ''
        },
        notificationRules: {
          enabled: true,
          tornadoWarning: true,
          severeTstormWarning: true,
          flashFloodWarning: true,
          watches: true,
          winterAlerts: true,
          tempHighEnabled: false,
          tempHighF: 95,
          tempLowEnabled: true,
          tempLowF: 15,
          windGustEnabled: true,
          windGustMph: 45,
          snowfallEnabled: true,
          snowfallIn: 3.0,
          lightningProximityMiles: 15,
          floodStageAlert: true,
          dailyForecastHour: 7,
          dailyForecastEnabled: false,
          geoFilterRadiusMiles: 35,
          downriverPriority: true
        }
      },
      locations: JSON.parse(JSON.stringify(cfg.DEFAULT_LOCATIONS || [])),
      favorites: ['flat-rock-mi', 'wyandotte-mi', 'gibraltar-mi', 'monroe-mi', 'detroit-metro-mi'],
      dashboardCards: [
        { id: 'card-cond', type: 'current_conditions', title: 'Surface Telemetry', size: 'wide', visible: true },
        { id: 'card-downriver', type: 'downriver_watch', title: 'Flat Rock / KDTX Watch', size: 'normal', visible: true },
        { id: 'card-radar', type: 'mini_radar', title: 'KDTX Base Reflectivity', size: 'normal', visible: true },
        { id: 'card-hourly', type: 'hourly_trend', title: '24-Hour Temp & Precip', size: 'wide', visible: true },
        { id: 'card-instab', type: 'instability_summary', title: 'CAPE / Shear / Helicity', size: 'normal', visible: true },
        { id: 'card-hydro', type: 'hydro_coops', title: 'Gibraltar Lake Erie & Huron River', size: 'normal', visible: true },
        { id: 'card-aq', type: 'air_quality', title: 'US EPA Air Quality & UV', size: 'normal', visible: true },
        { id: 'card-space', type: 'space_astro', title: 'Solar Kp & Ephemeris', size: 'normal', visible: true }
      ],
      radarPresets: [
        { id: 'kdtx-svr', name: 'KDTX Supercell Analysis', station: 'KDTX', product: 'N0B', rangeRings: true, warnings: true },
        { id: 'kdtx-vel', name: 'KDTX Low-Level Velocity', station: 'KDTX', product: 'N0G', rangeRings: true, warnings: true },
        { id: 'kdtx-cc', name: 'KDTX Tornado Debris (CC)', station: 'KDTX', product: 'N0C', rangeRings: true, warnings: true },
        { id: 'ktlx-ref', name: 'KTLX Southern Plains', station: 'KTLX', product: 'N0B', rangeRings: true, warnings: true }
      ],
      observationsArchive: [],
      alertsHistory: [],
      spotterReports: [],
      verificationLogs: [],
      widgetConfigs: {
        small: { style: 'conditions', locationId: 'flat-rock-mi', metric: 'temp_wind' },
        medium: { style: 'downriver_severe', locationId: 'flat-rock-mi', radarSite: 'KDTX' },
        large: { style: 'workstation_quad', locationId: 'flat-rock-mi', radarSite: 'KDTX' },
        lockCircular: { metric: 'aqi_or_temp' },
        lockRectangular: { metric: 'nws_alert_status' }
      },
      emergencyPlan: {
        shelterRoom: 'Basement / Lowest interior room away from windows',
        rallyPoint: '',
        emergencyContact: '',
        checkedItems: {
          'nwr-radio': true,
          'water-3day': false,
          'first-aid': true,
          'flashlight-bat': true,
          'power-bank': true,
          'medications': false,
          'important-docs': false,
          'winter-blanket': true
        }
      },
      migrationHistory: []
    };
  }

  // Tested non-destructive schema migration (v1 -> v2)
  function migrateVault(incoming) {
    const base = defaultVault();
    if (!incoming || typeof incoming !== 'object') return base;

    const fromVer = Number(incoming.schemaVersion || 1);
    const merged = Object.assign({}, base, incoming);
    merged.preferences = Object.assign({}, base.preferences, incoming.preferences || {});
    merged.preferences.pwsConfig = Object.assign({}, base.preferences.pwsConfig, (incoming.preferences && incoming.preferences.pwsConfig) || {});
    merged.preferences.notificationRules = Object.assign(
      {},
      base.preferences.notificationRules,
      (incoming.preferences && incoming.preferences.notificationRules) || {}
    );
    merged.widgetConfigs = Object.assign({}, base.widgetConfigs, incoming.widgetConfigs || {});
    merged.emergencyPlan = Object.assign({}, base.emergencyPlan, incoming.emergencyPlan || {});
    merged.emergencyPlan.checkedItems = Object.assign(
      {},
      base.emergencyPlan.checkedItems,
      (incoming.emergencyPlan && incoming.emergencyPlan.checkedItems) || {}
    );

    // Ensure default Downriver Michigan locations remain available without overwriting user custom locations
    const existingIds = new Set((merged.locations || []).map((l) => l.id));
    for (const defLoc of base.locations) {
      if (!existingIds.has(defLoc.id)) {
        merged.locations.push(defLoc);
      }
    }

    if (fromVer < SCHEMA_VERSION) {
      merged.migrationHistory = Array.isArray(merged.migrationHistory) ? merged.migrationHistory : [];
      merged.migrationHistory.push({
        fromVersion: fromVer,
        toVersion: SCHEMA_VERSION,
        migratedAt: new Date().toISOString()
      });
      merged.schemaVersion = SCHEMA_VERSION;
    }
    return merged;
  }

  class StorageEngine {
    constructor() {
      this.memoryCache = new Map();
      this.vault = null;
      this.idbPromise = null;
      this.listeners = new Set();
      this._initVault();
    }

    _initVault() {
      let loaded = null;
      // 1. Priority: Native iOS Document Vault injected at WKWebView boot
      if (global.__NATIVE_SAVED_STATE__ && typeof global.__NATIVE_SAVED_STATE__ === 'object') {
        loaded = global.__NATIVE_SAVED_STATE__;
      }
      // 2. Fallback: localStorage v2 or legacy v1
      if (!loaded && typeof localStorage !== 'undefined') {
        try {
          const rawV2 = localStorage.getItem(VAULT_STORAGE_KEY);
          const rawV1 = !rawV2 ? localStorage.getItem(LEGACY_VAULT_KEY) : null;
          if (rawV2) loaded = JSON.parse(rawV2);
          else if (rawV1) loaded = JSON.parse(rawV1);
        } catch (err) {
          console.warn('[AtmosphereStorage] localStorage parse warning:', err);
        }
      }
      this.vault = migrateVault(loaded);
      this._persistVaultSync();
    }

    _persistVaultSync() {
      this.vault.updatedAt = new Date().toISOString();
      const serialized = JSON.stringify(this.vault);
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(VAULT_STORAGE_KEY, serialized);
        } catch (e) {
          console.warn('[AtmosphereStorage] localStorage quota warning:', e);
        }
      }
      // Sync to Native iOS NSDocumentDirectory + App Group Widget store
      if (
        global.webkit &&
        global.webkit.messageHandlers &&
        global.webkit.messageHandlers.nativeBridge
      ) {
        try {
          global.webkit.messageHandlers.nativeBridge.postMessage({
            action: 'saveState',
            json: serialized
          });
        } catch (e) {
          console.warn('[AtmosphereStorage] Native bridge save warning:', e);
        }
      }
      for (const fn of this.listeners) {
        try { fn(this.vault); } catch (_) {}
      }
    }

    subscribe(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    getVault() {
      return this.vault;
    }

    getPreferences() {
      return this.vault.preferences;
    }

    updatePreferences(patch) {
      this.vault.preferences = Object.assign({}, this.vault.preferences, patch);
      this._persistVaultSync();
      return this.vault.preferences;
    }

    updateNotificationRules(patch) {
      this.vault.preferences.notificationRules = Object.assign(
        {},
        this.vault.preferences.notificationRules,
        patch
      );
      this._persistVaultSync();
      return this.vault.preferences.notificationRules;
    }

    getLocations() {
      return this.vault.locations;
    }

    getActiveLocation() {
      const id = this.vault.preferences.activeLocationId;
      return (
        this.vault.locations.find((l) => l.id === id) ||
        this.vault.locations[0] ||
        defaultVault().locations[0]
      );
    }

    setActiveLocation(id) {
      const loc = this.vault.locations.find((l) => l.id === id);
      if (loc) {
        this.vault.preferences.activeLocationId = loc.id;
        if (loc.radar) this.vault.preferences.activeRadarSite = loc.radar;
        this._persistVaultSync();
      }
      return loc;
    }

    addLocation(loc) {
      const cleanId =
        loc.id ||
        `loc-${String(loc.name || 'custom').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
      const entry = Object.assign(
        {
          id: cleanId,
          name: 'Custom Location',
          region: 'User Monitored Location',
          lat: 42.0964,
          lon: -83.2888,
          elevationM: 185,
          radar: 'KDTX',
          wfo: 'DTX',
          asos: 'KDTW',
          secondaryAsos: [],
          coopsStation: '9044020',
          nwpsGauges: ['ANNM4', 'DETM4'],
          nwrStation: 'KEC63',
          raobStation: 'KDTX',
          isUserAdded: true
        },
        loc,
        { id: cleanId }
      );
      this.vault.locations.push(entry);
      this._persistVaultSync();
      return entry;
    }

    removeLocation(id) {
      if (this.vault.locations.length <= 1) return false;
      this.vault.locations = this.vault.locations.filter((l) => l.id !== id);
      this.vault.favorites = this.vault.favorites.filter((f) => f !== id);
      if (this.vault.preferences.activeLocationId === id) {
        this.vault.preferences.activeLocationId = this.vault.locations[0].id;
      }
      this._persistVaultSync();
      return true;
    }

    toggleFavorite(id) {
      const idx = this.vault.favorites.indexOf(id);
      if (idx >= 0) this.vault.favorites.splice(idx, 1);
      else this.vault.favorites.push(id);
      this._persistVaultSync();
      return this.vault.favorites;
    }

    archiveObservation(obs) {
      if (!obs || !obs.station || !obs.timestamp) return;
      const key = `${obs.station}_${obs.timestamp}`;
      if (this.vault.observationsArchive.some((o) => `${o.station}_${o.timestamp}` === key)) return;
      this.vault.observationsArchive.unshift(Object.assign({ archivedAt: new Date().toISOString() }, obs));
      if (this.vault.observationsArchive.length > 400) {
        this.vault.observationsArchive.length = 400;
      }
      this._persistVaultSync();
    }

    archiveAlerts(alerts) {
      if (!Array.isArray(alerts)) return;
      let changed = false;
      for (const a of alerts) {
        if (!a || !a.id) continue;
        if (!this.vault.alertsHistory.some((x) => x.id === a.id)) {
          this.vault.alertsHistory.unshift({
            id: a.id,
            event: a.event,
            headline: a.headline,
            severity: a.severity,
            senderName: a.senderName,
            areaDesc: a.areaDesc,
            sent: a.sent,
            expires: a.expires,
            seenAt: new Date().toISOString()
          });
          changed = true;
        }
      }
      if (this.vault.alertsHistory.length > 250) this.vault.alertsHistory.length = 250;
      if (changed) this._persistVaultSync();
    }

    addSpotterReport(report) {
      const entry = Object.assign(
        {
          id: `spot-${Date.now().toString(36)}`,
          createdAt: new Date().toISOString()
        },
        report
      );
      this.vault.spotterReports.unshift(entry);
      this._persistVaultSync();
      return entry;
    }

    deleteSpotterReport(id) {
      this.vault.spotterReports = this.vault.spotterReports.filter((r) => r.id !== id);
      this._persistVaultSync();
    }

    addVerificationLog(record) {
      const entry = Object.assign(
        {
          id: `ver-${Date.now().toString(36)}`,
          loggedAt: new Date().toISOString()
        },
        record
      );
      this.vault.verificationLogs.unshift(entry);
      if (this.vault.verificationLogs.length > 200) this.vault.verificationLogs.length = 200;
      this._persistVaultSync();
      return entry;
    }

    saveDashboardCards(cards) {
      this.vault.dashboardCards = cards;
      this._persistVaultSync();
    }

    saveRadarPreset(preset) {
      const entry = Object.assign({ id: `rad-${Date.now().toString(36)}` }, preset);
      this.vault.radarPresets.push(entry);
      this._persistVaultSync();
      return entry;
    }

    deleteRadarPreset(id) {
      this.vault.radarPresets = this.vault.radarPresets.filter((p) => p.id !== id);
      this._persistVaultSync();
    }

    updateWidgetConfigs(patch) {
      this.vault.widgetConfigs = Object.assign({}, this.vault.widgetConfigs, patch);
      this._persistVaultSync();
      if (
        global.webkit &&
        global.webkit.messageHandlers &&
        global.webkit.messageHandlers.nativeBridge
      ) {
        try {
          global.webkit.messageHandlers.nativeBridge.postMessage({
            action: 'syncWidgets',
            widgets: this.vault.widgetConfigs
          });
        } catch (_) {}
      }
      return this.vault.widgetConfigs;
    }

    updateEmergencyPlan(patch) {
      this.vault.emergencyPlan = Object.assign({}, this.vault.emergencyPlan, patch);
      this._persistVaultSync();
      return this.vault.emergencyPlan;
    }

    exportVaultJSON() {
      return JSON.stringify(this.vault, null, 2);
    }

    importVaultJSON(jsonText) {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid Atmosphere backup payload');
      }
      this.vault = migrateVault(parsed);
      this._persistVaultSync();
      return this.vault;
    }

    // ---------------- IndexedDB + Memory HTTP Cache ----------------
    _openIDB() {
      if (typeof indexedDB === 'undefined') return Promise.resolve(null);
      if (this.idbPromise) return this.idbPromise;
      this.idbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(IDB_NAME, IDB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(IDB_STORE)) {
              db.createObjectStore(IDB_STORE, { keyPath: 'key' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
      return this.idbPromise;
    }

    async setCacheEntry(key, entry) {
      const record = Object.assign({ key, storedAt: Date.now() }, entry);
      this.memoryCache.set(key, record);
      if (this.memoryCache.size > 250) {
        const oldest = this.memoryCache.keys().next().value;
        this.memoryCache.delete(oldest);
      }
      const db = await this._openIDB();
      if (!db) return;
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }

    async getCacheEntry(key) {
      if (this.memoryCache.has(key)) return this.memoryCache.get(key);
      const db = await this._openIDB();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = () => {
            if (req.result) this.memoryCache.set(key, req.result);
            resolve(req.result || null);
          };
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    }

    async listCacheManifest() {
      const db = await this._openIDB();
      const map = new Map();
      for (const [k, v] of this.memoryCache.entries()) {
        map.set(k, {
          key: k,
          sourceId: v.sourceId || 'UNKNOWN',
          url: v.url || k,
          storedAt: v.storedAt,
          issuedAt: v.issuedAt || null,
          byteSize: v.byteSize || 0,
          ttlSec: v.ttlSec || 300
        });
      }
      if (db) {
        await new Promise((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).getAll();
            req.onsuccess = () => {
              for (const v of req.result || []) {
                map.set(v.key, {
                  key: v.key,
                  sourceId: v.sourceId || 'UNKNOWN',
                  url: v.url || v.key,
                  storedAt: v.storedAt,
                  issuedAt: v.issuedAt || null,
                  byteSize: v.byteSize || 0,
                  ttlSec: v.ttlSec || 300
                });
              }
              resolve();
            };
            req.onerror = () => resolve();
          } catch (_) {
            resolve();
          }
        });
      }
      return Array.from(map.values()).sort((a, b) => b.storedAt - a.storedAt);
    }

    async clearCache() {
      this.memoryCache.clear();
      const db = await this._openIDB();
      if (db) {
        await new Promise((resolve) => {
          try {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch (_) {
            resolve();
          }
        });
      }
    }

    async getStorageStats() {
      const manifest = await this.listCacheManifest();
      const cacheBytes = manifest.reduce((acc, item) => acc + (item.byteSize || 0), 0);
      const vaultBytes = JSON.stringify(this.vault).length;
      return {
        schemaVersion: this.vault.schemaVersion,
        vaultBytes,
        cacheEntries: manifest.length,
        cacheBytes,
        totalBytes: vaultBytes + cacheBytes,
        locationsCount: this.vault.locations.length,
        archivedObsCount: this.vault.observationsArchive.length,
        alertsHistoryCount: this.vault.alertsHistory.length,
        spotterReportsCount: this.vault.spotterReports.length,
        verificationLogsCount: this.vault.verificationLogs.length
      };
    }
  }

  global.AtmosphereStorageEngine = StorageEngine;
  global.AtmosphereStorage = new StorageEngine();
  global.AtmosphereMigrateVault = migrateVault;
})(typeof window !== 'undefined' ? window : globalThis);
