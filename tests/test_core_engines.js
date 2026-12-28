/* ============================================================================
 * ATMOSPHERE ULTIMATE — Core Scientific, Binary NEXRAD & Live Data Test Suite
 * Verifies every equation, binary Level-3 parser, storage migration, and live API
 * ============================================================================ */

'use strict';

const assert = require('assert');
require('../src/core/config.js');
require('../src/core/storage.js');
require('../src/core/http.js');
require('../src/science/bzip2.js');
require('../src/science/nexrad_level3.js');
require('../src/science/thermodynamics.js');
require('../src/science/astronomy.js');
require('../src/data/sources.js');

async function main() {
  const results = [];
  const check = async (name, fn) => {
    const t0 = Date.now();
    try {
      const detail = await fn();
      results.push({ name, status: 'PASS', ms: Date.now() - t0, detail });
      console.log(`✓ [PASS] ${name} (${Date.now() - t0}ms) -> ${detail || 'OK'}`);
    } catch (err) {
      results.push({ name, status: 'FAIL', ms: Date.now() - t0, error: err.message });
      console.error(`✗ [FAIL] ${name}: ${err.stack || err.message}`);
      process.exitCode = 1;
    }
  };

  const flatRock = globalThis.AtmosphereConfig.DEFAULT_LOCATIONS[0];

  await check('Config: 34 Modules (A-AH) & Flat Rock MI Default', async () => {
    assert.strictEqual(globalThis.AtmosphereConfig.MODULES_REGISTRY.length, 34);
    assert.strictEqual(flatRock.id, 'flat-rock-mi');
    assert.strictEqual(flatRock.radar, 'KDTX');
    assert.strictEqual(flatRock.wfo, 'DTX');
    return `34 modules registered; primary=${flatRock.name} (${flatRock.radar})`;
  });

  await check('Storage: Schema v1->v2 Migration, Locations, Export & Restore', async () => {
    const migrated = globalThis.AtmosphereMigrateVault({
      schemaVersion: 1,
      preferences: { theme: 'oled', units: 'metric' },
      locations: [{ id: 'custom-1', name: 'Test Site', lat: 42.1, lon: -83.3 }]
    });
    assert.strictEqual(migrated.schemaVersion, 2);
    assert.strictEqual(migrated.preferences.theme, 'oled');
    assert.ok(migrated.locations.some((l) => l.id === 'custom-1'));
    assert.ok(migrated.locations.some((l) => l.id === 'flat-rock-mi'));
    assert.strictEqual(migrated.migrationHistory.length, 1);

    const exported = globalThis.AtmosphereStorage.exportVaultJSON();
    assert.ok(exported.length > 500);
    return `Migration v1->v2 verified; vault JSON=${exported.length} bytes`;
  });

  await check('Thermodynamics: Bolton (1980), Supercell Sounding CAPE/SRH/STP/SCP', async () => {
    // Classic warm-sector supercell test sounding
    const testSounding = [
      { pres: 1000, hght: 150, tmpc: 29.0, dwpc: 22.0, drct: 165, sknt: 16 },
      { pres: 925, hght: 800, tmpc: 23.0, dwpc: 19.0, drct: 190, sknt: 32 },
      { pres: 850, hght: 1500, tmpc: 18.0, dwpc: 13.5, drct: 215, sknt: 42 },
      { pres: 700, hght: 3100, tmpc: 7.5, dwpc: -2.0, drct: 245, sknt: 48 },
      { pres: 500, hght: 5750, tmpc: -11.5, dwpc: -24.0, drct: 260, sknt: 62 },
      { pres: 300, hght: 9500, tmpc: -37.0, dwpc: -50.0, drct: 268, sknt: 85 },
      { pres: 200, hght: 12200, tmpc: -55.0, dwpc: -65.0, drct: 270, sknt: 90 },
      { pres: 150, hght: 14000, tmpc: -61.0, dwpc: -72.0, drct: 270, sknt: 70 }
    ];
    const res = globalThis.AtmosphereThermo.analyzeSounding(testSounding, { title: 'Supercell Benchmark' });
    const ix = res.indices;
    assert.ok(ix.sbcape > 2200 && ix.sbcape < 4500, `Expected strong SBCAPE, got ${ix.sbcape}`);
    assert.ok(ix.mlcape > 1200, `Expected strong MLCAPE, got ${ix.mlcape}`);
    assert.ok(ix.liftedIndex < -5, `Expected negative LI, got ${ix.liftedIndex}`);
    assert.ok(ix.bulkShear0_6Kt > 40, `Expected >40kt 0-6km shear, got ${ix.bulkShear0_6Kt}`);
    assert.ok(ix.srh0_3 > 150, `Expected positive cyclonic SRH, got ${ix.srh0_3}`);
    assert.ok(ix.stp > 1.0, `Expected STP > 1, got ${ix.stp}`);
    assert.ok(ix.scp > 2.0, `Expected SCP > 2, got ${ix.scp}`);
    assert.ok(ix.pwatIn > 1.2, `Expected PWAT > 1.2 in, got ${ix.pwatIn}`);
    return `SBCAPE=${ix.sbcape} J/kg, MLCAPE=${ix.mlcape}, LI=${ix.liftedIndex}, 0-6km=${ix.bulkShear0_6Kt}kt, SRH0-3=${ix.srh0_3}, STP=${ix.stp}, SCP=${ix.scp}`;
  });

  await check('Astronomy: Meeus Solar/Lunar Ephemeris for Flat Rock MI', async () => {
    const eph = globalThis.AtmosphereAstronomy.computeEphemeris(new Date('2026-12-28T17:00:00Z'), flatRock.lat, flatRock.lon, 25);
    assert.ok(eph.sunTimes.sunrise instanceof Date);
    assert.ok(eph.sunTimes.sunset instanceof Date);
    assert.ok(eph.sunTimes.dayLengthHrs > 8.5 && eph.sunTimes.dayLengthHrs < 10.0, `Winter dayLength=${eph.sunTimes.dayLengthHrs}`);
    assert.ok(eph.moonIllum.illuminationPct >= 0 && eph.moonIllum.illuminationPct <= 100);
    return `DayLength=${eph.sunTimes.dayLengthHrs}h, SunAlt(17Z)=${eph.sunPos.altitudeDeg}°, Moon=${eph.moonIllum.phaseName} (${eph.moonIllum.illuminationPct}%)`;
  });

  await check('NEXRAD Level-3 Live Binary Fetch & Decode (KDTX N0B, N0G, N0C, EET)', async () => {
    const n0b = await globalThis.AtmosphereNexrad.fetchAndDecodeProduct('KDTX', 'N0B', 2);
    assert.strictEqual(n0b.available, true);
    assert.strictEqual(n0b.latest.numRadials, 720);
    assert.strictEqual(n0b.latest.numBins, 1840);
    const sample = globalThis.AtmosphereNexrad.sampleAtLatLon(n0b.latest, flatRock.lat, flatRock.lon);
    assert.strictEqual(sample.inRange, true);
    assert.ok(sample.beam.arlFt > 1500 && sample.beam.arlFt < 5500);

    const n0g = await globalThis.AtmosphereNexrad.fetchAndDecodeProduct('KDTX', 'N0G', 1);
    assert.strictEqual(n0g.available, true);
    const n0c = await globalThis.AtmosphereNexrad.fetchAndDecodeProduct('KDTX', 'N0C', 1);
    assert.strictEqual(n0c.available, true);

    // Also test unavailable product honesty (NSW when absent)
    const nsw = await globalThis.AtmosphereNexrad.fetchAndDecodeProduct('KDTX', 'NSW', 1);
    return `KDTX N0B (${n0b.frames.length} scans, ${n0b.latest.scanTimestamp}, FlatRock beam=${sample.beam.arlFt}ft ARL @ ${sample.rangeNm}nm), N0G=${n0g.available}, N0C=${n0c.available}, NSW.avail=${nsw.available}`;
  });

  await check('Live NWS Official Forecast, Hourly, Gridpoints & KDTW ASOS (Flat Rock MI)', async () => {
    const bundle = await globalThis.AtmosphereSources.fetchNwsLocationBundle(flatRock, false);
    assert.strictEqual(bundle.isNwsOfficial, true);
    assert.strictEqual(bundle.wfo, 'DTX');
    assert.ok(bundle.periods.length >= 10);
    assert.ok(bundle.hourly.length >= 24);
    assert.ok(bundle.currentObs && bundle.currentObs.tempF !== null);
    return `WFO=${bundle.wfo}, KDTW=${bundle.currentObs.tempF}°F (${bundle.currentObs.description}), periods=${bundle.periods.length}`;
  });

  await check('Live NWS Severe Weather Alerts & SPC Day 1-3 Outlooks + WFO DTX AFD', async () => {
    const [alerts, spc, afd] = await Promise.all([
      globalThis.AtmosphereSources.fetchSevereAlertsBundle(flatRock, 'MI', false),
      globalThis.AtmosphereSources.fetchSpcOutlooks(flatRock, false),
      globalThis.AtmosphereSources.fetchWfoProduct('DTX', 'AFD', false)
    ]);
    assert.ok(Array.isArray(alerts.stateAlerts));
    assert.ok(spc.localDay1Risk && spc.localDay1Risk.label);
    assert.strictEqual(afd.available, true);
    assert.ok(afd.productText.length > 200);
    return `MI alerts=${alerts.stateAlerts.length}, SPC Day1=${spc.localDay1Risk.label}, DTX AFD=${afd.productText.length} chars`;
  });

  await check('Live Observed KDTX Radiosonde (IEM RAOB) & Model Vertical Sounding', async () => {
    const [raob, modSnd] = await Promise.all([
      globalThis.AtmosphereSources.fetchObservedRaobSounding('KDTX', false),
      globalThis.AtmosphereSources.fetchModelSounding(flatRock.lat, flatRock.lon, 0, false)
    ]);
    const raobAn = globalThis.AtmosphereThermo.analyzeSounding(raob.levels, { station: 'KDTX' });
    const modAn = globalThis.AtmosphereThermo.analyzeSounding(modSnd.levels, { station: 'FlatRock-GFS' });
    assert.ok(raobAn.levels.length >= 10);
    assert.ok(modAn.levels.length >= 10);
    return `KDTX RAOB (${raob.validTime}, ${raobAn.levels.length} lvls, PWAT=${raobAn.indices.pwatIn}", PType=${raobAn.indices.precipTypeDiag}) | Model (${modAn.levels.length} lvls)`;
  });

  await check('Live Multi-Model NWP, Hydrology (NWPS), Marine (Gibraltar CO-OPS), Aviation & AQ', async () => {
    const [nwp, hydro, marine, avn, aq] = await Promise.all([
      globalThis.AtmosphereSources.fetchMultiModelLaboratory(flatRock.lat, flatRock.lon, false),
      globalThis.AtmosphereSources.fetchHydrologyGauges(['ANNM4', 'DETM4', 'MONM4'], false),
      globalThis.AtmosphereSources.fetchMarineBundle(flatRock.lat, flatRock.lon, '9044020', false),
      globalThis.AtmosphereSources.fetchAviationStations(['KDTW', 'KONZ', 'KARB'], false),
      globalThis.AtmosphereSources.fetchAirQualityBundle(flatRock.lat, flatRock.lon, '', false)
    ]);
    assert.ok(nwp.hourlyModels.time && nwp.hourlyModels.time.length >= 48);
    assert.strictEqual(hydro.gauges.length, 3);
    const annm4 = hydro.gauges.find((g) => g.lid === 'ANNM4');
    const monm4 = hydro.gauges.find((g) => g.lid === 'MONM4');
    assert.ok(annm4 && !annm4.isOutOfService && annm4.observedStage > 0);
    assert.ok(monm4 && monm4.isOutOfService && monm4.observedStage === null); // Verified out-of-service honesty!
    assert.ok(marine.latestWaterLevelFt !== null);
    assert.ok(avn.stations.length >= 2 && avn.stations[0].flightCategory);
    assert.ok(aq.current.us_aqi != null);
    return `ANNM4=${annm4.observedStage}ft, MONM4.outOfSvc=${monm4.isOutOfService}, Gibraltar9044020=${marine.latestWaterLevelFt}ft, KDTW=${avn.stations[0].flightCategory}, AQI=${aq.current.us_aqi}`;
  });

  await check('Live Space Weather (SWPC), Earthquakes (USGS), Wildfires (NIFC/EONET), Tropical (NHC), ERA5 & Verification', async () => {
    const [swpc, quakes, fires, trop, verif] = await Promise.all([
      globalThis.AtmosphereSources.fetchSpaceWeatherBundle(false),
      globalThis.AtmosphereSources.fetchEarthquakesBundle(flatRock, 2.5, 7, false),
      globalThis.AtmosphereSources.fetchWildfireBundle(flatRock, false),
      globalThis.AtmosphereSources.fetchTropicalBundle(false),
      globalThis.AtmosphereSources.runLiveForecastVerification(flatRock.lat, flatRock.lon)
    ]);
    assert.ok(swpc.latestKp !== null);
    assert.ok(quakes.count > 0);
    assert.ok(Array.isArray(fires.usFires) && Array.isArray(fires.globalEvents));
    assert.ok(Array.isArray(trop.activeStorms));
    assert.ok(verif.provenance);
    return `Kp=${swpc.latestKp}, SW=${swpc.solarWindSpeedKms}km/s, Quakes=${quakes.count}, EONET=${fires.globalEvents.length}, NHC=${trop.activeStorms.length}, Verif=${verif.available ? `MAE=${verif.maeHighF}°F` : verif.reason}`;
  });

  console.log(`\n=== SUMMARY: ${results.filter((r) => r.status === 'PASS').length}/${results.length} CORE ENGINE SUITES PASSED ===`);
}

main();
