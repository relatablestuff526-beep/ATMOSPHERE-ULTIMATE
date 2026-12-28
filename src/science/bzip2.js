/* ============================================================================
 * ATMOSPHERE ULTIMATE — Pure-JS BZIP2 ('BZh') Stream Decompressor
 * Used to decode compressed NOAA WSR-88D NEXRAD Level-3 Symbology Blocks
 * ============================================================================ */

(function (global) {
  'use strict';

  class BitReader {
    constructor(bytes, offset) {
      this.bytes = bytes;
      this.pos = offset || 0;
      this.bitBuf = 0;
      this.bitLive = 0;
    }

    readBits(n) {
      while (this.bitLive < n) {
        if (this.pos >= this.bytes.length) {
          throw new Error('Unexpected EOF in BZIP2 bitstream');
        }
        this.bitBuf = ((this.bitBuf << 8) | this.bytes[this.pos++]) >>> 0;
        this.bitLive += 8;
      }
      const shift = this.bitLive - n;
      const val = (this.bitBuf >>> shift) & ((1 << n) - 1);
      this.bitLive = shift;
      this.bitBuf &= shift === 0 ? 0 : (1 << shift) - 1;
      return val >>> 0;
    }

    readBit() {
      if (this.bitLive === 0) {
        if (this.pos >= this.bytes.length) {
          throw new Error('Unexpected EOF in BZIP2 bitstream');
        }
        this.bitBuf = this.bytes[this.pos++];
        this.bitLive = 8;
      }
      this.bitLive--;
      return (this.bitBuf >>> this.bitLive) & 1;
    }

    readHex48() {
      const hi = this.readBits(24);
      const lo = this.readBits(24);
      return hi.toString(16).padStart(6, '0') + lo.toString(16).padStart(6, '0');
    }
  }

  function buildHuffmanTables(len, alphaSize) {
    let minLen = 32;
    let maxLen = 0;
    for (let i = 0; i < alphaSize; i++) {
      if (len[i] > maxLen) maxLen = len[i];
      if (len[i] < minLen) minLen = len[i];
    }
    const limit = new Int32Array(25);
    const base = new Int32Array(25);
    const perm = new Int32Array(alphaSize);

    let pp = 0;
    for (let l = minLen; l <= maxLen; l++) {
      for (let i = 0; i < alphaSize; i++) {
        if (len[i] === l) perm[pp++] = i;
      }
    }
    for (let i = 0; i < alphaSize; i++) {
      base[len[i] + 1]++;
    }
    for (let i = 1; i < 25; i++) {
      base[i] += base[i - 1];
    }
    let vec = 0;
    for (let i = minLen; i <= maxLen; i++) {
      vec += base[i + 1] - base[i];
      limit[i] = vec - 1;
      vec <<= 1;
    }
    for (let i = minLen + 1; i <= maxLen; i++) {
      base[i] = ((limit[i - 1] + 1) << 1) - base[i];
    }
    return { minLen, maxLen, limit, base, perm };
  }

  function decompressBzip2(inputBytes, startOffset) {
    const bytes = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
    const off = startOffset || 0;
    if (
      bytes[off] !== 0x42 || // 'B'
      bytes[off + 1] !== 0x5a || // 'Z'
      bytes[off + 2] !== 0x68 || // 'h'
      bytes[off + 3] < 0x31 ||
      bytes[off + 3] > 0x39
    ) {
      throw new Error('Invalid BZIP2 header magic');
    }

    const level = bytes[off + 3] - 0x30;
    const maxBlockSize = level * 100000;
    const br = new BitReader(bytes, off + 4);
    const outputChunks = [];
    let totalOut = 0;

    while (true) {
      const magic = br.readHex48();
      if (magic === '177245385090') {
        // End-of-stream magic (sqrt(pi))
        br.readBits(16);
        br.readBits(16); // combined stream CRC
        break;
      }
      if (magic !== '314159265359') {
        throw new Error(`Corrupt BZIP2 block header magic: 0x${magic}`);
      }

      // Block CRC (32 bits), randomized flag (1 bit), BWT primary pointer (24 bits)
      br.readBits(16);
      br.readBits(16);
      const blockRandomised = br.readBit();
      if (blockRandomised !== 0) {
        throw new Error('Legacy randomized BZIP2 blocks are unsupported');
      }
      const origPtr = br.readBits(24);

      // Symbol mapping table
      const inUse16 = br.readBits(16);
      const seqToUnseq = new Uint8Array(256);
      let nInUse = 0;
      for (let i = 0; i < 16; i++) {
        if ((inUse16 & (1 << (15 - i))) !== 0) {
          const groupBits = br.readBits(16);
          for (let j = 0; j < 16; j++) {
            if ((groupBits & (1 << (15 - j))) !== 0) {
              seqToUnseq[nInUse++] = i * 16 + j;
            }
          }
        }
      }
      if (nInUse === 0) throw new Error('Empty BZIP2 symbol map');
      const alphaSize = nInUse + 2;
      const eobSym = nInUse + 1;

      const nGroups = br.readBits(3);
      const nSelectors = br.readBits(15);
      if (nGroups < 2 || nGroups > 6) throw new Error('Invalid BZIP2 Huffman group count');

      const selectorMtf = new Uint8Array(nSelectors);
      for (let i = 0; i < nSelectors; i++) {
        let j = 0;
        while (br.readBit() === 1) j++;
        selectorMtf[i] = j;
      }

      const pos = new Uint8Array(nGroups);
      for (let v = 0; v < nGroups; v++) pos[v] = v;
      const selector = new Uint8Array(nSelectors);
      for (let i = 0; i < nSelectors; i++) {
        const v = selectorMtf[i];
        const tmp = pos[v];
        for (let k = v; k > 0; k--) pos[k] = pos[k - 1];
        pos[0] = tmp;
        selector[i] = tmp;
      }

      // Read Huffman code lengths for each group
      const tables = new Array(nGroups);
      for (let t = 0; t < nGroups; t++) {
        const len = new Uint8Array(alphaSize);
        let curr = br.readBits(5);
        for (let i = 0; i < alphaSize; i++) {
          while (br.readBit() === 1) {
            curr += br.readBit() === 0 ? 1 : -1;
          }
          len[i] = curr;
        }
        tables[t] = buildHuffmanTables(len, alphaSize);
      }

      // MTF state & BWT buffer
      const mtf = new Uint8Array(256);
      for (let i = 0; i < nInUse; i++) mtf[i] = i;
      const unzftab = new Int32Array(256);
      let ll8 = new Uint8Array(maxBlockSize + 64);
      let nblock = 0;

      let groupNo = -1;
      let groupPos = 0;
      let curTable = null;

      const nextSym = () => {
        if (groupPos === 0) {
          groupNo++;
          if (groupNo >= nSelectors) throw new Error('BZIP2 selector overflow');
          groupPos = 50;
          curTable = tables[selector[groupNo]];
        }
        groupPos--;
        let zn = curTable.minLen;
        let zvec = br.readBits(zn);
        while (zvec > curTable.limit[zn]) {
          zn++;
          zvec = (zvec << 1) | br.readBit();
        }
        return curTable.perm[zvec - curTable.base[zn]];
      };

      let nextVal = nextSym();
      while (nextVal !== eobSym) {
        if (nextVal === 0 || nextVal === 1) {
          // RUNA / RUNB bijective base-2 zero-run RLE
          let es = -1;
          let N = 1;
          do {
            if (nextVal === 0) es += N;
            else if (nextVal === 1) es += 2 * N;
            N *= 2;
            nextVal = nextSym();
          } while (nextVal === 0 || nextVal === 1);
          es++;
          const uc = seqToUnseq[mtf[0]];
          unzftab[uc] += es;
          if (nblock + es > ll8.length) {
            const grown = new Uint8Array(Math.max(ll8.length * 2, nblock + es + 1024));
            grown.set(ll8);
            ll8 = grown;
          }
          ll8.fill(uc, nblock, nblock + es);
          nblock += es;
        } else {
          const nn = nextVal - 1;
          const ppSym = mtf[nn];
          for (let k = nn; k > 0; k--) mtf[k] = mtf[k - 1];
          mtf[0] = ppSym;
          const uc = seqToUnseq[ppSym];
          unzftab[uc]++;
          if (nblock >= ll8.length) {
            const grown = new Uint8Array(ll8.length * 2);
            grown.set(ll8);
            ll8 = grown;
          }
          ll8[nblock++] = uc;
          nextVal = nextSym();
        }
      }

      if (origPtr < 0 || origPtr >= nblock) {
        throw new Error(`Invalid BZIP2 BWT primary pointer ${origPtr} (nblock=${nblock})`);
      }

      // Inverse Burrows-Wheeler Transform
      const cftab = new Int32Array(257);
      for (let i = 1; i <= 256; i++) cftab[i] = cftab[i - 1] + unzftab[i - 1];
      const tt = new Uint32Array(nblock);
      for (let i = 0; i < nblock; i++) {
        const uc = ll8[i];
        tt[cftab[uc]] = (i << 8) | uc;
        cftab[uc]++;
      }

      // Decode initial RLE1 stream
      let tPos = origPtr;
      const blockOut = [];
      let prevByte = -1;
      let runCount = 0;
      let i = 0;
      while (i < nblock) {
        const entry = tt[tPos];
        const ch = entry & 0xff;
        tPos = entry >>> 8;
        i++;

        if (runCount === 4) {
          for (let r = 0; r < ch; r++) blockOut.push(prevByte);
          runCount = 0;
          prevByte = -1;
        } else {
          blockOut.push(ch);
          if (ch === prevByte) {
            runCount++;
          } else {
            prevByte = ch;
            runCount = 1;
          }
        }
      }

      const chunk = Uint8Array.from(blockOut);
      outputChunks.push(chunk);
      totalOut += chunk.length;
    }

    const finalOut = new Uint8Array(totalOut);
    let cursor = 0;
    for (const c of outputChunks) {
      finalOut.set(c, cursor);
      cursor += c.length;
    }
    return finalOut;
  }

  global.AtmosphereBzip2 = {
    decompressBzip2
  };
})(typeof window !== 'undefined' ? window : globalThis);
