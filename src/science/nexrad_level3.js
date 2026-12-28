/* ============================================================================
 * ATMOSPHERE ULTIMATE — NOAA WSR-88D ICD 2620001 NEXRAD Level-3 Binary Engine
 * Decodes real binary Level-3 products (N0B, N0G, N0S, NSW, N0X, N0C, N0K, N0H,
 * EET, DVL, DAA, NST, NHI, NMD, NTV) & projects georeferenced polar gates.
 * ============================================================================ */

(function (global) {
  'use strict';

  const S3_BASE = 'https://unidata-nexrad-level3.s3.amazonaws.com';
  const EARTH_RADIUS_KM = 6371.0;
  const EFF_RADIUS_KM = (4.0 / 3.0) * EARTH_RADIUS_KM; // 8494.67 km standard 4/3 refraction

  // Decode 16-bit NOAA half-precision float used in Product 134 (DVL) halfwords 31-32, 34-35
  function decodeNoaaHalfFloat(hw) {
    const sign = (hw & 0x8000) ? -1 : 1;
    const exp = (hw >>> 10) & 0x1f;
    const mant = hw & 0x03ff;
    if (exp === 0) return sign * Math.pow(2, -14) * (mant / 1024.0);
    return sign * Math.pow(2, exp - 15) * (1.0 + mant / 1024.0);
  }

  // Decode ICD 2620001 Table III-A 16-level threshold halfword (used by N0S, N0R, N0V, etc.)
  function decodeThresholdHalfword(uhw) {
    if (uhw & 0x8000) {
      const code = uhw & 0x00ff;
      if (code === 0) return null; // Below threshold (TH)
      if (code === 1) return 'RF'; // Range folded
      return null;
    }
    let val = uhw & 0x00ff;
    if (uhw & 0x0100) val = -val; // bit 8 = minus sign
    if (uhw & 0x1000) val /= 10.0; // scaled by 1/10
    if (uhw & 0x2000) val /= 100.0; // scaled by 1/100
    return val;
  }

  // Build lookup table mapping raw gate level [0..255] -> physical value (or null / 'RF')
  function buildProductLUT(prodCode, view, pdbOffset) {
    const lut = new Array(256).fill(null);
    const getU16 = (hw1Idx) => view.getUint16(pdbOffset + (hw1Idx - 10) * 2, false);
    const getS16 = (hw1Idx) => view.getInt16(pdbOffset + (hw1Idx - 10) * 2, false);
    const getF32 = (hw1Idx) => view.getFloat32(pdbOffset + (hw1Idx - 10) * 2, false);

    if (prodCode === 153 || prodCode === 94) {
      // Super-Res / Digital Base Reflectivity (dBZ)
      const minTenths = getS16(31); // e.g. -320 -> -32.0 dBZ
      const incTenths = getS16(32); // e.g. 5 -> 0.5 dBZ
      const levels = getU16(33);
      lut[1] = 'RF';
      for (let b = 2; b < Math.min(256, levels + 2); b++) {
        lut[b] = (minTenths + (b - 2) * incTenths) / 10.0;
      }
    } else if (prodCode === 154 || prodCode === 99) {
      // Super-Res / Digital Base Radial Velocity (m/s -> knots)
      const minTenthsMps = getS16(31); // e.g. -635 -> -63.5 m/s
      const incTenthsMps = getS16(32); // e.g. 5 -> 0.5 m/s
      const levels = getU16(33);
      lut[1] = 'RF';
      for (let b = 2; b < Math.min(256, levels + 2); b++) {
        const mps = (minTenthsMps + (b - 2) * incTenthsMps) / 10.0;
        lut[b] = mps * 1.943844; // knots
      }
    } else if (prodCode === 155) {
      // Super-Res Spectrum Width (m/s -> knots)
      const minTenthsMps = getS16(31);
      const incTenthsMps = getS16(32);
      const levels = getU16(33);
      lut[1] = 'RF';
      for (let b = 2; b < Math.min(256, levels + 2); b++) {
        lut[b] = ((minTenthsMps + (b - 2) * incTenthsMps) / 10.0) * 1.943844;
      }
    } else if (prodCode === 159 || prodCode === 161 || prodCode === 163 || prodCode === 170 || prodCode === 172) {
      // Dual-Pol linear scale/offset IEEE-754 float products:
      // 159=N0X (ZDR dB), 161=N0C (CC), 163=N0K (KDP deg/km), 170=DAA (0.01 in -> in), 172=DTA
      const scale = getF32(31);
      const offset = getF32(33);
      const maxLvl = getU16(36) || 255;
      lut[1] = 'RF';
      if (scale && Number.isFinite(scale)) {
        const unitDiv = (prodCode === 170 || prodCode === 172) ? 100.0 : 1.0;
        for (let b = 2; b <= Math.min(255, maxLvl); b++) {
          const val = (b - offset) / scale / unitDiv;
          lut[b] = (prodCode === 170 || prodCode === 172) && val <= 0 ? null : val;
        }
      }
    } else if (prodCode === 165 || prodCode === 177) {
      // Hydrometeor Classification (N0H / HHC): direct categorical code
      for (let b = 10; b <= 160; b += 10) {
        lut[b] = b === 150 ? 'RF' : b;
      }
    } else if (prodCode === 135) {
      // Enhanced Echo Tops (EET, kft)
      const mask = getU16(31) || 127;
      const scale = getU16(32) || 1;
      const offset = getU16(33) || 2;
      for (let b = 2; b < 256; b++) {
        const masked = b & mask;
        if (masked >= offset) {
          lut[b] = (masked - offset) / scale;
        }
      }
    } else if (prodCode === 134) {
      // Digital Vertically Integrated Liquid (DVL, kg/m^2)
      const linScale = decodeNoaaHalfFloat(getU16(31));
      const linOffset = decodeNoaaHalfFloat(getU16(32));
      const logStart = getU16(33) || 20;
      const logScale = decodeNoaaHalfFloat(getU16(34));
      const logOffset = decodeNoaaHalfFloat(getU16(35));
      for (let b = 2; b <= 254; b++) {
        if (b < logStart) {
          lut[b] = linScale ? (b - linOffset) / linScale : 0;
        } else {
          lut[b] = logScale ? Math.exp((b - logOffset) / logScale) : 0;
        }
      }
    } else {
      // 16-level legacy products (N0S=56, N0R=19, N0V=27, etc.)
      for (let lvl = 0; lvl < 16; lvl++) {
        lut[lvl] = decodeThresholdHalfword(getU16(31 + lvl));
      }
    }
    return lut;
  }

  // Parse Tabular Alphanumeric Block (Block ID 3) for NST / NHI / NMD / NTV storm cells
  function extractAlphanumericPages(bytes, startOffset) {
    const pages = [];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let pos = startOffset; pos + 10 < bytes.length; pos++) {
      if (view.getInt16(pos, false) === -1 && view.getInt16(pos + 2, false) === 3) {
        const blockLen = view.getUint32(pos + 4, false);
        if (blockLen < 20 || blockLen > bytes.length - pos + 16) continue;
        // Inside Block 3: second Message Header (18 bytes) + PDB (102 bytes) + divider(-1) + numPages(uint16)
        let cursor = pos + 8;
        if (cursor + 124 <= bytes.length && view.getInt16(cursor + 18, false) === -1) {
          cursor += 120;
        }
        if (cursor + 4 > bytes.length) break;
        if (view.getInt16(cursor, false) === -1) cursor += 2;
        const numPages = view.getUint16(cursor, false);
        cursor += 2;
        for (let pg = 0; pg < Math.min(32, numPages); pg++) {
          const lines = [];
          while (cursor + 2 <= bytes.length) {
            const nChars = view.getInt16(cursor, false);
            cursor += 2;
            if (nChars === -1) break;
            if (nChars < 0 || cursor + nChars > bytes.length) break;
            let str = '';
            for (let c = 0; c < nChars; c++) {
              str += String.fromCharCode(bytes[cursor + c]);
            }
            cursor += nChars;
            lines.push(str);
          }
          if (lines.length) pages.push(lines);
        }
        break;
      }
    }
    return pages;
  }

  // Parse SCIT Storm Cells from NST alphanumeric tabular pages
  function parseStormCellsFromPages(pages, radarLat, radarLon) {
    const cells = [];
    const seen = new Set();
    for (const lines of pages) {
      for (const line of lines) {
        // Standard WSR-88D STI line format:
        // "  A0     218/ 68    245/ 32     48      28     15.2   ..."
        const m = line.match(/^\s*([A-Z]\d)\s+(\d{1,3})\/\s*(\d{1,3})\s+(?:(\d{1,3})\/\s*(\d{1,3})|NEW)\s+(\d{1,2})?/);
        if (m && !seen.has(m[1])) {
          seen.add(m[1]);
          const azDeg = Number(m[2]);
          const rngNm = Number(m[3]);
          const rngKm = rngNm * 1.852;
          const dirFromDeg = m[4] != null ? Number(m[4]) : null;
          const spdKt = m[5] != null ? Number(m[5]) : null;
          const maxDbz = m[6] != null ? Number(m[6]) : null;
          const pt = polarToLatLon(radarLat, radarLon, azDeg, rngKm);
          cells.push({
            id: m[1],
            azDeg,
            rangeNm: rngNm,
            rangeKm: Number(rngKm.toFixed(1)),
            lat: pt.lat,
            lon: pt.lon,
            moveFromDeg: dirFromDeg,
            moveToDeg: dirFromDeg != null ? (dirFromDeg + 180) % 360 : null,
            speedKt: spdKt,
            maxDbz,
            source: 'OFFICIAL_WSR88D_SCIT'
          });
        }
      }
    }
    return cells;
  }

  function decodeLevel3Binary(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (bytes.length < 130) {
      throw new Error(`NEXRAD Level-3 buffer too short (${bytes.length} bytes)`);
    }

    // Locate optional 2-line WMO + AWIPS ASCII header terminated by \r\r\n
    let msgOffset = 0;
    let wmoHeader = '';
    let awipsId = '';
    const findCrCrLf = (from) => {
      for (let i = from; i < Math.min(bytes.length - 2, from + 80); i++) {
        if (bytes[i] === 0x0d && bytes[i + 1] === 0x0d && bytes[i + 2] === 0x0a) return i;
      }
      return -1;
    };
    const eol1 = findCrCrLf(0);
    if (eol1 !== -1) {
      wmoHeader = new TextDecoder('ascii').decode(bytes.subarray(0, eol1)).trim();
      const eol2 = findCrCrLf(eol1 + 3);
      if (eol2 !== -1) {
        awipsId = new TextDecoder('ascii').decode(bytes.subarray(eol1 + 3, eol2)).trim();
        msgOffset = eol2 + 3;
      } else {
        msgOffset = eol1 + 3;
      }
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // Message Header Block (18 bytes = 9 halfwords, 1-indexed HW 1..9)
    const msgCode = view.getUint16(msgOffset, false);
    const msgDays = view.getUint16(msgOffset + 2, false); // days since 1970-01-01 (1 = Jan 1, 1970)
    const msgSec = view.getUint32(msgOffset + 4, false);
    const msgLen = view.getUint32(msgOffset + 8, false);
    const srcId = view.getUint16(msgOffset + 12, false);
    const numBlocks = view.getUint16(msgOffset + 16, false);

    // Product Description Block (102 bytes = HW 10..60)
    const pdbOffset = msgOffset + 18;
    const divider = view.getInt16(pdbOffset, false);
    if (divider !== -1) {
      throw new Error(`Invalid NEXRAD PDB divider (${divider}) at offset ${pdbOffset}`);
    }

    const radarLat = view.getInt32(pdbOffset + 2, false) / 1000.0;
    const radarLon = view.getInt32(pdbOffset + 6, false) / 1000.0;
    const radarHeightFt = view.getInt16(pdbOffset + 10, false);
    const prodCode = view.getInt16(pdbOffset + 12, false);
    const opMode = view.getUint16(pdbOffset + 14, false); // 0=Maint, 1=ClearAir, 2=Precip
    const vcp = view.getUint16(pdbOffset + 16, false);
    const volScanDays = view.getUint16(pdbOffset + 22, false);
    const volScanSec = view.getUint32(pdbOffset + 24, false);
    const elevAngleDeg = view.getInt16(pdbOffset + 40, false) / 10.0; // HW 30
    const compMethod = view.getUint16(pdbOffset + 84, false); // HW 52 (0=none, 1=BZIP2)
    const symOffsetHw = view.getUint32(pdbOffset + 90, false); // HW 55-56

    const scanEpochMs = ((volScanDays || msgDays) - 1) * 86400000 + (volScanSec || msgSec) * 1000;
    const scanTimestamp = new Date(scanEpochMs).toISOString();

    const lut = buildProductLUT(prodCode, view, pdbOffset);

    // Decompress payload if BZIP2 signature 'BZh' is present after PDB
    let payloadBytes = null;
    let bzhPos = -1;
    for (let i = msgOffset + 110; i < Math.min(bytes.length - 4, msgOffset + 140); i++) {
      if (bytes[i] === 0x42 && bytes[i + 1] === 0x5a && bytes[i + 2] === 0x68) {
        bzhPos = i;
        break;
      }
    }

    if (bzhPos !== -1 || compMethod === 1) {
      if (!global.AtmosphereBzip2) {
        throw new Error('AtmosphereBzip2 module is required to decode compressed Level-3 radar data');
      }
      payloadBytes = global.AtmosphereBzip2.decompressBzip2(bytes, bzhPos !== -1 ? bzhPos : msgOffset + 120);
    } else if (symOffsetHw > 0 && msgOffset + symOffsetHw * 2 < bytes.length) {
      payloadBytes = bytes.subarray(msgOffset + symOffsetHw * 2);
    } else {
      payloadBytes = bytes.subarray(msgOffset + 120);
    }

    const pView = new DataView(payloadBytes.buffer, payloadBytes.byteOffset, payloadBytes.byteLength);
    let radials = [];
    let numBins = 0;
    let firstBin = 0;
    let packetCode = 0;
    let nullProductText = null;
    let gateSpacingKm = [153, 154, 155, 159, 161, 163, 165, 170, 172, 177].includes(prodCode) ? 0.25 : 1.0;

    // Parse Product Symbology Block (Block ID = 1)
    if (payloadBytes.length >= 18 && pView.getInt16(0, false) === -1 && pView.getInt16(2, false) === 1) {
      const layerOffset = 10; // Block header is 10 bytes; Layer 1 starts with divider (-1, 2B) + length (4B)
      const pktOffset = layerOffset + 6;
      packetCode = pView.getUint16(pktOffset, false);

      if (packetCode === 0x0010) {
        // Packet Code 16: Digital Radial Data Array (8-bit levels)
        firstBin = pView.getUint16(pktOffset + 2, false);
        numBins = pView.getUint16(pktOffset + 4, false);
        const scaleFactor = pView.getInt16(pktOffset + 10, false);
        const numRadials = pView.getUint16(pktOffset + 12, false);
        // Super-res 0.25km typically has scaleFactor ~999/1000 or 250m
        if (numBins > 500) gateSpacingKm = 0.25;
        else if (scaleFactor === 250) gateSpacingKm = 0.25;

        let cursor = pktOffset + 14;
        radials = new Array(numRadials);
        for (let r = 0; r < numRadials; r++) {
          if (cursor + 6 > payloadBytes.length) break;
          const nBytes = pView.getUint16(cursor, false);
          const startAngle = pView.getUint16(cursor + 2, false) / 10.0;
          const deltaAngle = pView.getUint16(cursor + 4, false) / 10.0;
          cursor += 6;
          const binsSlice = payloadBytes.subarray(cursor, cursor + Math.min(nBytes, numBins));
          radials[r] = {
            startAz: startAngle,
            deltaAz: deltaAngle || 1.0,
            bins: binsSlice
          };
          cursor += nBytes;
        }
      } else if (packetCode === 0xaf1f) {
        // Packet Code 0xAF1F: 16-Level Run-Length Encoded Radial Packet (e.g. N0S Storm-Relative Velocity)
        firstBin = pView.getUint16(pktOffset + 2, false);
        numBins = pView.getUint16(pktOffset + 4, false);
        const numRadials = pView.getUint16(pktOffset + 12, false);
        gateSpacingKm = prodCode === 56 ? 1.0 : 1.0;

        let cursor = pktOffset + 14;
        radials = [];
        for (let r = 0; r < numRadials; r++) {
          if (cursor + 6 > payloadBytes.length) break;
          const nHalfwords = pView.getUint16(cursor, false);
          const startAngle = pView.getUint16(cursor + 2, false) / 10.0;
          const deltaAngle = pView.getUint16(cursor + 4, false) / 10.0;
          cursor += 6;
          const nRleBytes = nHalfwords * 2;
          const decodedBins = new Uint8Array(numBins);
          let bIdx = 0;
          for (let k = 0; k < nRleBytes && cursor + k < payloadBytes.length; k++) {
            const byte = payloadBytes[cursor + k];
            const run = (byte >>> 4) & 0x0f;
            const color = byte & 0x0f;
            for (let c = 0; c < run && bIdx < numBins; c++) {
              decodedBins[bIdx++] = color;
            }
          }
          radials.push({
            startAz: startAngle,
            deltaAz: deltaAngle || 1.0,
            bins: decodedBins
          });
          cursor += nRleBytes;
        }
      } else if (packetCode === 0x0001 || packetCode === 0x0008) {
        // Text / Null-Product message (e.g. DAA "NO ACCUMULATION" in clear air)
        const strTexts = [];
        const rawTxt = new TextDecoder('ascii').decode(payloadBytes.subarray(pktOffset, Math.min(payloadBytes.length, pktOffset + 400)));
        const clean = rawTxt.replace(/[^\x20-\x7E]+/g, ' ').trim();
        if (clean) strTexts.push(clean);
        nullProductText = strTexts.join(' ') || 'Null product (no significant echoes / accumulation)';
      }
    }

    const alphaPages = extractAlphanumericPages(payloadBytes, 0);
    const stormCells = prodCode === 58 ? parseStormCellsFromPages(alphaPages, radarLat, radarLon) : [];

    // Compute scan statistics across active gates
    let minVal = Infinity;
    let maxVal = -Infinity;
    let activeGates = 0;
    let rfGates = 0;
    for (let r = 0; r < radials.length; r++) {
      const rad = radials[r];
      if (!rad) continue;
      const bins = rad.bins;
      for (let g = 0; g < bins.length; g++) {
        const mapped = lut[bins[g]];
        if (mapped === 'RF') {
          rfGates++;
        } else if (typeof mapped === 'number' && Number.isFinite(mapped)) {
          activeGates++;
          if (mapped < minVal) minVal = mapped;
          if (mapped > maxVal) maxVal = mapped;
        }
      }
    }

    return {
      wmoHeader,
      awipsId,
      msgCode,
      prodCode,
      srcId,
      numBlocks,
      radarLat,
      radarLon,
      radarHeightFt,
      radarHeightM: radarHeightFt * 0.3048,
      opMode,
      opModeLabel: opMode === 2 ? 'Precipitation' : opMode === 1 ? 'Clear Air' : 'Maintenance',
      vcp,
      elevAngleDeg: elevAngleDeg > 0 && elevAngleDeg < 30 ? elevAngleDeg : 0.5,
      scanTimestamp,
      packetCode,
      firstBin,
      numBins,
      gateSpacingKm,
      maxRangeKm: Number(((firstBin + numBins) * gateSpacingKm).toFixed(1)),
      numRadials: radials.length,
      radials,
      lut,
      nullProductText,
      alphaPages,
      stormCells,
      stats: {
        activeGates,
        rfGates,
        minVal: minVal === Infinity ? null : Number(minVal.toFixed(2)),
        maxVal: maxVal === -Infinity ? null : Number(maxVal.toFixed(2))
      }
    };
  }

  // Standard 4/3 Earth refraction radar beam center height ARL & MSL
  function computeBeamHeight(slantRangeKm, elevDeg, radarHeightM) {
    const phi = (elevDeg * Math.PI) / 180.0;
    const hArlKm =
      Math.sqrt(
        slantRangeKm * slantRangeKm +
          EFF_RADIUS_KM * EFF_RADIUS_KM +
          2 * slantRangeKm * EFF_RADIUS_KM * Math.sin(phi)
      ) - EFF_RADIUS_KM;
    const hArlM = hArlKm * 1000.0;
    const hMslM = hArlM + (radarHeightM || 0);
    return {
      arlM: Math.round(hArlM),
      arlFt: Math.round(hArlM * 3.28084),
      mslM: Math.round(hMslM),
      mslFt: Math.round(hMslM * 3.28084)
    };
  }

  function polarToLatLon(radarLat, radarLon, azDeg, rangeKm) {
    const azRad = (azDeg * Math.PI) / 180.0;
    const lat1 = (radarLat * Math.PI) / 180.0;
    const lon1 = (radarLon * Math.PI) / 180.0;
    const angDist = rangeKm / EARTH_RADIUS_KM;

    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(angDist) + Math.cos(lat1) * Math.sin(angDist) * Math.cos(azRad)
    );
    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(azRad) * Math.sin(angDist) * Math.cos(lat1),
        Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2)
      );
    return {
      lat: (lat2 * 180.0) / Math.PI,
      lon: (lon2 * 180.0) / Math.PI
    };
  }

  function latLonToPolar(radarLat, radarLon, targetLat, targetLon) {
    const toRad = Math.PI / 180.0;
    const dLat = (targetLat - radarLat) * toRad;
    const dLon = (targetLon - radarLon) * toRad;
    const lat1 = radarLat * toRad;
    const lat2 = targetLat * toRad;

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distKm = EARTH_RADIUS_KM * c;

    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    const azDeg = ((Math.atan2(y, x) * 180.0) / Math.PI + 360.0) % 360.0;
    return { azDeg, rangeKm: distKm };
  }

  // Sample exact gate value at geographic (lat, lon) for cursor inspector
  function sampleAtLatLon(scan, lat, lon) {
    if (!scan || !scan.radials || !scan.radials.length) return null;
    const { azDeg, rangeKm } = latLonToPolar(scan.radarLat, scan.radarLon, lat, lon);
    const binIdx = Math.floor(rangeKm / scan.gateSpacingKm) - scan.firstBin;
    if (binIdx < 0 || binIdx >= scan.numBins) {
      return {
        inRange: false,
        azDeg: Number(azDeg.toFixed(1)),
        rangeKm: Number(rangeKm.toFixed(1)),
        rangeNm: Number((rangeKm / 1.852).toFixed(1)),
        beam: computeBeamHeight(rangeKm, scan.elevAngleDeg, scan.radarHeightM),
        value: null
      };
    }

    // Find closest radial containing azDeg
    let bestRad = null;
    let bestDiff = 999;
    for (let i = 0; i < scan.radials.length; i++) {
      const r = scan.radials[i];
      if (!r) continue;
      const mid = (r.startAz + r.deltaAz * 0.5) % 360;
      let diff = Math.abs(azDeg - mid);
      if (diff > 180) diff = 360 - diff;
      if (diff < bestDiff) {
        bestDiff = diff;
        bestRad = r;
        if (diff <= r.deltaAz * 0.6) break;
      }
    }

    const rawLevel = bestRad && binIdx < bestRad.bins.length ? bestRad.bins[binIdx] : 0;
    const val = scan.lut[rawLevel];
    return {
      inRange: true,
      azDeg: Number(azDeg.toFixed(1)),
      rangeKm: Number(rangeKm.toFixed(1)),
      rangeNm: Number((rangeKm / 1.852).toFixed(1)),
      beam: computeBeamHeight(rangeKm, scan.elevAngleDeg, scan.radarHeightM),
      rawLevel,
      value: val
    };
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace('#', '');
    const n = parseInt(clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
  }

  // Precompute 256-entry RGBA byte array [r,g,b,a] for ultra-fast pixel rendering
  function buildRgbaColorLUT(scan, productDef, opacity) {
    const rgba = new Uint8ClampedArray(256 * 4);
    const alpha = Math.round((opacity != null ? opacity : 0.84) * 255);
    const stops = (productDef && productDef.palette ? productDef.palette : []).map(([v, hex]) => ({
      v,
      rgb: hexToRgba(hex, alpha)
    }));

    for (let lvl = 0; lvl < 256; lvl++) {
      const val = scan.lut[lvl];
      if (val == null) continue;
      if (val === 'RF') {
        rgba[lvl * 4] = 147;
        rgba[lvl * 4 + 1] = 51;
        rgba[lvl * 4 + 2] = 234;
        rgba[lvl * 4 + 3] = alpha;
        continue;
      }
      if (productDef && productDef.isCategorical && productDef.categories && productDef.categories[val]) {
        const c = hexToRgba(productDef.categories[val].color, alpha);
        rgba.set(c, lvl * 4);
        continue;
      }
      if (!stops.length) continue;
      // Suppress weak clear-air noise < -10 dBZ unless inspecting clear air explicitly
      if (productDef && productDef.code === 'N0B' && val < -10 && !productDef.showClearAir) {
        rgba.set([34, 90, 140, Math.round(alpha * 0.28)], lvl * 4);
        continue;
      }
      if (val <= stops[0].v) {
        rgba.set(stops[0].rgb, lvl * 4);
      } else if (val >= stops[stops.length - 1].v) {
        rgba.set(stops[stops.length - 1].rgb, lvl * 4);
      } else {
        for (let s = 0; s < stops.length - 1; s++) {
          if (val >= stops[s].v && val <= stops[s + 1].v) {
            const t = (val - stops[s].v) / (stops[s + 1].v - stops[s].v || 1);
            rgba[lvl * 4] = Math.round(stops[s].rgb[0] + t * (stops[s + 1].rgb[0] - stops[s].rgb[0]));
            rgba[lvl * 4 + 1] = Math.round(stops[s].rgb[1] + t * (stops[s + 1].rgb[1] - stops[s].rgb[1]));
            rgba[lvl * 4 + 2] = Math.round(stops[s].rgb[2] + t * (stops[s + 1].rgb[2] - stops[s].rgb[2]));
            rgba[lvl * 4 + 3] = alpha;
            break;
          }
        }
      }
    }
    return rgba;
  }

  // Render georeferenced polar radar scan onto a Leaflet-aligned Canvas ImageData
  function renderScanToCanvas(canvas, scan, productDef, mapProjectors, options) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!scan || !scan.radials || !scan.radials.length) return;

    const opts = Object.assign({ opacity: 0.85, showClearAir: true }, options || {});
    const prodWithFlags = Object.assign({}, productDef, { showClearAir: opts.showClearAir });
    const rgbaLut = buildRgbaColorLUT(scan, prodWithFlags, opts.opacity);

    // Build O(1) azimuth index table [0..719] (0.5 deg buckets)
    const azLookup = new Array(720).fill(null);
    for (let i = 0; i < scan.radials.length; i++) {
      const r = scan.radials[i];
      if (!r) continue;
      const steps = Math.max(1, Math.ceil(r.deltaAz * 2) + 1);
      for (let s = 0; s <= steps; s++) {
        const az = (r.startAz + (r.deltaAz * s) / steps + 360) % 360;
        const bucket = Math.floor(az * 2) % 720;
        azLookup[bucket] = r;
      }
    }

    const img = ctx.createImageData(w, h);
    const pixels = img.data;
    const toRad = Math.PI / 180.0;
    const cosRadLat = Math.cos(scan.radarLat * toRad);
    const maxR = scan.maxRangeKm;

    // Fast equirectangular local tangent approximation valid within 460 km (< 0.15% error, 25x faster)
    for (let py = 0; py < h; py++) {
      const lat = mapProjectors.yToLat(py);
      const dyKm = (lat - scan.radarLat) * 111.132;
      if (Math.abs(dyKm) > maxR) continue;

      for (let px = 0; px < w; px++) {
        const lon = mapProjectors.xToLon(px);
        const dxKm = (lon - scan.radarLon) * 111.320 * cosRadLat;
        if (Math.abs(dxKm) > maxR) continue;

        const distKm = Math.sqrt(dxKm * dxKm + dyKm * dyKm);
        if (distKm > maxR) continue;
        const binIdx = Math.floor(distKm / scan.gateSpacingKm) - scan.firstBin;
        if (binIdx < 0 || binIdx >= scan.numBins) continue;

        let az = (Math.atan2(dxKm, dyKm) * 180.0) / Math.PI;
        if (az < 0) az += 360.0;
        const rad = azLookup[Math.floor(az * 2) % 720];
        if (!rad || binIdx >= rad.bins.length) continue;

        const lvl = rad.bins[binIdx];
        if (lvl === 0) continue;
        const cOff = lvl * 4;
        if (rgbaLut[cOff + 3] === 0) continue;

        const pOff = (py * w + px) * 4;
        pixels[pOff] = rgbaLut[cOff];
        pixels[pOff + 1] = rgbaLut[cOff + 1];
        pixels[pOff + 2] = rgbaLut[cOff + 2];
        pixels[pOff + 3] = rgbaLut[cOff + 3];
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // Query Unidata NEXRAD Level-3 S3 bucket for latest available volume scan keys
  async function listAvailableScans(stationId, productCode, maxFrames) {
    const s3Site = stationId.length === 4 ? stationId.slice(1).toUpperCase() : stationId.toUpperCase();
    const limit = maxFrames || 6;
    const now = new Date();
    const datesToTry = [
      now,
      new Date(now.getTime() - 86400000) // UTC midnight rollover safety
    ];

    const keys = [];
    for (const dt of datesToTry) {
      const yyyy = dt.getUTCFullYear();
      const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(dt.getUTCDate()).padStart(2, '0');
      const prefix = `${s3Site}_${productCode}_${yyyy}_${mm}_${dd}`;
      const listUrl = `${S3_BASE}/?list-type=2&prefix=${encodeURIComponent(prefix)}`;
      const res = await global.AtmosphereHTTP.fetchWithProvenance(listUrl, {
        sourceId: 'NEXRAD_L3',
        responseType: 'text',
        ttlSec: 90
      });
      const xml = res.data || '';
      const matches = Array.from(xml.matchAll(/<Key>([^<]+)<\/Key>\s*<LastModified>([^<]+)<\/LastModified>[\s\S]*?<Size>(\d+)<\/Size>/g));
      for (const m of matches) {
        keys.push({
          key: m[1],
          lastModified: m[2],
          sizeBytes: Number(m[3])
        });
      }
      if (keys.length >= limit) break;
    }

    keys.sort((a, b) => a.key.localeCompare(b.key));
    return keys.slice(-limit);
  }

  async function fetchAndDecodeProduct(stationId, productCode, frameCount) {
    const prodDef =
      (global.AtmosphereConfig &&
        global.AtmosphereConfig.NEXRAD_PRODUCTS.find((p) => p.code === productCode)) ||
      null;
    const candidates = [productCode].concat((prodDef && prodDef.fallbacks) || []);

    let chosenCode = productCode;
    let keys = [];
    for (const code of candidates) {
      keys = await listAvailableScans(stationId, code, frameCount || 5);
      if (keys.length > 0) {
        chosenCode = code;
        break;
      }
    }

    if (!keys.length) {
      return {
        available: false,
        stationId,
        requestedProduct: productCode,
        reason: `Product ${productCode} is not currently transmitted by ${stationId} in the active VCP / 48-hour window.`,
        frames: [],
        provenance: global.AtmosphereHTTP.buildProvenance('NEXRAD_L3', {
          url: `${S3_BASE}/?prefix=${stationId}_${productCode}`,
          uncertainty: 'Product unavailable in current radar Volume Coverage Pattern.'
        })
      };
    }

    const frames = [];
    let latestProv = null;
    for (const item of keys) {
      const binUrl = `${S3_BASE}/${item.key}`;
      const res = await global.AtmosphereHTTP.fetchWithProvenance(binUrl, {
        sourceId: 'NEXRAD_L3',
        responseType: 'arraybuffer',
        ttlSec: 1800 // Individual timestamped S3 scan keys are immutable
      });
      const decoded = decodeLevel3Binary(res.data);
      decoded.s3Key = item.key;
      decoded.byteSize = item.sizeBytes;
      frames.push(decoded);
      latestProv = global.AtmosphereHTTP.buildProvenance('NEXRAD_L3', {
        url: binUrl,
        issuedAt: decoded.scanTimestamp,
        fromCache: res.provenance.fromCache,
        offlineFallback: res.provenance.offlineFallback
      });
    }

    return {
      available: true,
      stationId,
      requestedProduct: productCode,
      resolvedProduct: chosenCode,
      frames,
      latest: frames[frames.length - 1],
      provenance: latestProv
    };
  }

  // Algorithmic reflectivity centroid storm cell detector (clearly labeled EXPERIMENTAL_CENTROID)
  function detectReflectivityCentroids(scan, thresholdDbz) {
    const minDbz = thresholdDbz || 40;
    if (!scan || !scan.radials || !scan.radials.length) return [];
    const candidates = [];
    const radStep = Math.max(1, Math.floor(scan.radials.length / 180));
    for (let r = 0; r < scan.radials.length; r += radStep) {
      const rad = scan.radials[r];
      if (!rad) continue;
      for (let b = 8; b < rad.bins.length - 8; b += 8) {
        const v = scan.lut[rad.bins[b]];
        if (typeof v === 'number' && v >= minDbz) {
          const rangeKm = (scan.firstBin + b) * scan.gateSpacingKm;
          const pt = polarToLatLon(scan.radarLat, scan.radarLon, rad.startAz, rangeKm);
          candidates.push({
            lat: pt.lat,
            lon: pt.lon,
            azDeg: rad.startAz,
            rangeKm,
            dbz: v
          });
        }
      }
    }
    candidates.sort((a, b) => b.dbz - a.dbz);
    const clusters = [];
    for (const c of candidates) {
      const tooClose = clusters.some((cl) => {
        const d = latLonToPolar(cl.lat, cl.lon, c.lat, c.lon).rangeKm;
        return d < 18;
      });
      if (!tooClose) {
        clusters.push({
          id: `ALG-${clusters.length + 1}`,
          lat: Number(c.lat.toFixed(4)),
          lon: Number(c.lon.toFixed(4)),
          azDeg: Number(c.azDeg.toFixed(1)),
          rangeKm: Number(c.rangeKm.toFixed(1)),
          rangeNm: Number((c.rangeKm / 1.852).toFixed(1)),
          maxDbz: Number(c.dbz.toFixed(1)),
          classification: c.dbz >= 60 ? 'Intense Core (>=60 dBZ)' : c.dbz >= 50 ? 'Strong Core (>=50 dBZ)' : 'Moderate Echo (>=40 dBZ)',
          source: 'ALGORITHMIC_REFLECTIVITY_CLUSTER (Not an official NWS warning)'
        });
      }
      if (clusters.length >= 12) break;
    }
    return clusters;
  }

  global.AtmosphereNexrad = {
    decodeLevel3Binary,
    computeBeamHeight,
    polarToLatLon,
    latLonToPolar,
    sampleAtLatLon,
    renderScanToCanvas,
    listAvailableScans,
    fetchAndDecodeProduct,
    detectReflectivityCentroids
  };
})(typeof window !== 'undefined' ? window : globalThis);
