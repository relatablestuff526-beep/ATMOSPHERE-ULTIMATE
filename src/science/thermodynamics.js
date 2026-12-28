/* ============================================================================
 * ATMOSPHERE ULTIMATE — Atmospheric Thermodynamics, Sounding & Skew-T Engine
 * Validated References: Bolton (1980), Bunkers et al. (2000), Thompson et al. (2003)
 * Computes all 21 required instability/kinematic parameters + Skew-T & Hodograph
 * ============================================================================ */

(function (global) {
  'use strict';

  const RD = 287.05; // Dry air gas constant J/(kg*K)
  const RV = 461.5; // Water vapor gas constant J/(kg*K)
  const CP = 1005.7; // Specific heat of dry air J/(kg*K)
  const G = 9.80665;
  const EPS = 0.62198; // RD / RV

  // Bolton (1980) Eq. 10: Saturation vapor pressure (hPa) from Temperature (°C)
  function satVaporPressure(tempC) {
    return 6.112 * Math.exp((17.67 * tempC) / (tempC + 243.5));
  }

  // Mixing ratio (kg/kg) from pressure (hPa) and dewpoint/temperature (°C)
  function mixingRatio(presHpa, tempC) {
    const e = Math.min(satVaporPressure(tempC), presHpa * 0.99);
    return (EPS * e) / Math.max(1e-5, presHpa - e);
  }

  // Dewpoint (°C) from vapor pressure (hPa)
  function dewpointFromVaporPressure(eHpa) {
    const ln = Math.log(Math.max(1e-4, eHpa) / 6.112);
    return (243.5 * ln) / (17.67 - ln);
  }

  // Virtual temperature (K)
  function virtualTempK(tempC, wKgKg) {
    return (tempC + 273.15) * (1.0 + 0.61 * wKgKg);
  }

  // Potential temperature theta (K)
  function potentialTempK(presHpa, tempC) {
    return (tempC + 273.15) * Math.pow(1000.0 / presHpa, 0.2854);
  }

  // Bolton (1980) Eq. 15: LCL Temperature (K) and Pressure (hPa)
  function computeLCL(presHpa, tempC, dwpc) {
    const tk = tempC + 273.15;
    const tdk = Math.min(tempC, dwpc) + 273.15;
    const tlclK = 1.0 / (1.0 / (tdk - 56.0) + Math.log(tk / tdk) / 800.0) + 56.0;
    const w = mixingRatio(presHpa, Math.min(tempC, dwpc));
    const kappa = 0.2854 * (1.0 - 0.28 * w);
    const plclHpa = presHpa * Math.pow(tlclK / tk, 1.0 / kappa);
    return {
      tempK: tlclK,
      tempC: tlclK - 273.15,
      presHpa: Math.min(presHpa, plclHpa)
    };
  }

  // Bolton (1980) Eq. 43: Equivalent Potential Temperature theta_e (K)
  function equivPotentialTempK(presHpa, tempC, dwpc) {
    const tk = tempC + 273.15;
    const w = mixingRatio(presHpa, Math.min(tempC, dwpc));
    const r = w * 1000.0; // g/kg
    const lcl = computeLCL(presHpa, tempC, dwpc);
    return (
      tk *
      Math.pow(1000.0 / presHpa, 0.2854 * (1.0 - 0.28 * w)) *
      Math.exp((3.376 / lcl.tempK - 0.00254) * r * (1.0 + 0.81 * w))
    );
  }

  // Psychrometric wet-bulb temperature (°C) solved via bisection on enthalpy balance
  function wetBulbTempC(presHpa, tempC, dwpc) {
    if (dwpc >= tempC) return tempC;
    let lo = dwpc - 5.0;
    let hi = tempC;
    const wActual = mixingRatio(presHpa, dwpc);
    for (let i = 0; i < 28; i++) {
      const mid = 0.5 * (lo + hi);
      const lv = (2.501 - 0.00237 * mid) * 1e6;
      const ws = mixingRatio(presHpa, mid);
      const f = CP * (tempC - mid) - lv * (ws - wActual);
      if (f > 0) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  }

  // Moist adiabatic derivative dT/dp (K/hPa)
  function dTdpMoist(presHpa, tempC) {
    const tk = tempC + 273.15;
    const ws = mixingRatio(presHpa, tempC);
    const lv = (2.501 - 0.00237 * tempC) * 1e6;
    const num = (RD * tk + lv * ws) / presHpa;
    const den = CP + (lv * lv * ws * EPS) / (RD * tk * tk);
    return num / den; // K per hPa (positive since T decreases as p decreases)
  }

  // Integrate moist adiabat from pStart -> pEnd (hPa) using RK4
  function stepMoistAdiabat(pStart, tStartC, pEnd) {
    const dp = pEnd - pStart;
    const k1 = dTdpMoist(pStart, tStartC);
    const k2 = dTdpMoist(pStart + 0.5 * dp, tStartC + 0.5 * dp * k1);
    const k3 = dTdpMoist(pStart + 0.5 * dp, tStartC + 0.5 * dp * k2);
    const k4 = dTdpMoist(pStart + dp, tStartC + dp * k3);
    return tStartC + (dp / 6.0) * (k1 + 2 * k2 + 2 * k3 + k4);
  }

  // Lift parcel (p0, t0, td0) across profile levels and compute CAPE, CIN, LCL, LFC, EL, LI
  function liftParcel(levels, p0, t0, td0) {
    const lcl = computeLCL(p0, t0, td0);
    const w0 = mixingRatio(p0, Math.min(t0, td0));
    const theta0 = (t0 + 273.15) * Math.pow(1000.0 / p0, 0.2854);

    // Build dense 5-hPa vertical grid from p0 up to min pressure in profile
    const pTop = Math.max(100, levels[levels.length - 1].pres);
    const grid = [];
    for (let p = p0; p >= pTop; p -= 5) grid.push(p);
    if (grid[grid.length - 1] > pTop) grid.push(pTop);

    let tpC = t0;
    const parcelTrace = [];
    for (let i = 0; i < grid.length; i++) {
      const p = grid[i];
      if (i > 0) {
        const pPrev = grid[i - 1];
        if (p >= lcl.presHpa) {
          tpC = theta0 * Math.pow(p / 1000.0, 0.2854) - 273.15;
        } else if (pPrev > lcl.presHpa && p < lcl.presHpa) {
          tpC = stepMoistAdiabat(lcl.presHpa, lcl.tempC, p);
        } else {
          tpC = stepMoistAdiabat(pPrev, tpC, p);
        }
      }
      const env = interpProfileAtPres(levels, p);
      if (!env) continue;
      const wp = p >= lcl.presHpa ? w0 : mixingRatio(p, tpC);
      const we = mixingRatio(p, env.dwpc);
      const tvp = virtualTempK(tpC, wp);
      const tve = virtualTempK(env.tmpc, we);
      parcelTrace.push({
        pres: p,
        hghtAgl: env.hghtAgl,
        hghtMsl: env.hght,
        tpC,
        tvpK: tvp,
        tveK: tve,
        buoyancy: G * ((tvp - tve) / tve)
      });
    }

    // Find LFC & EL and integrate CAPE & CIN using virtual temperature parcel theory
    let cape = 0;
    let cin = 0;
    let lfcPres = null;
    let lfcAgl = null;
    let elPres = null;
    let elAgl = null;

    // Locate highest positive buoyancy layer top (EL) and LFC
    let lastPosIdx = -1;
    for (let i = 0; i < parcelTrace.length; i++) {
      if (parcelTrace[i].pres <= lcl.presHpa && parcelTrace[i].buoyancy > 0) {
        if (lfcPres === null) {
          lfcPres = parcelTrace[i].pres;
          lfcAgl = parcelTrace[i].hghtAgl;
        }
        lastPosIdx = i;
      }
    }
    if (lastPosIdx !== -1) {
      elPres = parcelTrace[lastPosIdx].pres;
      elAgl = parcelTrace[lastPosIdx].hghtAgl;
    }

    for (let i = 1; i < parcelTrace.length; i++) {
      const a = parcelTrace[i - 1];
      const b = parcelTrace[i];
      const dz = b.hghtMsl - a.hghtMsl;
      if (dz <= 0) continue;
      const bMean = 0.5 * (a.buoyancy + b.buoyancy);
      if (b.pres <= lcl.presHpa && bMean > 0) {
        cape += bMean * dz;
      } else if (bMean < 0 && (lfcPres !== null ? b.pres >= lfcPres : b.hghtAgl <= 3500)) {
        cin += bMean * dz; // negative J/kg
      }
    }

    // Lifted Index at 500 hPa: T_env(500) - T_parcel(500)
    let liftedIndex = null;
    const p500 = parcelTrace.find((pt) => Math.abs(pt.pres - 500) <= 3);
    const env500 = interpProfileAtPres(levels, 500);
    if (p500 && env500) {
      liftedIndex = env500.tmpc - p500.tpC;
    }

    const lclEnv = interpProfileAtPres(levels, lcl.presHpa);

    return {
      cape: Math.round(Math.max(0, cape)),
      cin: Math.round(cin),
      lclPresHpa: Math.round(lcl.presHpa),
      lclTempC: Number(lcl.tempC.toFixed(1)),
      lclAglM: lclEnv ? Math.round(Math.max(0, lclEnv.hghtAgl)) : null,
      lfcPresHpa: lfcPres ? Math.round(lfcPres) : null,
      lfcAglM: lfcAgl != null ? Math.round(Math.max(0, lfcAgl)) : null,
      elPresHpa: elPres ? Math.round(elPres) : null,
      elAglM: elAgl != null ? Math.round(Math.max(0, elAgl)) : null,
      liftedIndex: liftedIndex != null ? Number(liftedIndex.toFixed(1)) : null,
      trace: parcelTrace
    };
  }

  function interpProfileAtPres(levels, targetPres) {
    if (!levels.length) return null;
    if (targetPres >= levels[0].pres) return levels[0];
    if (targetPres <= levels[levels.length - 1].pres) return levels[levels.length - 1];
    for (let i = 0; i < levels.length - 1; i++) {
      const lo = levels[i]; // higher pressure (lower altitude)
      const hi = levels[i + 1]; // lower pressure (higher altitude)
      if (targetPres <= lo.pres && targetPres >= hi.pres) {
        const t = Math.log(targetPres / lo.pres) / Math.log(hi.pres / lo.pres || 1);
        return {
          pres: targetPres,
          hght: lo.hght + t * (hi.hght - lo.hght),
          hghtAgl: lo.hghtAgl + t * (hi.hghtAgl - lo.hghtAgl),
          tmpc: lo.tmpc + t * (hi.tmpc - lo.tmpc),
          dwpc: lo.dwpc + t * (hi.dwpc - lo.dwpc),
          uMps: lo.uMps + t * (hi.uMps - lo.uMps),
          vMps: lo.vMps + t * (hi.vMps - lo.vMps)
        };
      }
    }
    return null;
  }

  function interpProfileAtAgl(levels, targetAglM) {
    if (!levels.length) return null;
    if (targetAglM <= levels[0].hghtAgl) return levels[0];
    if (targetAglM >= levels[levels.length - 1].hghtAgl) return levels[levels.length - 1];
    for (let i = 0; i < levels.length - 1; i++) {
      const a = levels[i];
      const b = levels[i + 1];
      if (targetAglM >= a.hghtAgl && targetAglM <= b.hghtAgl) {
        const t = (targetAglM - a.hghtAgl) / Math.max(1e-3, b.hghtAgl - a.hghtAgl);
        return {
          pres: a.pres + t * (b.pres - a.pres),
          hght: a.hght + t * (b.hght - a.hght),
          hghtAgl: targetAglM,
          tmpc: a.tmpc + t * (b.tmpc - a.tmpc),
          dwpc: a.dwpc + t * (b.dwpc - a.dwpc),
          uMps: a.uMps + t * (b.uMps - a.uMps),
          vMps: a.vMps + t * (b.vMps - a.vMps)
        };
      }
    }
    return null;
  }

  function windDirSpdToUV(dirDeg, spdKt) {
    const mps = (spdKt || 0) * 0.514444;
    const rad = ((dirDeg || 0) * Math.PI) / 180.0;
    return {
      uMps: -mps * Math.sin(rad),
      vMps: -mps * Math.cos(rad)
    };
  }

  function uvToWindDirSpd(uMps, vMps) {
    const mps = Math.hypot(uMps, vMps);
    const spdKt = mps / 0.514444;
    const dirDeg = ((Math.atan2(-uMps, -vMps) * 180.0) / Math.PI + 360.0) % 360.0;
    return { dirDeg: Math.round(dirDeg), spdKt: Number(spdKt.toFixed(1)), spdMps: Number(mps.toFixed(1)) };
  }

  // Normalize raw sounding levels (from IEM RAOB or Open-Meteo Pressure Levels)
  function normalizeSoundingLevels(rawLevels) {
    const valid = [];
    for (const l of rawLevels || []) {
      if (l.pres == null || l.tmpc == null || !Number.isFinite(l.pres) || !Number.isFinite(l.tmpc)) continue;
      const dwpc = l.dwpc != null && Number.isFinite(l.dwpc) ? Math.min(l.tmpc, l.dwpc) : l.tmpc - 15;
      const hght = l.hght != null && Number.isFinite(l.hght) ? l.hght : 44330 * (1 - Math.pow(l.pres / 1013.25, 0.1903));
      const drct = l.drct != null && Number.isFinite(l.drct) ? l.drct : 250;
      const sknt = l.sknt != null && Number.isFinite(l.sknt) ? l.sknt : 0;
      const uv = windDirSpdToUV(drct, sknt);
      valid.push({
        pres: Number(l.pres),
        hght: Number(hght),
        tmpc: Number(l.tmpc),
        dwpc: Number(dwpc),
        drct: Number(drct),
        sknt: Number(sknt),
        uMps: uv.uMps,
        vMps: uv.vMps
      });
    }
    // Sort strictly from surface (highest pressure) to top (lowest pressure)
    valid.sort((a, b) => b.pres - a.pres);
    // Ensure monotonic height increase
    const dedup = [];
    for (const item of valid) {
      if (!dedup.length || (item.pres < dedup[dedup.length - 1].pres && item.hght > dedup[dedup.length - 1].hght)) {
        dedup.push(item);
      }
    }
    if (!dedup.length) return [];
    const sfcHght = dedup[0].hght;
    for (const item of dedup) {
      item.hghtAgl = Math.max(0, item.hght - sfcHght);
      item.wetBulbC = Number(wetBulbTempC(item.pres, item.tmpc, item.dwpc).toFixed(1));
      item.thetaEK = Number(equivPotentialTempK(item.pres, item.tmpc, item.dwpc).toFixed(1));
    }
    return dedup;
  }

  // Full Scientific Analysis of a Vertical Atmospheric Profile (All 21 Required Parameters)
  function analyzeSounding(rawLevels, meta) {
    const levels = normalizeSoundingLevels(rawLevels);
    if (levels.length < 4) {
      throw new Error('Insufficient valid pressure levels for sounding analysis');
    }

    const sfc = levels[0];
    // 1. Surface-Based Parcel (SBCAPE / SBCIN / LCL / LFC / EL / LI)
    const sb = liftParcel(levels, sfc.pres, sfc.tmpc, sfc.dwpc);

    // 2. 100-hPa Mixed-Layer Parcel (MLCAPE / MLCIN)
    let sumTheta = 0;
    let sumW = 0;
    let nMl = 0;
    for (let p = sfc.pres; p >= sfc.pres - 100; p -= 10) {
      const env = interpProfileAtPres(levels, p);
      if (!env) continue;
      sumTheta += potentialTempK(p, env.tmpc);
      sumW += mixingRatio(p, env.dwpc);
      nMl++;
    }
    const mlTheta = sumTheta / Math.max(1, nMl);
    const mlW = sumW / Math.max(1, nMl);
    const mlTempC = mlTheta * Math.pow(sfc.pres / 1000.0, 0.2854) - 273.15;
    const mlE = (mlW * sfc.pres) / (EPS + mlW);
    const mlDwpc = Math.min(mlTempC, dewpointFromVaporPressure(mlE));
    const ml = liftParcel(levels, sfc.pres, mlTempC, mlDwpc);

    // 3. Most-Unstable Parcel in lowest 300 hPa (MUCAPE)
    let muBest = sfc;
    for (const lv of levels) {
      if (lv.pres < sfc.pres - 300) break;
      if (lv.thetaEK > muBest.thetaEK) muBest = lv;
    }
    const mu = liftParcel(levels, muBest.pres, muBest.tmpc, muBest.dwpc);

    // 4. Classic Stability Indices: Showalter (SI), K-Index, Total Totals (TT)
    const lv850 = interpProfileAtPres(levels, 850);
    const lv700 = interpProfileAtPres(levels, 700);
    const lv500 = interpProfileAtPres(levels, 500);

    let showalterIndex = null;
    let kIndex = null;
    let totalTotals = null;
    let lapse700_500 = null;

    if (lv850 && lv500) {
      const p850Lift = liftParcel(levels, 850, lv850.tmpc, lv850.dwpc);
      showalterIndex = p850Lift.liftedIndex;
      totalTotals = Number((lv850.tmpc + lv850.dwpc - 2 * lv500.tmpc).toFixed(1));
    }
    if (lv850 && lv700 && lv500) {
      kIndex = Number(((lv850.tmpc - lv500.tmpc) + lv850.dwpc - (lv700.tmpc - lv700.dwpc)).toFixed(1));
      const dzKm = Math.max(0.1, (lv500.hght - lv700.hght) / 1000.0);
      lapse700_500 = Number(((lv700.tmpc - lv500.tmpc) / dzKm).toFixed(2));
    }

    // 0-3 km AGL Lapse Rate (°C/km)
    const agl3km = interpProfileAtAgl(levels, 3000);
    const lapse0_3km = agl3km ? Number(((sfc.tmpc - agl3km.tmpc) / 3.0).toFixed(2)) : null;

    // 5. Precipitable Water (PWAT, mm & inches)
    let pwatKgM2 = 0; // 1 kg/m^2 = 1 mm
    for (let i = 0; i < levels.length - 1; i++) {
      const w1 = mixingRatio(levels[i].pres, levels[i].dwpc);
      const w2 = mixingRatio(levels[i + 1].pres, levels[i + 1].dwpc);
      const dpPa = (levels[i].pres - levels[i + 1].pres) * 100.0;
      if (dpPa > 0) pwatKgM2 += (0.5 * (w1 + w2) * dpPa) / G;
    }

    // 6. Freezing Level (0°C) & Wet-Bulb Zero (WBZ)
    let freezingAglM = sfc.tmpc <= 0 ? 0 : null;
    let wbzAglM = sfc.wetBulbC <= 0 ? 0 : null;
    for (let i = 0; i < levels.length - 1; i++) {
      const a = levels[i];
      const b = levels[i + 1];
      if (freezingAglM === null && a.tmpc > 0 && b.tmpc <= 0) {
        const t = a.tmpc / (a.tmpc - b.tmpc);
        freezingAglM = Math.round(a.hghtAgl + t * (b.hghtAgl - a.hghtAgl));
      }
      if (wbzAglM === null && a.wetBulbC > 0 && b.wetBulbC <= 0) {
        const t = a.wetBulbC / (a.wetBulbC - b.wetBulbC);
        wbzAglM = Math.round(a.hghtAgl + t * (b.hghtAgl - a.hghtAgl));
      }
    }

    // 7. Downdraft CAPE (DCAPE): descend moist-adiabatically from minimum theta_e in 700-400 hPa
    let minTeLv = null;
    for (const lv of levels) {
      if (lv.pres <= 700 && lv.pres >= 400) {
        if (!minTeLv || lv.thetaEK < minTeLv.thetaEK) minTeLv = lv;
      }
    }
    let dcape = 0;
    if (minTeLv) {
      let tdParcel = minTeLv.wetBulbC;
      let pCur = minTeLv.pres;
      for (let pNext = pCur + 10; pNext <= sfc.pres; pNext += 10) {
        const tNext = stepMoistAdiabat(pCur, tdParcel, pNext);
        const envA = interpProfileAtPres(levels, pCur);
        const envB = interpProfileAtPres(levels, pNext);
        if (envA && envB) {
          const dz = envA.hght - envB.hght;
          const tMeanP = 0.5 * (tdParcel + tNext) + 273.15;
          const tMeanE = 0.5 * (envA.tmpc + envB.tmpc) + 273.15;
          if (tMeanP < tMeanE && dz > 0) {
            dcape += G * ((tMeanE - tMeanP) / tMeanE) * dz;
          }
        }
        tdParcel = tNext;
        pCur = pNext;
      }
    }

    // 8. Wind Shear, Effective Bulk Shear, Bunkers Storm Motion & Storm-Relative Helicity (SRH)
    const w0 = interpProfileAtAgl(levels, 0);
    const w1 = interpProfileAtAgl(levels, 1000);
    const w3 = interpProfileAtAgl(levels, 3000);
    const w6 = interpProfileAtAgl(levels, 6000);

    const bulkShear0_1Kt =
      w0 && w1 ? Number((Math.hypot(w1.uMps - w0.uMps, w1.vMps - w0.vMps) / 0.514444).toFixed(1)) : 0;
    const bulkShear0_6Kt =
      w0 && w6 ? Number((Math.hypot(w6.uMps - w0.uMps, w6.vMps - w0.vMps) / 0.514444).toFixed(1)) : 0;

    // Effective Bulk Shear (Thompson et al. 2007): effective inflow base to 50% of MU EL height
    let effBulkShearKt = 0;
    if (mu.cape >= 100 && mu.elAglM && mu.elAglM > 2000) {
      const topEff = Math.min(6000, mu.elAglM * 0.5);
      const wTopEff = interpProfileAtAgl(levels, topEff);
      if (w0 && wTopEff) {
        effBulkShearKt = Number((Math.hypot(wTopEff.uMps - w0.uMps, wTopEff.vMps - w0.vMps) / 0.514444).toFixed(1));
      }
    }

    // Bunkers et al. (2000) non-pressure-weighted 0-6 km mean wind & 7.5 m/s orthogonal deviation
    let sumU = 0;
    let sumV = 0;
    let nWind = 0;
    for (let z = 0; z <= 6000; z += 250) {
      const wz = interpProfileAtAgl(levels, z);
      if (wz) {
        sumU += wz.uMps;
        sumV += wz.vMps;
        nWind++;
      }
    }
    const meanU = sumU / Math.max(1, nWind);
    const meanV = sumV / Math.max(1, nWind);

    // 0-500m vs 5.5-6km shear vector for Bunkers deviation
    const wLow = interpProfileAtAgl(levels, 250) || w0;
    const wHigh = interpProfileAtAgl(levels, 5750) || w6 || w3 || w0;
    const dU = wHigh.uMps - wLow.uMps;
    const dV = wHigh.vMps - wLow.vMps;
    const shearMag = Math.hypot(dU, dV) || 1.0;
    const D = 7.5; // m/s Bunkers supercell deviation
    // Right mover: V_mean + D * (k x V_shear)^ = (meanU + D * dV / mag, meanV - D * dU / mag)
    const rmU = meanU + (D * dV) / shearMag;
    const rmV = meanV - (D * dU) / shearMag;
    const lmU = meanU - (D * dV) / shearMag;
    const lmV = meanV + (D * dU) / shearMag;

    // Integrate SRH = - sum [(V(z) - C) x (V(z+dz) - V(z))]_z
    function computeSRH(topM, stormU, stormV) {
      let srh = 0;
      const step = 100;
      for (let z = 0; z < topM; z += step) {
        const a = interpProfileAtAgl(levels, z);
        const b = interpProfileAtAgl(levels, z + step);
        if (!a || !b) continue;
        // (u_b - c_u)*(v_a - c_v) - (u_a - c_u)*(v_b - c_v)
        srh += (b.uMps - stormU) * (a.vMps - stormV) - (a.uMps - stormU) * (b.vMps - stormV);
      }
      return Math.round(srh);
    }

    const srh0_1 = computeSRH(1000, rmU, rmV);
    const srh0_3 = computeSRH(3000, rmU, rmV);

    // 9. Composite Severe Parameters: STP (Fixed-Layer Thompson et al. 2003) & SCP
    const mlLclM = ml.lclAglM != null ? ml.lclAglM : 1500;
    const lclTerm = mlLclM < 1000 ? 1.0 : mlLclM > 2000 ? 0.0 : (2000.0 - mlLclM) / 1000.0;
    const bwd6Mps = bulkShear0_6Kt * 0.514444;
    const shearTerm = bwd6Mps < 12.5 ? 0.0 : bwd6Mps > 30.0 ? 1.5 : bwd6Mps / 20.0;
    const srh1Term = Math.max(0, srh0_1) / 150.0;
    const stp = Number(((ml.cape / 1500.0) * lclTerm * srh1Term * shearTerm).toFixed(2));

    const ebwdMps = (effBulkShearKt || bulkShear0_6Kt) * 0.514444;
    const scpShearTerm = ebwdMps < 10.0 ? 0.0 : ebwdMps > 20.0 ? 1.0 : ebwdMps / 20.0;
    const scp = Number(((mu.cape / 1000.0) * (Math.max(0, srh0_3) / 50.0) * scpShearTerm).toFixed(2));

    // Winter precipitation-type diagnostic from thermal profile (warm nose & surface wet-bulb)
    let maxTwAloft = -99;
    for (const lv of levels) {
      if (lv.hghtAgl >= 300 && lv.hghtAgl <= 4000) {
        if (lv.wetBulbC > maxTwAloft) maxTwAloft = lv.wetBulbC;
      }
    }
    let precipTypeDiag = 'Snow';
    if (sfc.wetBulbC > 2.2) {
      precipTypeDiag = 'Rain';
    } else if (maxTwAloft > 3.0 && sfc.tmpc <= 0.0) {
      precipTypeDiag = 'Freezing Rain (Warm Nose Aloft > +3°C over Sub-Freezing Surface)';
    } else if (maxTwAloft > 1.0 && sfc.tmpc <= 0.5) {
      precipTypeDiag = 'Ice Pellets / Sleet or Freezing Rain Mix';
    } else if (sfc.wetBulbC > 0.3 && maxTwAloft <= 1.0) {
      precipTypeDiag = 'Wet Snow / Rain Mix';
    }

    return {
      meta: Object.assign({ analyzedAt: new Date().toISOString() }, meta || {}),
      levels,
      parcelTraceSB: sb.trace,
      parcelTraceMU: mu.trace,
      indices: {
        sbcape: sb.cape,
        sbcin: sb.cin,
        mlcape: ml.cape,
        mlcin: ml.cin,
        mucape: mu.cape,
        mucin: mu.cin,
        liftedIndex: sb.liftedIndex,
        showalterIndex,
        kIndex,
        totalTotals,
        bulkShear0_1Kt,
        bulkShear0_6Kt,
        effectiveBulkShearKt: effBulkShearKt,
        srh0_1,
        srh0_3,
        lclPresHpa: sb.lclPresHpa,
        lclAglM: sb.lclAglM,
        lfcPresHpa: sb.lfcPresHpa,
        lfcAglM: sb.lfcAglM,
        elPresHpa: sb.elPresHpa,
        elAglM: sb.elAglM,
        pwatMm: Number(pwatKgM2.toFixed(1)),
        pwatIn: Number((pwatKgM2 / 25.4).toFixed(2)),
        lapse0_3km,
        lapse700_500,
        freezingLevelM: freezingAglM,
        freezingLevelFt: freezingAglM != null ? Math.round(freezingAglM * 3.28084) : null,
        wetBulbZeroM: wbzAglM,
        wetBulbZeroFt: wbzAglM != null ? Math.round(wbzAglM * 3.28084) : null,
        stp,
        scp,
        dcape: Math.round(dcape),
        bunkersRM: uvToWindDirSpd(rmU, rmV),
        bunkersLM: uvToWindDirSpd(lmU, lmV),
        meanWind0_6: uvToWindDirSpd(meanU, meanV),
        precipTypeDiag
      }
    };
  }

  // Interactive Skew-T Log-P Canvas Renderer (supports primary + optional comparison overlay)
  function renderSkewT(canvas, analysis, compareAnalysis) {
    if (!canvas || !analysis) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const pad = { l: 46, r: 54, t: 22, b: 32 };
    const pw = W - pad.l - pad.r;
    const ph = H - pad.t - pad.b;

    const pMax = 1050;
    const pMin = 100;
    const tMinBottom = -35;
    const tMaxBottom = 45;
    const skewSlope = 36; // degrees C skew across vertical log-p domain

    const pToY = (p) => pad.t + ph * (1 - Math.log(pMax / p) / Math.log(pMax / pMin));
    const tpToX = (tC, p) => {
      const yNorm = (pad.t + ph - pToY(p)) / ph; // 0 at bottom (1050), 1 at top (100)
      const skewedT = tC + yNorm * skewSlope;
      return pad.l + ((skewedT - tMinBottom) / (tMaxBottom - tMinBottom)) * pw;
    };

    // Background
    ctx.fillStyle = '#090f1a';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.l, pad.t, pw, ph);
    ctx.clip();

    // Skewed Isotherms (-80°C to +40°C every 10°C; 0°C highlighted cyan)
    for (let t = -90; t <= 50; t += 10) {
      ctx.beginPath();
      ctx.strokeStyle = t === 0 ? 'rgba(56, 189, 248, 0.55)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = t === 0 ? 1.5 : 1;
      ctx.moveTo(tpToX(t, pMax), pToY(pMax));
      ctx.lineTo(tpToX(t, pMin), pToY(pMin));
      ctx.stroke();
    }

    // Dry Adiabats (theta = -20°C to +120°C)
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.13)';
    ctx.lineWidth = 1;
    for (let thC = -20; thC <= 130; thC += 15) {
      const thK = thC + 273.15;
      ctx.beginPath();
      for (let p = pMax; p >= pMin; p -= 25) {
        const tC = thK * Math.pow(p / 1000.0, 0.2854) - 273.15;
        const x = tpToX(tC, p);
        const y = pToY(p);
        if (p === pMax) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Moist Adiabats
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.14)';
    for (let tw0 = -10; tw0 <= 32; tw0 += 6) {
      ctx.beginPath();
      let tc = tw0;
      ctx.moveTo(tpToX(tc, 1000), pToY(1000));
      for (let p = 1000; p > 150; p -= 25) {
        tc = stepMoistAdiabat(p, tc, p - 25);
        ctx.lineTo(tpToX(tc, p - 25), pToY(p - 25));
      }
      ctx.stroke();
    }

    // Isobars
    const isobars = [1000, 925, 850, 700, 500, 400, 300, 250, 200, 150, 100];
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    for (const p of isobars) {
      const y = pToY(p);
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + pw, y);
      ctx.stroke();
    }

    // Shade SBCAPE (positive buoyancy) and SBCIN
    if (analysis.parcelTraceSB && analysis.parcelTraceSB.length > 2) {
      for (let i = 0; i < analysis.parcelTraceSB.length - 1; i++) {
        const a = analysis.parcelTraceSB[i];
        const b = analysis.parcelTraceSB[i + 1];
        const envA = interpProfileAtPres(analysis.levels, a.pres);
        const envB = interpProfileAtPres(analysis.levels, b.pres);
        if (!envA || !envB) continue;
        if (a.tpC > envA.tmpc && a.pres <= analysis.indices.lclPresHpa) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
          ctx.beginPath();
          ctx.moveTo(tpToX(envA.tmpc, a.pres), pToY(a.pres));
          ctx.lineTo(tpToX(a.tpC, a.pres), pToY(a.pres));
          ctx.lineTo(tpToX(b.tpC, b.pres), pToY(b.pres));
          ctx.lineTo(tpToX(envB.tmpc, b.pres), pToY(b.pres));
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Optional comparison sounding overlay (dashed)
    if (compareAnalysis && compareAnalysis.levels) {
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
      ctx.beginPath();
      compareAnalysis.levels.forEach((lv, i) => {
        const x = tpToX(lv.tmpc, lv.pres);
        const y = pToY(lv.pres);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.beginPath();
      compareAnalysis.levels.forEach((lv, i) => {
        const x = tpToX(lv.dwpc, lv.pres);
        const y = pToY(lv.pres);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Wet-Bulb Trace (cyan thin)
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    analysis.levels.forEach((lv, i) => {
      const x = tpToX(lv.wetBulbC, lv.pres);
      const y = pToY(lv.pres);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Dewpoint Trace (emerald bold)
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    analysis.levels.forEach((lv, i) => {
      const x = tpToX(lv.dwpc, lv.pres);
      const y = pToY(lv.pres);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Temperature Trace (crimson bold)
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    analysis.levels.forEach((lv, i) => {
      const x = tpToX(lv.tmpc, lv.pres);
      const y = pToY(lv.pres);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Surface-Based Parcel Trace (amber dashed)
    if (analysis.parcelTraceSB && analysis.parcelTraceSB.length) {
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      analysis.parcelTraceSB.forEach((pt, i) => {
        const x = tpToX(pt.tpC, pt.pres);
        const y = pToY(pt.pres);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Key Level Markers (LCL, LFC, EL)
    const drawLevelTag = (pres, label, color) => {
      if (!pres || pres < pMin || pres > pMax) return;
      const y = pToY(pres);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pad.l + pw - 52, y);
      ctx.lineTo(pad.l + pw, y);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${label} ${pres}`, pad.l + pw - 50, y - 3);
    };
    drawLevelTag(analysis.indices.lclPresHpa, 'LCL', '#38bdf8');
    drawLevelTag(analysis.indices.lfcPresHpa, 'LFC', '#f59e0b');
    drawLevelTag(analysis.indices.elPresHpa, 'EL', '#f43f5e');

    ctx.restore();

    // Border & Axis Labels
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(pad.l, pad.t, pw, ph);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    for (const p of [1000, 850, 700, 500, 300, 200, 100]) {
      ctx.fillText(`${p}`, pad.l - 5, pToY(p) + 3);
    }
    ctx.textAlign = 'center';
    for (let t = -30; t <= 40; t += 10) {
      const x = tpToX(t, pMax);
      if (x >= pad.l && x <= pad.l + pw) {
        ctx.fillText(`${t}°C`, x, pad.t + ph + 16);
      }
    }

    // Wind Barbs Staff on Right Margin
    const staffX = pad.l + pw + 26;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(staffX, pad.t);
    ctx.lineTo(staffX, pad.t + ph);
    ctx.stroke();

    const barbPres = [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150];
    for (const bp of barbPres) {
      if (bp > analysis.levels[0].pres) continue;
      const env = interpProfileAtPres(analysis.levels, bp);
      if (!env) continue;
      const w = uvToWindDirSpd(env.uMps, env.vMps);
      drawWindBarb(ctx, staffX, pToY(bp), w.dirDeg, w.spdKt, '#e2e8f0');
    }
  }

  function drawWindBarb(ctx, x, y, dirDeg, spdKt, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(((dirDeg - 180) * Math.PI) / 180.0);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.3;

    const len = 18;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, len);
    ctx.stroke();

    let rem = Math.round(spdKt / 5) * 5;
    let pos = len;
    while (rem >= 50) {
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(7, pos - 3);
      ctx.lineTo(0, pos - 6);
      ctx.closePath();
      ctx.fill();
      pos -= 7;
      rem -= 50;
    }
    while (rem >= 10) {
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(7, pos - 2.5);
      ctx.stroke();
      pos -= 3.5;
      rem -= 10;
    }
    if (rem >= 5) {
      ctx.beginPath();
      ctx.moveTo(0, Math.min(pos, len - 3));
      ctx.lineTo(4, Math.min(pos, len - 3) - 1.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Hodograph Canvas Renderer (height-colored wind shear + Bunkers RM/LM + 0-3 km SRH inflow)
  function renderHodograph(canvas, analysis) {
    if (!canvas || !analysis) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#090f1a';
    ctx.fillRect(0, 0, W, H);

    const cx = W * 0.5;
    const cy = H * 0.5;
    const maxKt = 90;
    const radius = Math.min(W, H) * 0.43;
    const ktToPx = radius / maxKt;
    const uvToXY = (uMps, vMps) => ({
      x: cx + (uMps / 0.514444) * ktToPx,
      y: cy - (vMps / 0.514444) * ktToPx
    });

    // Speed rings (20, 40, 60, 80 kt)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    for (let kt = 20; kt <= 80; kt += 20) {
      ctx.beginPath();
      ctx.arc(cx, cy, kt * ktToPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '9px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${kt}kt`, cx + 3, cy - kt * ktToPx + 10);
    }

    // Axes
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Shade 0-3 km Storm-Relative Helicity sector from Bunkers RM
    const rmVec = windDirSpdToUV(analysis.indices.bunkersRM.dirDeg, analysis.indices.bunkersRM.spdKt);
    const rmPt = uvToXY(rmVec.uMps, rmVec.vMps);
    const pts0_3 = [];
    for (let z = 0; z <= 3000; z += 250) {
      const wz = interpProfileAtAgl(analysis.levels, z);
      if (wz) pts0_3.push(uvToXY(wz.uMps, wz.vMps));
    }
    if (pts0_3.length >= 2) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.moveTo(rmPt.x, rmPt.y);
      for (const p of pts0_3) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fill();
    }

    // Height-segmented Hodograph Trace (0-1km red, 1-3km orange, 3-6km yellow/green, 6-9km cyan)
    const segColors = [
      { z0: 0, z1: 1000, color: '#ef4444' },
      { z0: 1000, z1: 3000, color: '#f97316' },
      { z0: 3000, z1: 6000, color: '#22c55e' },
      { z0: 6000, z1: 10000, color: '#38bdf8' }
    ];
    ctx.lineWidth = 2.6;
    for (const seg of segColors) {
      ctx.strokeStyle = seg.color;
      ctx.beginPath();
      let started = false;
      for (let z = seg.z0; z <= seg.z1; z += 200) {
        const wz = interpProfileAtAgl(analysis.levels, z);
        if (!wz) continue;
        const p = uvToXY(wz.uMps, wz.vMps);
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      }
      ctx.stroke();
    }

    // Bunkers RM & LM markers
    const lmVec = windDirSpdToUV(analysis.indices.bunkersLM.dirDeg, analysis.indices.bunkersLM.spdKt);
    const lmPt = uvToXY(lmVec.uMps, lmVec.vMps);

    const drawMarker = (pt, label, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(label, pt.x + 6, pt.y + 3);
    };
    drawMarker(rmPt, 'RM', '#fbbf24');
    drawMarker(lmPt, 'LM', '#38bdf8');
  }

  // Classic Heat Index (Rothfusz NWS) and Wind Chill (NWS 2001) helpers
  function computeHeatIndexF(tempF, rhPct) {
    if (tempF < 80 || rhPct < 40) return tempF;
    const T = tempF;
    const R = rhPct;
    return Number(
      (
        -42.379 +
        2.04901523 * T +
        10.14333127 * R -
        0.22475541 * T * R -
        0.00683783 * T * T -
        0.05481717 * R * R +
        0.00122874 * T * T * R +
        0.00085282 * T * R * R -
        0.00000199 * T * T * R * R
      ).toFixed(1)
    );
  }

  function computeWindChillF(tempF, windMph) {
    if (tempF > 50 || windMph <= 3) return tempF;
    const v16 = Math.pow(windMph, 0.16);
    return Number((35.74 + 0.6215 * tempF - 35.75 * v16 + 0.4275 * tempF * v16).toFixed(1));
  }

  global.AtmosphereThermo = {
    satVaporPressure,
    mixingRatio,
    wetBulbTempC,
    computeLCL,
    equivPotentialTempK,
    analyzeSounding,
    renderSkewT,
    renderHodograph,
    computeHeatIndexF,
    computeWindChillF,
    uvToWindDirSpd,
    windDirSpdToUV
  };
})(typeof window !== 'undefined' ? window : globalThis);
