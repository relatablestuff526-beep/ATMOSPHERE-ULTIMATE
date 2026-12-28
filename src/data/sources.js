/* ============================================================================
 * ATMOSPHERE ULTIMATE — Live Authoritative Meteorological Data Connectors
 * Integrates 20+ NOAA, NWS, NEXRAD, GOES, SPC, NHC, NWPS, CO-OPS, SWPC, USGS,
 * NIFC, NASA EONET, IEM, ECCC, RainViewer & Open-Meteo endpoints.
 * ============================================================================ */

(function (global) {
  'use strict';

  const HTTP = () => global.AtmosphereHTTP;
  const Storage = () => global.AtmosphereStorage;

  const cToF = (c) => (c == null || !Number.isFinite(c) ? null : Number(((c * 9) / 5 + 32).toFixed(1)));
  const mpsToMph = (m) => (m == null || !Number.isFinite(m) ? null : Number((m * 2.236936).toFixed(1)));
  const kmhToMph = (k) => (k == null || !Number.isFinite(k) ? null : Number((k * 0.621371).toFixed(1)));
  const paToInHg = (pa) => (pa == null || !Number.isFinite(pa) ? null : Number((pa * 0.0002953).toFixed(2)));
  const paToHpa = (pa) => (pa == null || !Number.isFinite(pa) ? null : Number((pa / 100.0).toFixed(1)));
  const mToMi = (m) => (m == null || !Number.isFinite(m) ? null : Number((m / 1609.344).toFixed(1)));
  const mmToIn = (mm) => (mm == null || !Number.isFinite(mm) ? null : Number((mm / 25.4).toFixed(2)));

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371.0;
    const toRad = Math.PI / 180.0;
    const dLat = (lat2 - lat1) * toRad;
    const dLon = (lon2 - lon1) * toRad;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Point-in-polygon ray-casting for GeoJSON Polygon / MultiPolygon
  function pointInGeoJsonGeometry(lat, lon, geom) {
    if (!geom || !geom.coordinates) return false;
    const insideRing = (ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], yi = ring[i][1];
        const xj = ring[j][0], yj = ring[j][1];
        const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    };
    if (geom.type === 'Polygon') {
      return insideRing(geom.coordinates[0] || []);
    }
    if (geom.type === 'MultiPolygon') {
      return geom.coordinates.some((poly) => insideRing(poly[0] || []));
    }
    return false;
  }

  // 1. Official NWS Forecast, Hourly, Gridpoints & ASOS Observation Bundle
  async function fetchNwsLocationBundle(loc, forceRefresh) {
    const lat = Number(loc.lat.toFixed(4));
    const lon = Number(loc.lon.toFixed(4));

    // Check if coordinates are in US NWS coverage; outside US gracefully fall back to Open-Meteo + ECCC
    let pointsRes = null;
    try {
      pointsRes = await HTTP().fetchWithProvenance(`https://api.weather.gov/points/${lat},${lon}`, {
        sourceId: 'NWS_API',
        ttlSec: 3600,
        forceRefresh
      });
    } catch (err) {
      return fetchInternationalFallbackBundle(loc, forceRefresh, err.message);
    }

    const props = (pointsRes.data && pointsRes.data.properties) || {};
    const wfo = props.gridId || loc.wfo || 'DTX';
    const forecastUrl = props.forecast;
    const hourlyUrl = props.forecastHourly;
    const gridDataUrl = props.forecastGridData;
    const stationsUrl = props.observationStations;

    const [fcstRes, hrlyRes, gridRes] = await Promise.all([
      forecastUrl
        ? HTTP().fetchWithProvenance(forecastUrl, {
            sourceId: 'NWS_API',
            ttlSec: 900,
            forceRefresh,
            extractIssuedAt: (d) => d && d.properties && (d.properties.updateTime || d.properties.generatedAt)
          }).catch(() => null)
        : Promise.resolve(null),
      hourlyUrl
        ? HTTP().fetchWithProvenance(hourlyUrl, {
            sourceId: 'NWS_API',
            ttlSec: 900,
            forceRefresh,
            extractIssuedAt: (d) => d && d.properties && (d.properties.updateTime || d.properties.generatedAt)
          }).catch(() => null)
        : Promise.resolve(null),
      gridDataUrl
        ? HTTP().fetchWithProvenance(gridDataUrl, {
            sourceId: 'NWS_API',
            ttlSec: 1200,
            forceRefresh,
            extractIssuedAt: (d) => d && d.properties && d.properties.updateTime
          }).catch(() => null)
        : Promise.resolve(null)
    ]);

    // Resolve nearest ASOS station if not preconfigured
    let stationId = loc.asos || null;
    if (!stationId && stationsUrl) {
      try {
        const stRes = await HTTP().fetchWithProvenance(stationsUrl, { sourceId: 'NWS_API', ttlSec: 3600 });
        const firstFeature = stRes.data && stRes.data.features && stRes.data.features[0];
        if (firstFeature && firstFeature.properties) {
          stationId = firstFeature.properties.stationIdentifier;
        }
      } catch (_) {}
    }
    stationId = stationId || 'KDTW';

    let obsRes = null;
    try {
      obsRes = await HTTP().fetchWithProvenance(
        `https://api.weather.gov/stations/${stationId}/observations/latest`,
        {
          sourceId: 'NWS_API',
          ttlSec: 300,
          forceRefresh,
          extractIssuedAt: (d) => d && d.properties && d.properties.timestamp
        }
      );
    } catch (_) {}

    const obsP = (obsRes && obsRes.data && obsRes.data.properties) || null;
    const tempC = obsP && obsP.temperature ? obsP.temperature.value : null;
    const dwpc = obsP && obsP.dewpoint ? obsP.dewpoint.value : null;
    const rh = obsP && obsP.relativeHumidity && obsP.relativeHumidity.value != null
      ? Number(obsP.relativeHumidity.value.toFixed(0))
      : null;
    const windKmh = obsP && obsP.windSpeed ? obsP.windSpeed.value : null;
    const windGustKmh = obsP && obsP.windGust ? obsP.windGust.value : null;
    const windDir = obsP && obsP.windDirection ? obsP.windDirection.value : null;
    const slpPa = obsP && obsP.seaLevelPressure ? obsP.seaLevelPressure.value : null;
    const visM = obsP && obsP.visibility ? obsP.visibility.value : null;

    const currentObs = obsP
      ? {
          station: stationId,
          timestamp: obsP.timestamp,
          description: obsP.textDescription || 'Observed',
          rawMetar: obsP.rawMessage || '',
          tempC: tempC != null ? Number(tempC.toFixed(1)) : null,
          tempF: cToF(tempC),
          dewpointC: dwpc != null ? Number(dwpc.toFixed(1)) : null,
          dewpointF: cToF(dwpc),
          rhPct: rh,
          windMph: kmhToMph(windKmh),
          windGustMph: kmhToMph(windGustKmh),
          windDirDeg: windDir,
          pressureHpa: paToHpa(slpPa),
          pressureInHg: paToInHg(slpPa),
          visibilityMi: mToMi(visM),
          heatIndexF: cToF(obsP.heatIndex ? obsP.heatIndex.value : null),
          windChillF: cToF(obsP.windChill ? obsP.windChill.value : null)
        }
      : null;

    if (currentObs && currentObs.timestamp && Storage()) {
      Storage().archiveObservation(currentObs);
    }

    // Extract quantitative grid series (snowfall, ice, thunder prob, fire weather)
    const gp = (gridRes && gridRes.data && gridRes.data.properties) || {};
    const sumGridFirstHours = (seriesObj, maxItems, scale) => {
      if (!seriesObj || !Array.isArray(seriesObj.values) || !seriesObj.values.length) return null;
      let total = 0;
      let count = 0;
      for (const v of seriesObj.values.slice(0, maxItems || 8)) {
        if (v && typeof v.value === 'number' && Number.isFinite(v.value)) {
          total += v.value * (scale || 1);
          count++;
        }
      }
      return count ? Number(total.toFixed(2)) : null;
    };
    const maxGridFirstHours = (seriesObj, maxItems) => {
      if (!seriesObj || !Array.isArray(seriesObj.values) || !seriesObj.values.length) return null;
      let mx = -Infinity;
      for (const v of seriesObj.values.slice(0, maxItems || 8)) {
        if (v && typeof v.value === 'number' && v.value > mx) mx = v.value;
      }
      return mx === -Infinity ? null : mx;
    };

    const gridDiagnostics = {
      snowNext48hIn: sumGridFirstHours(gp.snowfallAmount, 8, 1 / 25.4), // NWS grid snowfallAmount is mm
      iceNext48hIn: sumGridFirstHours(gp.iceAccumulation, 8, 1 / 25.4),
      qpfNext48hIn: sumGridFirstHours(gp.quantitativePrecipitation, 8, 1 / 25.4),
      maxThunderProbPct: maxGridFirstHours(gp.probabilityOfThunder, 12),
      maxLightningLevel: maxGridFirstHours(gp.lightningActivityLevel, 8),
      maxHainesIndex: maxGridFirstHours(gp.hainesIndex, 8),
      mixingHeightFt:
        gp.mixingHeight && gp.mixingHeight.values && gp.mixingHeight.values[0] && gp.mixingHeight.values[0].value != null
          ? Math.round(gp.mixingHeight.values[0].value * 3.28084)
          : null
    };

    return {
      isNwsOfficial: true,
      wfo,
      radarStation: props.radarStation || loc.radar || 'KDTX',
      timeZone: props.timeZone || 'America/Detroit',
      currentObs,
      periods: (fcstRes && fcstRes.data && fcstRes.data.properties && fcstRes.data.properties.periods) || [],
      hourly: (hrlyRes && hrlyRes.data && hrlyRes.data.properties && hrlyRes.data.properties.periods) || [],
      gridDiagnostics,
      provenance: (obsRes && obsRes.provenance) || (fcstRes && fcstRes.provenance) || pointsRes.provenance
    };
  }

  // Fallback for non-US locations (e.g. Windsor ON / global) using Open-Meteo
  async function fetchInternationalFallbackBundle(loc, forceRefresh, nwsNote) {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
      `&current=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code` +
      `&hourly=temperature_2m,precipitation_probability,precipitation,snowfall,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum&timezone=auto`;
    const res = await HTTP().fetchWithProvenance(url, {
      sourceId: 'OPEN_METEO_NWP',
      ttlSec: 600,
      forceRefresh,
      uncertainty: `Outside US NWS grid (${nwsNote || 'non-US coordinate'}); displaying Open-Meteo NWP guidance.`
    });
    const cur = (res.data && res.data.current) || {};
    const currentObs = {
      station: 'OPEN-METEO-GRID',
      timestamp: cur.time || new Date().toISOString(),
      description: `WMO Code ${cur.weather_code != null ? cur.weather_code : '--'}`,
      rawMetar: '',
      tempC: cur.temperature_2m,
      tempF: cToF(cur.temperature_2m),
      dewpointC: cur.dew_point_2m,
      dewpointF: cToF(cur.dew_point_2m),
      rhPct: cur.relative_humidity_2m,
      windMph: kmhToMph(cur.wind_speed_10m),
      windGustMph: kmhToMph(cur.wind_gusts_10m),
      windDirDeg: cur.wind_direction_10m,
      pressureHpa: cur.pressure_msl,
      pressureInHg: cur.pressure_msl ? Number((cur.pressure_msl * 0.02953).toFixed(2)) : null,
      visibilityMi: null
    };

    const hr = (res.data && res.data.hourly) || {};
    const hourly = (hr.time || []).slice(0, 48).map((t, idx) => ({
      startTime: t,
      temperature: cToF(hr.temperature_2m[idx]),
      temperatureUnit: 'F',
      probabilityOfPrecipitation: { value: hr.precipitation_probability ? hr.precipitation_probability[idx] : 0 },
      windSpeed: `${kmhToMph(hr.wind_speed_10m[idx]) || 0} mph`,
      shortForecast: hr.precipitation[idx] > 0 ? 'Precipitation' : 'Model Guidance'
    }));

    const dy = (res.data && res.data.daily) || {};
    const periods = (dy.time || []).map((t, idx) => ({
      name: t,
      temperature: cToF(dy.temperature_2m_max[idx]),
      temperatureUnit: 'F',
      shortForecast: `Low ${cToF(dy.temperature_2m_min[idx])}°F · Precip ${mmToIn(dy.precipitation_sum[idx])}"`,
      detailedForecast: `Model guidance range ${cToF(dy.temperature_2m_min[idx])}°F to ${cToF(dy.temperature_2m_max[idx])}°F.`
    }));

    return {
      isNwsOfficial: false,
      wfo: loc.wfo || 'INTL',
      radarStation: loc.radar || 'KDTX',
      currentObs,
      periods,
      hourly,
      gridDiagnostics: {
        snowNext48hIn: dy.snowfall_sum ? Number(((dy.snowfall_sum[0] + (dy.snowfall_sum[1] || 0)) / 2.54).toFixed(1)) : 0,
        iceNext48hIn: null,
        qpfNext48hIn: dy.precipitation_sum ? mmToIn((dy.precipitation_sum[0] || 0) + (dy.precipitation_sum[1] || 0)) : 0,
        maxThunderProbPct: null,
        maxLightningLevel: null,
        maxHainesIndex: null,
        mixingHeightFt: null
      },
      provenance: res.provenance
    };
  }

  // 2. Official NWS Severe Weather Alerts (Local Point + Downriver MI + Regional/National)
  async function fetchSevereAlertsBundle(loc, stateFilter, forceRefresh) {
    const state = (stateFilter || 'MI').toUpperCase();
    const [pointRes, stateRes, flatRockRes] = await Promise.all([
      HTTP()
        .fetchWithProvenance(`https://api.weather.gov/alerts/active?point=${loc.lat.toFixed(4)},${loc.lon.toFixed(4)}`, {
          sourceId: 'NWS_API',
          ttlSec: 120,
          forceRefresh,
          extractIssuedAt: (d) => d && d.updated
        })
        .catch(() => null),
      HTTP()
        .fetchWithProvenance(`https://api.weather.gov/alerts/active?area=${state}`, {
          sourceId: 'NWS_API',
          ttlSec: 120,
          forceRefresh,
          extractIssuedAt: (d) => d && d.updated
        })
        .catch(() => null),
      HTTP()
        .fetchWithProvenance(`https://api.weather.gov/alerts/active?point=42.0964,-83.2888`, {
          sourceId: 'NWS_API',
          ttlSec: 120,
          forceRefresh
        })
        .catch(() => null)
    ]);

    const normalizeFeature = (f) => {
      const p = f.properties || {};
      return {
        id: f.id || p.id,
        event: p.event || 'Weather Alert',
        severity: p.severity || 'Unknown',
        urgency: p.urgency || 'Unknown',
        certainty: p.certainty || 'Unknown',
        headline: p.headline || p.event,
        description: p.description || '',
        instruction: p.instruction || '',
        areaDesc: p.areaDesc || '',
        senderName: p.senderName || 'National Weather Service',
        sent: p.sent,
        effective: p.effective,
        onset: p.onset,
        expires: p.expires || p.ends,
        vtec: (p.parameters && p.parameters.VTEC && p.parameters.VTEC[0]) || null,
        sameCodes: (p.geocode && p.geocode.SAME) || [],
        ugcCodes: (p.geocode && p.geocode.UGC) || [],
        geometry: f.geometry || null,
        isOfficialNws: true
      };
    };

    const localAlerts = ((pointRes && pointRes.data && pointRes.data.features) || []).map(normalizeFeature);
    const stateAlerts = ((stateRes && stateRes.data && stateRes.data.features) || []).map(normalizeFeature);
    const downriverAlerts = ((flatRockRes && flatRockRes.data && flatRockRes.data.features) || []).map(normalizeFeature);

    if (Storage()) {
      Storage().archiveAlerts(localAlerts.concat(downriverAlerts).concat(stateAlerts.slice(0, 30)));
    }

    return {
      localAlerts,
      downriverAlerts,
      stateAlerts,
      stateCode: state,
      provenance:
        (stateRes && stateRes.provenance) ||
        (pointRes && pointRes.provenance) ||
        HTTP().buildProvenance('NWS_API', { url: 'https://api.weather.gov/alerts/active' })
    };
  }

  // 3. Storm Prediction Center (SPC) Day 1-3 Convective & Fire Outlooks
  async function fetchSpcOutlooks(loc, forceRefresh) {
    const urls = {
      day1: 'https://www.spc.noaa.gov/products/outlook/day1otlk_cat.nolyr.geojson',
      day2: 'https://www.spc.noaa.gov/products/outlook/day2otlk_cat.nolyr.geojson',
      day3: 'https://www.spc.noaa.gov/products/outlook/day3otlk_cat.nolyr.geojson',
      fire1: 'https://www.spc.noaa.gov/products/fire_wx/day1fw_cat.nolyr.geojson'
    };

    const [d1, d2, d3, fw1] = await Promise.all([
      HTTP().fetchWithProvenance(urls.day1, { sourceId: 'NOAA_SPC', ttlSec: 900, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance(urls.day2, { sourceId: 'NOAA_SPC', ttlSec: 900, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance(urls.day3, { sourceId: 'NOAA_SPC', ttlSec: 900, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance(urls.fire1, { sourceId: 'NOAA_SPC', ttlSec: 1200, forceRefresh }).catch(() => null)
    ]);

    const evalPointRisk = (fc, lat, lon) => {
      if (!fc || !Array.isArray(fc.features)) return { label: 'No Thunderstorm / General', code: 'NONE', dn: 0 };
      let best = { label: 'No Severe Risk Area', code: 'NONE', dn: 0, fill: '#334155' };
      for (const feat of fc.features) {
        if (pointInGeoJsonGeometry(lat, lon, feat.geometry)) {
          const p = feat.properties || {};
          const dn = Number(p.DN || 0);
          if (dn >= best.dn) {
            best = {
              label: p.LABEL2 || p.LABEL || 'General Thunderstorms',
              code: p.LABEL || 'TSTM',
              dn,
              fill: p.fill || '#22c55e',
              valid: p.VALID || '',
              issue: p.ISSUE || ''
            };
          }
        }
      }
      return best;
    };

    return {
      day1GeoJson: d1 && d1.data,
      day2GeoJson: d2 && d2.data,
      day3GeoJson: d3 && d3.data,
      fireDay1GeoJson: fw1 && fw1.data,
      localDay1Risk: evalPointRisk(d1 && d1.data, loc.lat, loc.lon),
      localDay2Risk: evalPointRisk(d2 && d2.data, loc.lat, loc.lon),
      localDay3Risk: evalPointRisk(d3 && d3.data, loc.lat, loc.lon),
      downriverDay1Risk: evalPointRisk(d1 && d1.data, 42.0964, -83.2888),
      provenance:
        (d1 && d1.provenance) || HTTP().buildProvenance('NOAA_SPC', { url: urls.day1 })
    };
  }

  // 4. Official NWS WFO Text Products (AFD, HWO, SPS, LSR, CLI) — Default WFO DTX
  async function fetchWfoProduct(wfo, productType, forceRefresh) {
    const office = (wfo || 'DTX').toUpperCase();
    const type = (productType || 'AFD').toUpperCase();
    const listUrl = `https://api.weather.gov/products/types/${type}/locations/${office}`;
    const listRes = await HTTP().fetchWithProvenance(listUrl, {
      sourceId: 'NWS_API',
      ttlSec: 600,
      forceRefresh
    });

    const items = (listRes.data && listRes.data['@graph']) || [];
    if (!items.length) {
      return {
        available: false,
        wfo: office,
        productType: type,
        issuanceTime: null,
        productText: `No recent ${type} bulletins are currently posted by NWS ${office}.`,
        provenance: listRes.provenance
      };
    }

    const latestIdUrl = items[0]['@id'] || `https://api.weather.gov/products/${items[0].id}`;
    const prodRes = await HTTP().fetchWithProvenance(latestIdUrl, {
      sourceId: 'NWS_API',
      ttlSec: 900,
      forceRefresh,
      extractIssuedAt: (d) => d && d.issuanceTime
    });

    return {
      available: true,
      wfo: office,
      productType: type,
      issuanceTime: prodRes.data && prodRes.data.issuanceTime,
      issuingOffice: prodRes.data && prodRes.data.issuingOffice,
      productName: (prodRes.data && prodRes.data.productName) || type,
      productText: (prodRes.data && prodRes.data.productText) || '',
      provenance: prodRes.provenance
    };
  }

  // 5. Sounding Profile Acquisition: Observed IEM RAOB (KDTX) + Model-Derived Vertical Profiles
  async function fetchObservedRaobSounding(stationId, forceRefresh) {
    const st = (stationId || 'KDTX').toUpperCase();
    // Try last 4 standard 12-hour synoptic upper-air launch times (00Z / 12Z)
    const now = new Date();
    const baseHour = now.getUTCHours() >= 13 ? 12 : 0;
    const baseTime = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), baseHour, 0, 0);

    for (let step = 0; step < 4; step++) {
      const dt = new Date(baseTime - step * 12 * 3600000);
      const ts =
        `${dt.getUTCFullYear()}` +
        `${String(dt.getUTCMonth() + 1).padStart(2, '0')}` +
        `${String(dt.getUTCDate()).padStart(2, '0')}` +
        `${String(dt.getUTCHours()).padStart(2, '0')}00`;
      const url = `https://mesonet.agron.iastate.edu/json/raob.py?ts=${ts}&station=${st}`;
      try {
        const res = await HTTP().fetchWithProvenance(url, {
          sourceId: 'IEM_MESONET',
          ttlSec: 1800,
          forceRefresh: forceRefresh && step === 0,
          extractIssuedAt: (d) => d && d.profiles && d.profiles[0] && d.profiles[0].valid
        });
        const prof = res.data && res.data.profiles && res.data.profiles[0];
        if (prof && Array.isArray(prof.profile) && prof.profile.length >= 6) {
          const validCount = prof.profile.filter((p) => p.tmpc != null && p.pres != null).length;
          if (validCount >= 6) {
            return {
              sourceType: 'OBSERVED_RADIOSONDE',
              station: prof.station || st,
              validTime: prof.valid,
              levels: prof.profile,
              provenance: res.provenance
            };
          }
        }
      } catch (_) {}
    }
    throw new Error(`No recent radiosonde (RAOB) launch found for station ${st} in the past 48 hours`);
  }

  async function fetchModelSounding(lat, lon, forecastHourOffset, forceRefresh) {
    const pLevels = [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150];
    const vars = [];
    for (const p of pLevels) {
      vars.push(
        `temperature_${p}hPa`,
        `dew_point_${p}hPa`,
        `wind_speed_${p}hPa`,
        `wind_direction_${p}hPa`,
        `geopotential_height_${p}hPa`
      );
    }
    vars.push('surface_pressure');
    const url =
      `https://api.open-meteo.com/v1/gfs?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&hourly=${vars.join(',')}&wind_speed_unit=kn&forecast_days=2`;

    const res = await HTTP().fetchWithProvenance(url, {
      sourceId: 'OPEN_METEO_NWP',
      ttlSec: 900,
      retries: 2,
      forceRefresh,
      uncertainty: 'Model-derived NCEP GFS/HRRR hybrid vertical pressure-level profile (not an official radiosonde observation).'
    });

    const hr = (res.data && res.data.hourly) || {};
    const times = hr.time || [];
    const nowMs = Date.now();
    let baseIdx = 0;
    for (let i = 0; i < times.length; i++) {
      if (Date.parse(times[i] + 'Z') >= nowMs - 1800000) {
        baseIdx = i;
        break;
      }
    }
    const idx = Math.min(times.length - 1, Math.max(0, baseIdx + (forecastHourOffset || 0)));
    const sfcPres = (hr.surface_pressure && hr.surface_pressure[idx]) || 1015;

    const levels = [];
    for (const p of pLevels) {
      if (p > sfcPres + 8) continue;
      levels.push({
        pres: p,
        hght: hr[`geopotential_height_${p}hPa`] ? hr[`geopotential_height_${p}hPa`][idx] : null,
        tmpc: hr[`temperature_${p}hPa`] ? hr[`temperature_${p}hPa`][idx] : null,
        dwpc: hr[`dew_point_${p}hPa`] ? hr[`dew_point_${p}hPa`][idx] : null,
        sknt: hr[`wind_speed_${p}hPa`] ? hr[`wind_speed_${p}hPa`][idx] : null,
        drct: hr[`wind_direction_${p}hPa`] ? hr[`wind_direction_${p}hPa`][idx] : null
      });
    }

    return {
      sourceType: 'MODEL_SOUNDING_NCEP_GFS_HRRR',
      station: `${lat.toFixed(2)}N, ${lon.toFixed(2)}E (+${forecastHourOffset || 0}h)`,
      validTime: times[idx] ? `${times[idx]}:00Z` : new Date().toISOString(),
      levels,
      provenance: res.provenance
    };
  }

  // 6a. Lightweight Applied Diagnostics (Solar GHI/DNI, Soil Temp/Moisture, ET0) — 1x quota weight
  async function fetchAppliedDiagnostics(lat, lon, forceRefresh) {
    const diagUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&hourly=shortwave_radiation,direct_normal_irradiance,et0_fao_evapotranspiration,soil_temperature_0cm,soil_moisture_0_to_1cm` +
      `&temperature_unit=fahrenheit&forecast_days=2`;
    const diagRes = await HTTP().fetchWithProvenance(diagUrl, {
      sourceId: 'OPEN_METEO_NWP',
      ttlSec: 1800,
      retries: 0,
      forceRefresh
    });
    return {
      diagnosticsHourly: (diagRes && diagRes.data && diagRes.data.hourly) || {},
      provenance: diagRes.provenance
    };
  }

  // 6b. Multi-Model NWP Laboratory (GFS/HRRR, ECMWF IFS, ECCC GEM, DWD ICON)
  async function fetchMultiModelLaboratory(lat, lon, forceRefresh) {
    const multiUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&hourly=temperature_2m,precipitation,snowfall,wind_speed_10m,wind_gusts_10m,cape,pressure_msl` +
      `&models=gfs_seamless,ecmwf_ifs025,gem_seamless,icon_seamless` +
      `&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&forecast_days=4`;

    const multiRes = await HTTP().fetchWithProvenance(multiUrl, {
      sourceId: 'OPEN_METEO_NWP',
      ttlSec: 1800,
      retries: 0,
      forceRefresh,
      uncertainty: 'Raw numerical weather prediction model outputs (GFS/HRRR, ECMWF IFS, ECCC GEM, DWD ICON) — not official human-edited NWS forecasts.'
    });

    return {
      hourlyModels: (multiRes.data && multiRes.data.hourly) || {},
      provenance: multiRes.provenance
    };
  }

  // 7. Hydrology & Flood Monitoring (NOAA NWPS River Gauges)
  async function fetchHydrologyGauges(gaugeIds, forceRefresh) {
    const ids = Array.from(new Set((gaugeIds && gaugeIds.length ? gaugeIds : ['ANNM4', 'DETM4', 'MONM4', 'FLTM4']).map((x) => x.toUpperCase())));
    const results = [];
    let latestProv = null;

    await Promise.all(
      ids.map(async (lid) => {
        try {
          const [metaRes, flowRes] = await Promise.all([
            HTTP().fetchWithProvenance(`https://api.water.noaa.gov/nwps/v1/gauges/${lid}`, {
              sourceId: 'NOAA_NWPS',
              ttlSec: 600,
              forceRefresh,
              extractIssuedAt: (d) =>
                d && d.status && d.status.observed && d.status.observed.validTime !== '0001-01-01T00:00:00Z'
                  ? d.status.observed.validTime
                  : null
            }),
            HTTP()
              .fetchWithProvenance(`https://api.water.noaa.gov/nwps/v1/gauges/${lid}/stageflow`, {
                sourceId: 'NOAA_NWPS',
                ttlSec: 600,
                forceRefresh
              })
              .catch(() => null)
          ]);

          const g = metaRes.data || {};
          const obs = (g.status && g.status.observed) || {};
          const fcst = (g.status && g.status.forecast) || {};
          const isOutOfService =
            obs.primary == null || obs.primary <= -900 || obs.floodCategory === 'out_of_service';

          latestProv = metaRes.provenance;
          results.push({
            lid: g.lid || lid,
            name: g.name || lid,
            lat: g.latitude,
            lon: g.longitude,
            isOutOfService,
            observedStage: isOutOfService ? null : obs.primary,
            stageUnit: obs.primaryUnit || (g.flood && g.flood.stageUnits) || 'ft',
            observedFlow: obs.secondary != null && obs.secondary > -900 ? obs.secondary : null,
            flowUnit: obs.secondaryUnit || (g.flood && g.flood.flowUnits) || 'kcfs',
            floodCategory: obs.floodCategory || 'unknown',
            validTime: obs.validTime !== '0001-01-01T00:00:00Z' ? obs.validTime : null,
            forecastPeakStage: fcst.primary != null && fcst.primary > -900 ? fcst.primary : null,
            forecastCategory: fcst.floodCategory || null,
            thresholds: (g.flood && g.flood.categories) || {},
            observedSeries: (flowRes && flowRes.data && flowRes.data.observed && flowRes.data.observed.data) || [],
            forecastSeries: (flowRes && flowRes.data && flowRes.data.forecast && flowRes.data.forecast.data) || []
          });
        } catch (err) {
          results.push({
            lid,
            name: `Gauge ${lid}`,
            error: err.message,
            isOutOfService: true
          });
        }
      })
    );

    results.sort((a, b) => ids.indexOf(a.lid) - ids.indexOf(b.lid));
    return {
      gauges: results,
      provenance:
        latestProv || HTTP().buildProvenance('NOAA_NWPS', { url: 'https://api.water.noaa.gov/nwps/v1/gauges' })
    };
  }

  // 8. Marine & Great Lakes Weather (NOAA CO-OPS Water Levels + Open-Meteo Marine)
  async function fetchMarineBundle(lat, lon, coopsStation, forceRefresh) {
    const station = coopsStation || '9044020'; // Gibraltar, MI (Lake Erie / Detroit River mouth)
    const coopsWlUrl =
      `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?range=24&station=${station}` +
      `&product=water_level&datum=IGLD&units=english&time_zone=gmt&format=json&application=AtmosphereUltimate`;
    const coopsMslUrl =
      `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?range=24&station=${station}` +
      `&product=water_level&datum=MLLW&units=english&time_zone=gmt&format=json&application=AtmosphereUltimate`;
    const marineUrl =
      `https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&current=wave_height,wave_direction,wave_period,swell_wave_height` +
      `&hourly=wave_height,wave_period,wave_direction&length_unit=imperial&forecast_days=3`;

    const [igldRes, mllwRes, waveRes] = await Promise.all([
      HTTP().fetchWithProvenance(coopsWlUrl, { sourceId: 'NOAA_COOPS', ttlSec: 360, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance(coopsMslUrl, { sourceId: 'NOAA_COOPS', ttlSec: 360, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance(marineUrl, { sourceId: 'OPEN_METEO_AQ', ttlSec: 900, forceRefresh }).catch(() => null)
    ]);

    let coopsRes = igldRes && igldRes.data && igldRes.data.data ? igldRes : mllwRes;
    const wlSeries = (coopsRes && coopsRes.data && coopsRes.data.data) || [];
    const meta = (coopsRes && coopsRes.data && coopsRes.data.metadata) || { id: station, name: `Station ${station}` };
    const latestWl = wlSeries.length ? wlSeries[wlSeries.length - 1] : null;

    return {
      stationMeta: meta,
      datum: igldRes && igldRes.data && igldRes.data.data ? 'IGLD (Great Lakes)' : 'MLLW (Tidal)',
      latestWaterLevelFt: latestWl && latestWl.v ? Number(latestWl.v) : null,
      latestWaterTimeUtc: latestWl ? `${latestWl.t}Z` : null,
      waterSeries: wlSeries.slice(-48),
      wavesCurrent: (waveRes && waveRes.data && waveRes.data.current) || null,
      wavesHourly: (waveRes && waveRes.data && waveRes.data.hourly) || null,
      provenance:
        (coopsRes && coopsRes.provenance) ||
        (waveRes && waveRes.provenance) ||
        HTTP().buildProvenance('NOAA_COOPS', { url: coopsWlUrl })
    };
  }

  // 9. Aviation Weather (Dual-Source AWC METAR/TAF + NWS ASOS Observations + Flight Category & Density Altitude)
  function classifyFlightCategory(ceilingFt, visMi) {
    const c = ceilingFt != null ? ceilingFt : 99999;
    const v = visMi != null ? visMi : 10;
    if (c < 500 || v < 1) return 'LIFR';
    if (c < 1000 || v < 3) return 'IFR';
    if (c <= 3000 || v <= 5) return 'MVFR';
    return 'VFR';
  }

  function computeDensityAltitudeFt(elevFt, altimeterInHg, tempC) {
    if (tempC == null || !Number.isFinite(tempC)) return null;
    const alt = altimeterInHg || 29.92;
    const pressureAltFt = (elevFt || 600) + (29.92 - alt) * 1000.0;
    const isaTempC = 15.0 - 1.98 * (pressureAltFt / 1000.0);
    return Math.round(pressureAltFt + 120.0 * (tempC - isaTempC));
  }

  async function fetchAviationStations(icaoIds, forceRefresh) {
    const ids = Array.from(new Set((icaoIds && icaoIds.length ? icaoIds : ['KDTW', 'KONZ', 'KTTF', 'KYIP', 'KARB']).map((s) => s.toUpperCase())));
    const stations = [];
    let prov = null;

    // 1. If running on Native iOS URLSession, query official AWC METAR + TAF API directly
    if (global.__NATIVE_IOS__ && global.__NATIVE_FETCH_SUPPORTED__) {
      try {
        const awcUrl = `https://aviationweather.gov/api/data/metar?ids=${ids.join(',')}&format=json&taf=true`;
        const awcRes = await HTTP().fetchWithProvenance(awcUrl, {
          sourceId: 'NOAA_AWC',
          ttlSec: 300,
          forceRefresh
        });
        if (Array.isArray(awcRes.data) && awcRes.data.length > 0) {
          prov = awcRes.provenance;
          for (const m of awcRes.data) {
            let ceilingFt = null;
            for (const cld of m.clouds || []) {
              if ((cld.cover === 'BKN' || cld.cover === 'OVC' || cld.cover === 'VV') && cld.base != null) {
                if (ceilingFt === null || cld.base < ceilingFt) ceilingFt = cld.base;
              }
            }
            const visMi = m.visib === '10+' ? 10 : Number(m.visib || 10);
            const altInHg = m.altim ? Number((m.altim * 0.02953).toFixed(2)) : 29.92;
            const elevFt = m.elev != null ? Math.round(m.elev * 3.28084) : 640;
            stations.push({
              icao: m.icaoId,
              name: m.name || m.icaoId,
              obsTime: m.reportTime,
              rawMetar: m.rawOb || '',
              rawTaf: m.rawTaf || 'TAF not issued for this airfield',
              flightCategory: m.fltCat || classifyFlightCategory(ceilingFt, visMi),
              tempC: m.temp,
              dewpointC: m.dewp,
              windDirDeg: m.wdir,
              windKt: m.wspd,
              windGustKt: m.wgst || null,
              visibilityMi: visMi,
              ceilingFt,
              altimeterInHg: altInHg,
              densityAltitudeFt: computeDensityAltitudeFt(elevFt, altInHg, m.temp)
            });
          }
          return { stations, provenance: prov };
        }
      } catch (_) {}
    }

    // 2. Universal CORS-safe official NWS Aviation Station observations
    await Promise.all(
      ids.map(async (id) => {
        try {
          const res = await HTTP().fetchWithProvenance(
            `https://api.weather.gov/stations/${id}/observations/latest`,
            {
              sourceId: 'NWS_API',
              ttlSec: 300,
              forceRefresh,
              extractIssuedAt: (d) => d && d.properties && d.properties.timestamp
            }
          );
          prov = res.provenance;
          const p = (res.data && res.data.properties) || {};
          let ceilingFt = null;
          for (const layer of p.cloudLayers || []) {
            if ((layer.amount === 'BKN' || layer.amount === 'OVC' || layer.amount === 'VV') && layer.base && layer.base.value != null) {
              const ft = Math.round(layer.base.value * 3.28084);
              if (ceilingFt === null || ft < ceilingFt) ceilingFt = ft;
            }
          }
          const visMi = p.visibility && p.visibility.value != null ? mToMi(p.visibility.value) : 10;
          const baroInHg = p.barometricPressure && p.barometricPressure.value != null ? paToInHg(p.barometricPressure.value) : 29.92;
          const elevFt = p.elevation && p.elevation.value != null ? Math.round(p.elevation.value * 3.28084) : 640;
          const tempC = p.temperature ? p.temperature.value : null;
          const windKt = p.windSpeed && p.windSpeed.value != null ? Number((p.windSpeed.value * 0.539957).toFixed(0)) : 0;
          const gustKt = p.windGust && p.windGust.value != null ? Number((p.windGust.value * 0.539957).toFixed(0)) : null;

          // Build synthesized METAR string only if NWS API omitted rawMessage, clearly marked
          const rawMetar =
            p.rawMessage && p.rawMessage.trim()
              ? p.rawMessage.trim()
              : `${id} ${(p.timestamp || '').slice(8, 10)}${(p.timestamp || '').slice(11, 13)}${(p.timestamp || '').slice(14, 16)}Z ` +
                `${String(p.windDirection && p.windDirection.value != null ? p.windDirection.value : '000').padStart(3, '0')}${String(windKt).padStart(2, '0')}KT ` +
                `${visMi != null ? visMi : 10}SM ${tempC != null ? Math.round(tempC) : '--'}/${p.dewpoint && p.dewpoint.value != null ? Math.round(p.dewpoint.value) : '--'} A${Math.round(baroInHg * 100)} [NWS ASOS JSON]`;

          stations.push({
            icao: id,
            name: p.station ? p.station.split('/').pop() : id,
            obsTime: p.timestamp,
            rawMetar,
            rawTaf: 'Connect via iOS Native URLSession for full AWC TAF bulletin',
            flightCategory: classifyFlightCategory(ceilingFt, visMi),
            tempC: tempC != null ? Number(tempC.toFixed(1)) : null,
            dewpointC: p.dewpoint && p.dewpoint.value != null ? Number(p.dewpoint.value.toFixed(1)) : null,
            windDirDeg: p.windDirection ? p.windDirection.value : null,
            windKt,
            windGustKt: gustKt,
            visibilityMi: visMi,
            ceilingFt,
            altimeterInHg: baroInHg,
            densityAltitudeFt: computeDensityAltitudeFt(elevFt, baroInHg, tempC)
          });
        } catch (err) {
          stations.push({ icao: id, error: err.message, flightCategory: 'UNKN' });
        }
      })
    );

    stations.sort((a, b) => ids.indexOf(a.icao) - ids.indexOf(b.icao));
    return {
      stations,
      provenance: prov || HTTP().buildProvenance('NWS_API', { url: 'https://api.weather.gov/stations' })
    };
  }

  // 10. Air Quality Monitoring (Open-Meteo EPA AQI + Optional Direct EPA AirNow API Key)
  async function fetchAirQualityBundle(lat, lon, airNowApiKey, forceRefresh) {
    const url =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&current=us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,aerosol_optical_depth,dust,uv_index` +
      `&hourly=us_aqi,pm2_5,pm10,ozone,uv_index&forecast_days=3`;

    const res = await HTTP().fetchWithProvenance(url, {
      sourceId: 'OPEN_METEO_AQ',
      ttlSec: 1200,
      forceRefresh
    });

    let airNowDirect = null;
    if (airNowApiKey && airNowApiKey.trim().length > 8) {
      try {
        const anUrl =
          `https://www.airnowapi.org/aq/observation/latLong/current/?format=application/json` +
          `&latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&distance=35&API_KEY=${encodeURIComponent(airNowApiKey.trim())}`;
        const anRes = await HTTP().fetchWithProvenance(anUrl, {
          sourceId: 'OPEN_METEO_AQ',
          ttlSec: 900,
          forceRefresh
        });
        airNowDirect = anRes.data;
      } catch (e) {
        airNowDirect = { error: e.message };
      }
    }

    return {
      current: (res.data && res.data.current) || {},
      hourly: (res.data && res.data.hourly) || {},
      airNowDirect,
      provenance: res.provenance
    };
  }

  // 11. Tropical Weather Center (Official NOAA NHC Tropical GIS MapServer + GOES-19 Tropical Sectors)
  async function fetchTropicalBundle(forceRefresh) {
    const gisStormsUrl =
      'https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather_summary/MapServer/5/query?where=1%3D1&outFields=*&f=json';
    const gisOutlookUrl =
      'https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather_summary/MapServer/2/query?where=1%3D1&outFields=*&f=json';

    const [stormsRes, outlookRes] = await Promise.all([
      HTTP().fetchWithProvenance(gisStormsUrl, { sourceId: 'NOAA_NHC', ttlSec: 900, forceRefresh }),
      HTTP().fetchWithProvenance(gisOutlookUrl, { sourceId: 'NOAA_NHC', ttlSec: 900, forceRefresh }).catch(() => null)
    ]);

    const byName = new Map();
    for (const f of (stormsRes.data && stormsRes.data.features) || []) {
      const a = f.attributes || {};
      const key = a.stormname || a.stormnum || `TC-${byName.size + 1}`;
      if (!byName.has(key)) {
        byName.set(key, {
          id: `${a.basin || 'AL'}${a.stormnum || ''}`,
          name: a.stormname || 'Active Tropical System',
          classification: a.tcdvlp || a.stormtype || 'Tropical Cyclone',
          intensity: a.maxwind,
          pressure: a.mslp,
          movementDir: a.tcdir,
          movementSpeed: a.tcspd
        });
      }
    }

    const outlooks = ((outlookRes && outlookRes.data && outlookRes.data.features) || []).map((f) => f.attributes || {});

    return {
      activeStorms: Array.from(byName.values()),
      outlookAreas: outlooks,
      satelliteSectors: [
        { id: 'taw', title: 'GOES-19 Tropical Atlantic Wide (Geocolor)', url: 'https://cdn.star.nesdis.noaa.gov/GOES19/ABI/SECTOR/taw/GEOCOLOR/900x540.jpg' },
        { id: 'taw-ir', title: 'GOES-19 Tropical Atlantic Clean IR (Band 13)', url: 'https://cdn.star.nesdis.noaa.gov/GOES19/ABI/SECTOR/taw/13/900x540.jpg' },
        { id: 'gm', title: 'GOES-19 Gulf of Mexico (Geocolor)', url: 'https://cdn.star.nesdis.noaa.gov/GOES19/ABI/SECTOR/gm/GEOCOLOR/1000x1000.jpg' },
        { id: 'car', title: 'GOES-19 Caribbean Basin (Geocolor)', url: 'https://cdn.star.nesdis.noaa.gov/GOES19/ABI/SECTOR/car/GEOCOLOR/1000x1000.jpg' }
      ],
      provenance: stormsRes.provenance
    };
  }

  // 12. Solar & Space Weather (NOAA SWPC Scales, Planetary Kp, Solar Wind, IMF Bz, GOES X-Ray, Alerts)
  async function fetchSpaceWeatherBundle(forceRefresh) {
    const [scalesRes, kpRes, plasmaRes, magRes, xrayRes, alertsRes] = await Promise.all([
      HTTP().fetchWithProvenance('https://services.swpc.noaa.gov/products/noaa-scales.json', { sourceId: 'NOAA_SWPC', ttlSec: 180, forceRefresh }),
      HTTP().fetchWithProvenance('https://services.swpc.noaa.gov/json/planetary_k_index_1m.json', { sourceId: 'NOAA_SWPC', ttlSec: 180, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance('https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json', { sourceId: 'NOAA_SWPC', ttlSec: 180, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance('https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json', { sourceId: 'NOAA_SWPC', ttlSec: 180, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance('https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json', { sourceId: 'NOAA_SWPC', ttlSec: 180, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance('https://services.swpc.noaa.gov/products/alerts.json', { sourceId: 'NOAA_SWPC', ttlSec: 300, forceRefresh }).catch(() => null)
    ]);

    const kpArr = (kpRes && Array.isArray(kpRes.data) ? kpRes.data : []).slice(-90);
    const latestKp = kpArr.length ? kpArr[kpArr.length - 1] : null;

    const plasmaRows = plasmaRes && Array.isArray(plasmaRes.data) ? plasmaRes.data : [];
    let latestPlasma = null;
    for (let i = plasmaRows.length - 1; i >= 0; i--) {
      if (plasmaRows[i] && plasmaRows[i].proton_speed != null) {
        latestPlasma = plasmaRows[i];
        break;
      }
    }

    const magRows = magRes && Array.isArray(magRes.data) ? magRes.data : [];
    let latestMag = null;
    for (let i = magRows.length - 1; i >= 0; i--) {
      if (magRows[i] && magRows[i].bz_gsm != null) {
        latestMag = magRows[i];
        break;
      }
    }

    const xrayArr = xrayRes && Array.isArray(xrayRes.data) ? xrayRes.data : [];
    const latestXray = xrayArr.length ? xrayArr[xrayArr.length - 1] : null;

    return {
      scales: (scalesRes.data && scalesRes.data['0']) || {},
      scalesForecast1: (scalesRes.data && scalesRes.data['1']) || {},
      latestKp: latestKp ? Number(latestKp.kp_index || latestKp.estimated_kp || 0) : null,
      kpSeries: kpArr,
      solarWindSpeedKms: latestPlasma ? Number(latestPlasma.proton_speed.toFixed(1)) : null,
      solarWindDensityCm3: latestPlasma && latestPlasma.proton_density != null ? Number(latestPlasma.proton_density.toFixed(2)) : null,
      solarWindSource: latestPlasma ? latestPlasma.source : 'DSCOVR/ACE',
      imfBzNt: latestMag ? Number(latestMag.bz_gsm.toFixed(2)) : null,
      imfBtNt: latestMag && latestMag.bt != null ? Number(latestMag.bt.toFixed(2)) : null,
      xrayFluxWm2: latestXray ? Number(latestXray.flux) : null,
      alerts: (alertsRes && Array.isArray(alertsRes.data) ? alertsRes.data : []).slice(0, 12),
      provenance: scalesRes.provenance
    };
  }

  // 13. USGS Earthquake Monitoring
  async function fetchEarthquakesBundle(loc, minMagnitude, daysBack, forceRefresh) {
    const minMag = minMagnitude != null ? minMagnitude : 2.5;
    const days = daysBack || 7;
    const startIso = new Date(Date.now() - days * 86400000).toISOString();
    const url =
      `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson` +
      `&starttime=${encodeURIComponent(startIso)}&minmagnitude=${minMag}&limit=100&orderby=time`;

    const res = await HTTP().fetchWithProvenance(url, {
      sourceId: 'USGS_QUAKE',
      ttlSec: 300,
      forceRefresh,
      extractIssuedAt: (d) => d && d.metadata && d.metadata.generated ? new Date(d.metadata.generated).toISOString() : null
    });

    const events = ((res.data && res.data.features) || []).map((f) => {
      const p = f.properties || {};
      const coords = (f.geometry && f.geometry.coordinates) || [0, 0, 0];
      const distKm = haversineKm(loc.lat, loc.lon, coords[1], coords[0]);
      return {
        id: f.id,
        mag: p.mag,
        place: p.place || 'Unknown region',
        time: p.time ? new Date(p.time).toISOString() : null,
        depthKm: coords[2] != null ? Number(coords[2].toFixed(1)) : null,
        lat: coords[1],
        lon: coords[0],
        tsunami: Boolean(p.tsunami),
        felt: p.felt || 0,
        alert: p.alert || null,
        distanceMi: Number((distKm * 0.621371).toFixed(0))
      };
    });

    return {
      events,
      count: events.length,
      provenance: res.provenance
    };
  }

  // 14. Wildfire & Environmental Hazard Monitoring (NIFC WFIGS + NASA Earthdata EONET)
  async function fetchWildfireBundle(loc, forceRefresh) {
    const nifcUrl =
      'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0/query' +
      '?where=DailyAcres%3E50&outFields=IncidentName,POOState,POOCounty,DailyAcres,PercentContained,FireDiscoveryDateTime,IncidentTypeCategory' +
      '&orderByFields=DailyAcres+DESC&resultRecordCount=40&f=json';
    const eonetUrl = 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=35';

    const [nifcRes, eonetRes] = await Promise.all([
      HTTP().fetchWithProvenance(nifcUrl, { sourceId: 'NIFC_NASA_FIRE', ttlSec: 900, forceRefresh }).catch(() => null),
      HTTP().fetchWithProvenance(eonetUrl, { sourceId: 'NIFC_NASA_FIRE', ttlSec: 900, forceRefresh }).catch(() => null)
    ]);

    const usFires = ((nifcRes && nifcRes.data && nifcRes.data.features) || []).map((f) => {
      const a = f.attributes || {};
      const g = f.geometry || {};
      const distKm = g.y != null && g.x != null ? haversineKm(loc.lat, loc.lon, g.y, g.x) : null;
      return {
        name: a.IncidentName || 'Unnamed Incident',
        state: (a.POOState || '').replace('US-', ''),
        county: a.POOCounty || '',
        acres: a.DailyAcres != null ? Math.round(a.DailyAcres) : 0,
        containedPct: a.PercentContained != null ? a.PercentContained : null,
        discovered: a.FireDiscoveryDateTime ? new Date(a.FireDiscoveryDateTime).toISOString() : null,
        lat: g.y || null,
        lon: g.x || null,
        distanceMi: distKm != null ? Math.round(distKm * 0.621371) : null
      };
    });

    const globalEvents = ((eonetRes && eonetRes.data && eonetRes.data.events) || []).map((ev) => {
      const geom = ev.geometry && ev.geometry[ev.geometry.length - 1];
      const coords = (geom && geom.coordinates) || [null, null];
      return {
        id: ev.id,
        title: ev.title,
        category: (ev.categories && ev.categories[0] && ev.categories[0].title) || 'Earth Event',
        date: geom && geom.date,
        lon: coords[0],
        lat: coords[1]
      };
    });

    return {
      usFires,
      globalEvents,
      provenance:
        (nifcRes && nifcRes.provenance) ||
        (eonetRes && eonetRes.provenance) ||
        HTTP().buildProvenance('NIFC_NASA_FIRE', { url: nifcUrl })
    };
  }

  // 15. ERA5 Historical Climate & Weather Event Reanalysis (1940–Present)
  async function fetchEra5Historical(lat, lon, startDate, endDate, forceRefresh) {
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&start_date=${startDate}&end_date=${endDate}` +
      `&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max` +
      `&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=UTC`;

    const res = await HTTP().fetchWithProvenance(url, {
      sourceId: 'OPEN_METEO_AQ',
      ttlSec: 86400,
      forceRefresh
    });

    const d = (res.data && res.data.daily) || {};
    const times = d.time || [];
    let maxTemp = -Infinity, minTemp = Infinity, totalPrecip = 0, totalSnowCm = 0, maxGust = 0;
    let hdd65 = 0, cdd65 = 0;

    for (let i = 0; i < times.length; i++) {
      const hi = d.temperature_2m_max ? d.temperature_2m_max[i] : null;
      const lo = d.temperature_2m_min ? d.temperature_2m_min[i] : null;
      const mean = d.temperature_2m_mean ? d.temperature_2m_mean[i] : null;
      const pr = d.precipitation_sum ? d.precipitation_sum[i] : 0;
      const sn = d.snowfall_sum ? d.snowfall_sum[i] : 0;
      const gs = d.wind_gusts_10m_max ? d.wind_gusts_10m_max[i] : 0;
      if (hi != null && hi > maxTemp) maxTemp = hi;
      if (lo != null && lo < minTemp) minTemp = lo;
      if (mean != null) {
        if (mean < 65) hdd65 += 65 - mean;
        else cdd65 += mean - 65;
      }
      totalPrecip += pr || 0;
      totalSnowCm += sn || 0;
      if (gs != null && gs > maxGust) maxGust = gs;
    }

    return {
      daily: d,
      summary: {
        days: times.length,
        maxTempF: maxTemp === -Infinity ? null : Number(maxTemp.toFixed(1)),
        minTempF: minTemp === Infinity ? null : Number(minTemp.toFixed(1)),
        totalPrecipIn: Number(totalPrecip.toFixed(2)),
        // Note: when precipitation_unit=inch, Open-Meteo returns snowfall_sum in inches directly
        totalSnowIn: Number(totalSnowCm.toFixed(1)),
        maxGustMph: Number(maxGust.toFixed(1)),
        heatingDegreeDays: Math.round(hdd65),
        coolingDegreeDays: Math.round(cdd65)
      },
      provenance: res.provenance
    };
  }

  // 16. RainViewer Global Animated Radar Frames
  async function fetchRainViewerTimeline(forceRefresh) {
    const res = await HTTP().fetchWithProvenance('https://api.rainviewer.com/public/weather-maps.json', {
      sourceId: 'RAINVIEWER',
      ttlSec: 300,
      forceRefresh
    });
    return {
      host: (res.data && res.data.host) || 'https://tilecache.rainviewer.com',
      past: (res.data && res.data.radar && res.data.radar.past) || [],
      nowcast: (res.data && res.data.radar && res.data.radar.nowcast) || [],
      infrared: (res.data && res.data.satellite && res.data.satellite.infrared) || [],
      provenance: res.provenance
    };
  }

  // 17. Forecast Verification Live Run (Compares Open-Meteo Previous Days Forecast API vs Actual ERA5 / NWS Obs)
  async function runLiveForecastVerification(lat, lon) {
    const endDt = new Date(Date.now() - 2 * 86400000);
    const startDt = new Date(Date.now() - 16 * 86400000);
    const fmt = (d) => d.toISOString().slice(0, 10);
    const startDate = fmt(startDt);
    const endDate = fmt(endDt);

    // Open-Meteo Previous Runs API vs ERA5 Reanalysis Actuals over same 14-day window
    const prevRunUrl =
      `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&start_date=${startDate}&end_date=${endDate}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum` +
      `&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=UTC`;

    const [eraRes, prevRes] = await Promise.all([
      fetchEra5Historical(lat, lon, startDate, endDate, false).catch((err) => ({
        daily: null,
        error: err.message,
        provenance: HTTP().buildProvenance('OPEN_METEO_AQ', { error: err.message })
      })),
      HTTP().fetchWithProvenance(prevRunUrl, { sourceId: 'OPEN_METEO_NWP', ttlSec: 3600 }).catch(() => null)
    ]);

    const obsD = (eraRes && eraRes.daily) || {};
    const fcD = (prevRes && prevRes.data && prevRes.data.daily) || null;
    if (!fcD || !Array.isArray(obsD.time)) {
      return {
        available: false,
        reason: eraRes && eraRes.error ? `Historical archive rate-limited (${eraRes.error})` : 'Historical forecast run comparison endpoint unavailable',
        provenance: eraRes.provenance
      };
    }

    const pairs = [];
    let sumAbsErrMax = 0, sumSqErrMax = 0, sumBiasMax = 0;
    let hits = 0, misses = 0, falseAlarms = 0, correctNeg = 0;

    for (let i = 0; i < obsD.time.length; i++) {
      const oHi = obsD.temperature_2m_max[i];
      const fHi = fcD.temperature_2m_max ? fcD.temperature_2m_max[i] : null;
      const oPr = obsD.precipitation_sum[i] || 0;
      const fPr = fcD.precipitation_sum ? fcD.precipitation_sum[i] || 0 : 0;
      if (oHi == null || fHi == null) continue;
      const err = fHi - oHi;
      sumAbsErrMax += Math.abs(err);
      sumSqErrMax += err * err;
      sumBiasMax += err;

      const obsWet = oPr >= 0.05;
      const fcWet = fPr >= 0.05;
      if (obsWet && fcWet) hits++;
      else if (obsWet && !fcWet) misses++;
      else if (!obsWet && fcWet) falseAlarms++;
      else correctNeg++;

      pairs.push({
        date: obsD.time[i],
        obsHighF: Number(oHi.toFixed(1)),
        fcstHighF: Number(fHi.toFixed(1)),
        errF: Number(err.toFixed(1)),
        obsPrecipIn: Number(oPr.toFixed(2)),
        fcstPrecipIn: Number(fPr.toFixed(2))
      });
    }

    const n = Math.max(1, pairs.length);
    const pod = hits + misses > 0 ? hits / (hits + misses) : 1.0;
    const far = hits + falseAlarms > 0 ? falseAlarms / (hits + falseAlarms) : 0.0;

    return {
      available: true,
      window: `${startDate} to ${endDate}`,
      sampleDays: pairs.length,
      maeHighF: Number((sumAbsErrMax / n).toFixed(2)),
      rmseHighF: Number(Math.sqrt(sumSqErrMax / n).toFixed(2)),
      biasHighF: Number((sumBiasMax / n).toFixed(2)),
      precipPOD: Number(pod.toFixed(2)),
      precipFAR: Number(far.toFixed(2)),
      pairs,
      provenance: eraRes.provenance
    };
  }

  global.AtmosphereSources = {
    haversineKm,
    pointInGeoJsonGeometry,
    cToF,
    mpsToMph,
    kmhToMph,
    fetchNwsLocationBundle,
    fetchSevereAlertsBundle,
    fetchSpcOutlooks,
    fetchWfoProduct,
    fetchObservedRaobSounding,
    fetchModelSounding,
    fetchAppliedDiagnostics,
    fetchMultiModelLaboratory,
    fetchHydrologyGauges,
    fetchMarineBundle,
    fetchAviationStations,
    classifyFlightCategory,
    computeDensityAltitudeFt,
    fetchAirQualityBundle,
    fetchTropicalBundle,
    fetchSpaceWeatherBundle,
    fetchEarthquakesBundle,
    fetchWildfireBundle,
    fetchEra5Historical,
    fetchRainViewerTimeline,
    runLiveForecastVerification
  };
})(typeof window !== 'undefined' ? window : globalThis);
