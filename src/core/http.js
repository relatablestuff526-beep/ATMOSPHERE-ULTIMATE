/* ============================================================================
 * ATMOSPHERE ULTIMATE — Resilient Data Acquisition & Provenance Engine
 * Deduplication, TTL Cache, Offline Fallback, Rate-Limit Guard & Native Proxy
 * ============================================================================ */

(function (global) {
  'use strict';

  const inFlight = new Map();
  const telemetryLog = [];
  let nativeReqCounter = 1;
  const pendingNativeCallbacks = new Map();

  // Native iOS URLSession callback receiver (invoked by src/ios/main.m)
  global.__atmosphereNativeFetchCallback = function (reqId, payload) {
    const entry = pendingNativeCallbacks.get(reqId);
    if (!entry) return;
    pendingNativeCallbacks.delete(reqId);
    clearTimeout(entry.timer);
    if (payload && payload.error) {
      entry.reject(new Error(payload.error));
    } else {
      entry.resolve(payload);
    }
  };

  function base64ToUint8Array(b64) {
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function uint8ArrayToBase64(bytes) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes).toString('base64');
    }
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function computeFreshness(ageSec, ttlSec, fromOfflineFallback) {
    if (fromOfflineFallback) return 'OFFLINE_CACHE';
    if (ageSec <= ttlSec * 1.5) return 'FRESH';
    if (ageSec <= ttlSec * 4) return 'AGING';
    return 'STALE';
  }

  function buildProvenance(sourceId, opts) {
    const reg =
      (global.AtmosphereConfig &&
        global.AtmosphereConfig.SOURCES_REGISTRY &&
        global.AtmosphereConfig.SOURCES_REGISTRY[sourceId]) || {
        name: sourceId,
        host: 'external',
        official: false,
        license: 'Public Data',
        ttlSec: 300
      };
    const now = Date.now();
    const fetchedMs = opts.fetchedAtMs || now;
    const issuedMs = opts.issuedAt ? Date.parse(opts.issuedAt) : NaN;
    const refMs = Number.isFinite(issuedMs) ? issuedMs : fetchedMs;
    const ageSec = Math.max(0, Math.round((now - refMs) / 1000));
    const ttlSec = opts.ttlSec || reg.ttlSec || 300;
    return {
      sourceId,
      sourceName: reg.name,
      official: Boolean(reg.official),
      license: reg.license,
      url: opts.url || '',
      issuedAt: Number.isFinite(issuedMs) ? new Date(issuedMs).toISOString() : (opts.issuedAt || null),
      fetchedAt: new Date(fetchedMs).toISOString(),
      ageSec,
      ageHuman: formatAge(ageSec),
      freshness: opts.error ? 'ERROR' : computeFreshness(ageSec, ttlSec, opts.offlineFallback),
      fromCache: Boolean(opts.fromCache),
      offlineFallback: Boolean(opts.offlineFallback),
      uncertainty: opts.uncertainty || null,
      error: opts.error || null
    };
  }

  function formatAge(sec) {
    if (!Number.isFinite(sec) || sec < 0) return 'unknown';
    if (sec < 60) return `${sec}s ago`;
    if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
    if (sec < 86400) return `${(sec / 3600).toFixed(1)}h ago`;
    return `${(sec / 86400).toFixed(1)}d ago`;
  }

  async function rawNetworkFetch(url, responseType, timeoutMs, headers) {
    // Prefer native iOS NSURLSession bridge when running inside Atmosphere.app on iOS
    // (eliminates all WKWebView file:// CORS limitations on AWC, NDBC, SPC HTML, etc.)
    const hasNativeFetch =
      global.__NATIVE_IOS__ &&
      global.webkit &&
      global.webkit.messageHandlers &&
      global.webkit.messageHandlers.nativeBridge &&
      global.__NATIVE_FETCH_SUPPORTED__;

    if (hasNativeFetch) {
      const reqId = `req_${nativeReqCounter++}_${Date.now()}`;
      const res = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingNativeCallbacks.delete(reqId);
          reject(new Error(`Native request timed out after ${timeoutMs}ms`));
        }, timeoutMs);
        pendingNativeCallbacks.set(reqId, { resolve, reject, timer });
        global.webkit.messageHandlers.nativeBridge.postMessage({
          action: 'nativeFetch',
          reqId,
          url,
          binary: responseType === 'arraybuffer',
          headers: headers || {}
        });
      });

      if (res.status < 200 || res.status >= 300) {
        const err = new Error(`HTTP ${res.status} from ${url}`);
        err.status = res.status;
        throw err;
      }
      if (responseType === 'arraybuffer') {
        const bytes = base64ToUint8Array(res.base64 || '');
        return { data: bytes.buffer, byteSize: bytes.byteLength, status: res.status };
      }
      const text = res.body || '';
      if (responseType === 'json') {
        return { data: JSON.parse(text), byteSize: text.length, status: res.status };
      }
      return { data: text, byteSize: text.length, status: res.status };
    }

    // Standard Fetch API (Browser / Node.js / WKWebView CORS endpoints)
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const reqHeaders = Object.assign({}, headers || {});
      // In Node.js tests, send descriptive User-Agent required by api.weather.gov;
      // in browsers, User-Agent is managed by the browser engine.
      if (typeof window === 'undefined' && !reqHeaders['User-Agent']) {
        reqHeaders['User-Agent'] =
          (global.AtmosphereConfig && global.AtmosphereConfig.APP_META.userAgent) ||
          'AtmosphereUltimate/1.0';
      }
      const resp = await fetch(url, {
        method: 'GET',
        headers: reqHeaders,
        signal: ctrl ? ctrl.signal : undefined
      });
      if (resp.status === 429) {
        const err = new Error('Rate limit exceeded (HTTP 429) — backing off to preserve provider quota');
        err.status = 429;
        throw err;
      }
      if (!resp.ok) {
        const err = new Error(`HTTP ${resp.status} (${resp.statusText || 'Request failed'})`);
        err.status = resp.status;
        throw err;
      }
      if (responseType === 'arraybuffer') {
        const buf = await resp.arrayBuffer();
        return { data: buf, byteSize: buf.byteLength, status: resp.status };
      }
      const text = await resp.text();
      if (responseType === 'json') {
        return { data: JSON.parse(text), byteSize: text.length, status: resp.status };
      }
      return { data: text, byteSize: text.length, status: resp.status };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchWithProvenance(url, options) {
    const opts = Object.assign(
      {
        sourceId: 'NWS_API',
        responseType: 'json', // 'json' | 'text' | 'arraybuffer'
        ttlSec: null,
        forceRefresh: false,
        timeoutMs: 14000,
        retries: 1,
        headers: {},
        extractIssuedAt: null,
        uncertainty: null
      },
      options || {}
    );

    const storage = global.AtmosphereStorage;
    const reg =
      (global.AtmosphereConfig &&
        global.AtmosphereConfig.SOURCES_REGISTRY &&
        global.AtmosphereConfig.SOURCES_REGISTRY[opts.sourceId]) || { ttlSec: 300 };
    const ttlSec = opts.ttlSec != null ? opts.ttlSec : (reg.ttlSec || 300);
    const cacheKey = `${opts.responseType}:${url}`;

    const isOfflineSim =
      (storage && storage.getPreferences().offlineSimulate) ||
      (typeof navigator !== 'undefined' && navigator.onLine === false);

    const cached = storage ? await storage.getCacheEntry(cacheKey) : null;

    const unpackCached = (c) => {
      if (!c) return null;
      if (opts.responseType === 'arraybuffer' && typeof c.payloadB64 === 'string') {
        return base64ToUint8Array(c.payloadB64).buffer;
      }
      return c.payload;
    };

    // 1. Offline mode: serve cached snapshot honestly marked as OFFLINE_CACHE, or report offline error
    if (isOfflineSim) {
      if (cached) {
        return {
          ok: true,
          data: unpackCached(cached),
          provenance: buildProvenance(opts.sourceId, {
            url,
            ttlSec,
            issuedAt: cached.issuedAt,
            fetchedAtMs: cached.storedAt,
            fromCache: true,
            offlineFallback: true,
            uncertainty: opts.uncertainty
          })
        };
      }
      throw new Error(`Offline mode active and no cached data exists for ${opts.sourceId}`);
    }

    // 2. Fresh cache hit
    if (cached && !opts.forceRefresh) {
      const ageSec = (Date.now() - cached.storedAt) / 1000;
      if (ageSec <= ttlSec) {
        return {
          ok: true,
          data: unpackCached(cached),
          provenance: buildProvenance(opts.sourceId, {
            url,
            ttlSec,
            issuedAt: cached.issuedAt,
            fetchedAtMs: cached.storedAt,
            fromCache: true,
            offlineFallback: false,
            uncertainty: opts.uncertainty
          })
        };
      }
    }

    // 3. Request deduplication for concurrent callers
    if (inFlight.has(cacheKey)) {
      return inFlight.get(cacheKey);
    }

    const task = (async () => {
      let lastErr = null;
      const started = Date.now();
      for (let attempt = 0; attempt <= opts.retries; attempt++) {
        try {
          const result = await rawNetworkFetch(url, opts.responseType, opts.timeoutMs, opts.headers);
          let issuedAt = null;
          if (typeof opts.extractIssuedAt === 'function') {
            try { issuedAt = opts.extractIssuedAt(result.data); } catch (_) {}
          }

          if (storage) {
            const cacheRecord = {
              sourceId: opts.sourceId,
              url,
              ttlSec,
              issuedAt,
              byteSize: result.byteSize,
              storedAt: Date.now()
            };
            if (opts.responseType === 'arraybuffer') {
              cacheRecord.payloadB64 = uint8ArrayToBase64(new Uint8Array(result.data));
            } else {
              cacheRecord.payload = result.data;
            }
            await storage.setCacheEntry(cacheKey, cacheRecord);
          }

          telemetryLog.unshift({
            ts: new Date().toISOString(),
            sourceId: opts.sourceId,
            url,
            status: result.status,
            durationMs: Date.now() - started,
            bytes: result.byteSize,
            ok: true
          });
          if (telemetryLog.length > 150) telemetryLog.length = 150;

          return {
            ok: true,
            data: result.data,
            provenance: buildProvenance(opts.sourceId, {
              url,
              ttlSec,
              issuedAt,
              fetchedAtMs: Date.now(),
              fromCache: false,
              offlineFallback: false,
              uncertainty: opts.uncertainty
            })
          };
        } catch (err) {
          lastErr = err;
          if (err && (err.status === 404 || err.status === 429)) break; // Respect 404 and 429 rate-limit backoff
          if (attempt < opts.retries) {
            await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
          }
        }
      }

      telemetryLog.unshift({
        ts: new Date().toISOString(),
        sourceId: opts.sourceId,
        url,
        status: (lastErr && lastErr.status) || 0,
        durationMs: Date.now() - started,
        bytes: 0,
        ok: false,
        error: lastErr ? lastErr.message : 'Request failed'
      });
      if (telemetryLog.length > 150) telemetryLog.length = 150;

      // Stale-on-error fallback with explicit STALE / OFFLINE_CACHE provenance warning
      if (cached) {
        return {
          ok: true,
          data: unpackCached(cached),
          networkWarning: lastErr ? lastErr.message : 'Upstream service unavailable',
          provenance: buildProvenance(opts.sourceId, {
            url,
            ttlSec,
            issuedAt: cached.issuedAt,
            fetchedAtMs: cached.storedAt,
            fromCache: true,
            offlineFallback: true,
            uncertainty: `Live refresh failed (${lastErr ? lastErr.message : 'error'}); displaying cached data.`
          })
        };
      }

      throw lastErr || new Error(`Failed to load ${url}`);
    })();

    inFlight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      inFlight.delete(cacheKey);
    }
  }

  function getTelemetryLog() {
    return telemetryLog.slice();
  }

  global.AtmosphereHTTP = {
    fetchWithProvenance,
    buildProvenance,
    formatAge,
    getTelemetryLog,
    base64ToUint8Array,
    uint8ArrayToBase64
  };
})(typeof window !== 'undefined' ? window : globalThis);
