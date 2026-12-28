/* ============================================================================
 * ATMOSPHERE ULTIMATE — Precision Solar & Lunar Ephemeris Engine
 * Reference: Jean Meeus, "Astronomical Algorithms", 2nd Edition
 * ============================================================================ */

(function (global) {
  'use strict';

  const RAD = Math.PI / 180.0;
  const DEG = 180.0 / Math.PI;
  const J1970 = 2440588.0;
  const J2000 = 2451545.0;
  const DAY_MS = 86400000.0;
  const OBLIQUITY = 23.4397 * RAD;

  const toJulian = (date) => date.getTime() / DAY_MS - 0.5 + J1970;
  const fromJulian = (j) => new Date((j + 0.5 - J1970) * DAY_MS);
  const toDays = (date) => toJulian(date) - J2000;

  function solarCoords(d) {
    const M = (357.5291 + 0.98560028 * d) * RAD;
    const C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
    const P = 102.9372 * RAD;
    const L = M + C + P + Math.PI;
    return {
      dec: Math.asin(Math.sin(0) * Math.cos(OBLIQUITY) + Math.cos(0) * Math.sin(OBLIQUITY) * Math.sin(L)),
      ra: Math.atan2(Math.sin(L) * Math.cos(OBLIQUITY), Math.cos(L))
    };
  }

  function lunarCoords(d) {
    const L = (218.316 + 13.176396 * d) * RAD;
    const M = (134.963 + 13.064993 * d) * RAD;
    const F = (93.272 + 13.229350 * d) * RAD;
    const l = L + 6.289 * RAD * Math.sin(M);
    const b = 5.128 * RAD * Math.sin(F);
    const distKm = 385001 - 20905 * Math.cos(M);
    return {
      ra: Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l)),
      dec: Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l)),
      distKm
    };
  }

  function siderealTime(d, lw) {
    return (280.16 + 360.9856235 * d) * RAD - lw;
  }

  function getSunPosition(date, lat, lon) {
    const lw = -lon * RAD;
    const phi = lat * RAD;
    const d = toDays(date);
    const c = solarCoords(d);
    const H = siderealTime(d, lw) - c.ra;
    const alt = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi)) + Math.PI;
    return {
      altitudeDeg: Number((alt * DEG).toFixed(2)),
      azimuthDeg: Number(((az * DEG + 360) % 360).toFixed(1))
    };
  }

  function getMoonPosition(date, lat, lon) {
    const lw = -lon * RAD;
    const phi = lat * RAD;
    const d = toDays(date);
    const c = lunarCoords(d);
    const H = siderealTime(d, lw) - c.ra;
    let alt = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H));
    // Atmospheric refraction correction
    alt += 0.017 * RAD / Math.tan(alt + (10.26 * RAD) / (alt * DEG + 5.10));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi)) + Math.PI;
    return {
      altitudeDeg: Number((alt * DEG).toFixed(2)),
      azimuthDeg: Number(((az * DEG + 360) % 360).toFixed(1)),
      distanceKm: Math.round(c.distKm)
    };
  }

  function computeSunTimes(date, lat, lon) {
    const lw = -lon * RAD;
    const phi = lat * RAD;
    const d = toDays(date);
    const n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
    const ds = 0.0009 + lw / (2 * Math.PI) + n;
    const M = (357.5291 + 0.98560028 * ds) * RAD;
    const C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
    const L = M + C + 102.9372 * RAD + Math.PI;
    const dec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(L));
    const Jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);

    const calcPair = (h0Deg) => {
      const cosW = (Math.sin(h0Deg * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
      if (cosW < -1 || cosW > 1) return { rise: null, set: null };
      const w = Math.acos(cosW);
      const Jset = J2000 + (0.0009 + (w + lw) / (2 * Math.PI) + n) + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
      const Jrise = Jnoon - (Jset - Jnoon);
      return { rise: fromJulian(Jrise), set: fromJulian(Jset) };
    };

    const sun = calcPair(-0.833);
    const civil = calcPair(-6.0);
    const nautical = calcPair(-12.0);
    const astro = calcPair(-18.0);
    const golden = calcPair(6.0);

    const dayLengthHrs =
      sun.rise && sun.set ? Number(((sun.set.getTime() - sun.rise.getTime()) / 3600000.0).toFixed(2)) : null;

    return {
      solarNoon: fromJulian(Jnoon),
      sunrise: sun.rise,
      sunset: sun.set,
      civilDawn: civil.rise,
      civilDusk: civil.set,
      nauticalDawn: nautical.rise,
      nauticalDusk: nautical.set,
      astronomicalDawn: astro.rise,
      astronomicalDusk: astro.set,
      goldenHourEndMorning: golden.rise,
      goldenHourStartEvening: golden.set,
      dayLengthHrs
    };
  }

  function getMoonIllumination(date) {
    const d = toDays(date);
    const s = solarCoords(d);
    const m = lunarCoords(d);
    const sdist = 149598000;
    const phi = Math.acos(
      Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra)
    );
    const inc = Math.atan2(sdist * Math.sin(phi), m.distKm - sdist * Math.cos(phi));
    const angle = Math.atan2(
      Math.cos(s.dec) * Math.sin(s.ra - m.ra),
      Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra)
    );
    const fraction = (1 + Math.cos(inc)) / 2;
    const phase = 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI;
    const synodicDays = 29.530588853;
    const ageDays = phase * synodicDays;

    let phaseName = 'New Moon';
    if (phase < 0.03 || phase > 0.97) phaseName = 'New Moon';
    else if (phase < 0.22) phaseName = 'Waxing Crescent';
    else if (phase < 0.28) phaseName = 'First Quarter';
    else if (phase < 0.47) phaseName = 'Waxing Gibbous';
    else if (phase < 0.53) phaseName = 'Full Moon';
    else if (phase < 0.72) phaseName = 'Waning Gibbous';
    else if (phase < 0.78) phaseName = 'Last Quarter';
    else phaseName = 'Waning Crescent';

    return {
      fraction: Number(fraction.toFixed(3)),
      illuminationPct: Number((fraction * 100).toFixed(1)),
      phase: Number(phase.toFixed(3)),
      ageDays: Number(ageDays.toFixed(1)),
      phaseName
    };
  }

  function computeMoonRiseSet(date, lat, lon) {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    let rise = null;
    let set = null;
    let prevAlt = getMoonPosition(startOfDay, lat, lon).altitudeDeg - 0.133;

    for (let m = 10; m <= 1440; m += 10) {
      const t = new Date(startOfDay.getTime() + m * 60000);
      const curAlt = getMoonPosition(t, lat, lon).altitudeDeg - 0.133;
      if (prevAlt < 0 && curAlt >= 0 && !rise) {
        const frac = -prevAlt / (curAlt - prevAlt);
        rise = new Date(startOfDay.getTime() + (m - 10 + frac * 10) * 60000);
      } else if (prevAlt >= 0 && curAlt < 0 && !set) {
        const frac = prevAlt / (prevAlt - curAlt);
        set = new Date(startOfDay.getTime() + (m - 10 + frac * 10) * 60000);
      }
      prevAlt = curAlt;
    }
    return { moonrise: rise, moonset: set };
  }

  function computeEphemeris(date, lat, lon, cloudCoverPct) {
    const sunPos = getSunPosition(date, lat, lon);
    const moonPos = getMoonPosition(date, lat, lon);
    const sunTimes = computeSunTimes(date, lat, lon);
    const moonIllum = getMoonIllumination(date);
    const moonTimes = computeMoonRiseSet(date, lat, lon);

    // Build 24-hour solar elevation curve for today
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const solarCurve = [];
    for (let hr = 0; hr <= 24; hr++) {
      const t = new Date(start.getTime() + hr * 3600000);
      solarCurve.push({
        hour: hr,
        altitudeDeg: getSunPosition(t, lat, lon).altitudeDeg
      });
    }

    // Stargazing quality score (0-100) accounting for cloud cover + lunar glare
    const clouds = cloudCoverPct != null ? cloudCoverPct : 30;
    const moonPenalty = moonIllum.illuminationPct * 0.25;
    const stargazingScore = Math.max(0, Math.min(100, Math.round(100 - clouds * 0.85 - moonPenalty)));

    return {
      computedAt: date.toISOString(),
      lat,
      lon,
      sunPos,
      moonPos,
      sunTimes,
      moonIllum,
      moonTimes,
      solarCurve,
      stargazingScore
    };
  }

  global.AtmosphereAstronomy = {
    getSunPosition,
    getMoonPosition,
    computeSunTimes,
    getMoonIllumination,
    computeMoonRiseSet,
    computeEphemeris
  };
})(typeof window !== 'undefined' ? window : globalThis);
