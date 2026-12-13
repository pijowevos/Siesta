(function (global) {
  'use strict';

  function isSQLite(buffer) {
    if (!buffer || buffer.byteLength < 100) return false;
    var view = new Uint8Array(buffer, 0, 16);
    var magic = 'SQLite format 3';
    for (var i = 0; i < magic.length; i++) {
      if (view[i] !== magic.charCodeAt(i)) return false;
    }
    return true;
  }

  function u16(bytes, off) {
    return (bytes[off] << 8) | bytes[off + 1];
  }

  function u32(bytes, off) {
    return ((bytes[off] << 24) >>> 0) + (bytes[off + 1] << 16) + (bytes[off + 2] << 8) + bytes[off + 3];
  }

  function i32(bytes, off) {
    return (bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3];
  }

  function readVarint(bytes, pos) {
    var val = 0;
    for (var i = 0; i < 8; i++) {
      var b = bytes[pos + i];
      val = val * 128 + (b & 0x7f);
      if ((b & 0x80) === 0) {
        return { value: val, next: pos + i + 1 };
      }
    }
    var b9 = bytes[pos + 8];
    val = val * 256 + b9;
    return { value: val, next: pos + 9 };
  }

  function decodeString(slice, textEncoding) {
    var enc = textEncoding === 2 ? 'utf-16le' : (textEncoding === 3 ? 'utf-16be' : 'utf-8');
    try {
      return new TextDecoder(enc).decode(slice);
    } catch (e) {
      var out = '';
      for (var i = 0; i < slice.length; i++) out += String.fromCharCode(slice[i]);
      return out;
    }
  }

  function readSignedInt(bytes, off, len) {
    if (len === 1) {
      var v1 = bytes[off];
      return v1 > 127 ? v1 - 256 : v1;
    }
    if (len === 2) {
      var v2 = u16(bytes, off);
      return v2 > 32767 ? v2 - 65536 : v2;
    }
    if (len === 3) {
      var v3 = (bytes[off] << 16) | (bytes[off + 1] << 8) | bytes[off + 2];
      return v3 > 8388607 ? v3 - 16777216 : v3;
    }
    if (len === 4) {
      return i32(bytes, off);
    }
    if (len === 6) {
      var hi2 = u16(bytes, off);
      if (hi2 > 32767) hi2 -= 65536;
      var lo4 = u32(bytes, off + 2);
      return hi2 * 4294967296 + lo4;
    }
    if (len === 8) {
      var hi4 = i32(bytes, off);
      var lo4b = u32(bytes, off + 4);
      return hi4 * 4294967296 + lo4b;
    }
    return 0;
  }

  function decodeRecord(payload, textEncoding) {
    if (!payload || payload.length === 0) return [];
    var hdrSizeInfo = readVarint(payload, 0);
    var hdrEnd = hdrSizeInfo.value;
    var pos = hdrSizeInfo.next;
    var serialTypes = [];

    while (pos < hdrEnd && pos < payload.length) {
      var st = readVarint(payload, pos);
      serialTypes.push(st.value);
      pos = st.next;
    }

    var dataPos = hdrEnd;
    var values = [];
    for (var i = 0; i < serialTypes.length; i++) {
      var t = serialTypes[i];
      if (t === 0) {
        values.push(null);
      } else if (t === 1) {
        values.push(readSignedInt(payload, dataPos, 1));
        dataPos += 1;
      } else if (t === 2) {
        values.push(readSignedInt(payload, dataPos, 2));
        dataPos += 2;
      } else if (t === 3) {
        values.push(readSignedInt(payload, dataPos, 3));
        dataPos += 3;
      } else if (t === 4) {
        values.push(readSignedInt(payload, dataPos, 4));
        dataPos += 4;
      } else if (t === 5) {
        values.push(readSignedInt(payload, dataPos, 6));
        dataPos += 6;
      } else if (t === 6) {
        values.push(readSignedInt(payload, dataPos, 8));
        dataPos += 8;
      } else if (t === 7) {
        var dv = new DataView(payload.buffer, payload.byteOffset + dataPos, 8);
        values.push(dv.getFloat64(0, false));
        dataPos += 8;
      } else if (t === 8) {
        values.push(0);
      } else if (t === 9) {
        values.push(1);
      } else if (t === 10 || t === 11) {
        values.push(null);
      } else if (t >= 12 && (t % 2 === 0)) {
        var blobLen = (t - 12) / 2;
        values.push(payload.subarray(dataPos, dataPos + blobLen));
        dataPos += blobLen;
      } else {
        var strLen = (t - 13) / 2;
        values.push(decodeString(payload.subarray(dataPos, dataPos + strLen), textEncoding));
        dataPos += strLen;
      }
    }
    return values;
  }

  function assemblePayload(bytes, cellPayloadStart, payloadSize, pageSize, usableSize) {
    var maxLocal = usableSize - 35;
    if (payloadSize <= maxLocal) {
      return bytes.subarray(cellPayloadStart, cellPayloadStart + payloadSize);
    }

    var minLocal = (((usableSize - 12) * 32) / 255 | 0) - 23;
    var k = minLocal + ((payloadSize - minLocal) % (usableSize - 4));
    var localSize = k <= maxLocal ? k : minLocal;

    var out = new Uint8Array(payloadSize);
    out.set(bytes.subarray(cellPayloadStart, cellPayloadStart + localSize), 0);
    var written = localSize;
    var ovPage = u32(bytes, cellPayloadStart + localSize);
    var guard = 0;

    while (ovPage > 0 && written < payloadSize && guard < 10000) {
      guard++;
      var ovBase = (ovPage - 1) * pageSize;
      if (ovBase + 4 > bytes.length) break;
      var nextOv = u32(bytes, ovBase);
      var chunkLen = Math.min(usableSize - 4, payloadSize - written);
      out.set(bytes.subarray(ovBase + 4, ovBase + 4 + chunkLen), written);
      written += chunkLen;
      ovPage = nextOv;
    }

    return out;
  }

  function traverseTableBTree(bytes, pageNo, pageSize, usableSize, textEncoding, visited, rows) {
    if (!pageNo || visited[pageNo]) return;
    visited[pageNo] = true;

    var pageBase = (pageNo - 1) * pageSize;
    if (pageBase < 0 || pageBase >= bytes.length) return;
    var hdr = pageNo === 1 ? pageBase + 100 : pageBase;
    if (hdr + 8 > bytes.length) return;

    var pageType = bytes[hdr];
    var cellCount = u16(bytes, hdr + 3);

    if (pageType === 0x05) {
      // Interior table B-Tree
      var ptrBaseInt = hdr + 12;
      for (var i = 0; i < cellCount; i++) {
        var cellOff = pageBase + u16(bytes, ptrBaseInt + i * 2);
        if (cellOff + 4 <= bytes.length) {
          var childPage = u32(bytes, cellOff);
          traverseTableBTree(bytes, childPage, pageSize, usableSize, textEncoding, visited, rows);
        }
      }
      var rightChild = u32(bytes, hdr + 8);
      traverseTableBTree(bytes, rightChild, pageSize, usableSize, textEncoding, visited, rows);
    } else if (pageType === 0x0d) {
      // Leaf table B-Tree
      var ptrBaseLeaf = hdr + 8;
      for (var j = 0; j < cellCount; j++) {
        var cOff = pageBase + u16(bytes, ptrBaseLeaf + j * 2);
        if (cOff >= bytes.length) continue;
        var pSizeInfo = readVarint(bytes, cOff);
        var rowidInfo = readVarint(bytes, pSizeInfo.next);
        var payload = assemblePayload(bytes, rowidInfo.next, pSizeInfo.value, pageSize, usableSize);
        var values = decodeRecord(payload, textEncoding);
        rows.push({ rowid: rowidInfo.value, values: values });
      }
    }
  }

  function stripSqlComments(sql) {
    return String(sql || '')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/--[^\r\n]*/g, ' ');
  }

  function parseCreateTableColumns(sql) {
    var clean = stripSqlComments(sql);
    var openIdx = clean.indexOf('(');
    var closeIdx = clean.lastIndexOf(')');
    if (openIdx === -1 || closeIdx <= openIdx) return { columns: [], rowidAliasIdx: -1 };

    var body = clean.slice(openIdx + 1, closeIdx);
    var defs = [];
    var cur = '';
    var depth = 0;
    var inSingle = false;
    var inDouble = false;

    for (var i = 0; i < body.length; i++) {
      var ch = body[i];
      if (ch === "'" && !inDouble) {
        inSingle = !inSingle;
        cur += ch;
      } else if (ch === '"' && !inSingle) {
        inDouble = !inDouble;
        cur += ch;
      } else if (!inSingle && !inDouble) {
        if (ch === '(') depth++;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        if (ch === ',' && depth === 0) {
          defs.push(cur.trim());
          cur = '';
          continue;
        }
        cur += ch;
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) defs.push(cur.trim());

    var columns = [];
    var rowidAliasIdx = -1;

    for (var d = 0; d < defs.length; d++) {
      var def = defs[d].trim();
      if (!def) continue;
      if (/^(primary\s+key|foreign\s+key|unique|check|constraint)\b/i.test(def)) continue;

      var colName = '';
      var mQuoted = def.match(/^["`\[]\s*([^"`\]]+)\s*["`\]]/);
      if (mQuoted) {
        colName = mQuoted[1].trim();
      } else {
        var mPlain = def.match(/^([A-Za-z_][A-Za-z0-9_$]*)/);
        if (mPlain) colName = mPlain[1];
      }
      if (!colName) continue;

      var idx = columns.length;
      columns.push(colName);
      if (/\binteger\s+primary\s+key\b/i.test(def)) {
        rowidAliasIdx = idx;
      }
    }

    return { columns: columns, rowidAliasIdx: rowidAliasIdx };
  }

  function readDatabase(arrayBuffer) {
    if (!isSQLite(arrayBuffer)) {
      throw new Error('El archivo no es una base de datos SQLite 3 válida.');
    }

    var bytes = new Uint8Array(arrayBuffer);
    var rawPageSize = u16(bytes, 16);
    var pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
    var reserved = bytes[20];
    var usableSize = pageSize - reserved;
    var textEncoding = u32(bytes, 56) || 1;

    var masterRows = [];
    traverseTableBTree(bytes, 1, pageSize, usableSize, textEncoding, {}, masterRows);

    var tableNames = [];
    var tables = {};

    for (var i = 0; i < masterRows.length; i++) {
      var vals = masterRows[i].values;
      // sqlite_master columns: [type, name, tbl_name, rootpage, sql]
      var objType = vals[0];
      var name = vals[1];
      var rootpage = Number(vals[3]);
      var ddl = vals[4];
      if (objType !== 'table' || !name || name.indexOf('sqlite_') === 0 || !rootpage || rootpage <= 0) {
        continue;
      }

      var schema = parseCreateTableColumns(ddl);
      var rawRows = [];
      traverseTableBTree(bytes, rootpage, pageSize, usableSize, textEncoding, {}, rawRows);

      var mappedRows = [];
      for (var r = 0; r < rawRows.length; r++) {
        var rr = rawRows[r];
        var obj = {};
        for (var c = 0; c < schema.columns.length; c++) {
          var col = schema.columns[c];
          var val = c < rr.values.length ? rr.values[c] : null;
          if (c === schema.rowidAliasIdx && (val === null || val === undefined)) {
            val = rr.rowid;
          }
          obj[col] = val;
        }
        mappedRows.push(obj);
      }

      tableNames.push(name);
      tables[name] = {
        columns: schema.columns,
        rows: mappedRows
      };
    }

    return {
      pageSize: pageSize,
      tableNames: tableNames,
      tables: tables
    };
  }

  global.SiestaSQLite = {
    isSQLite: isSQLite,
    readDatabase: readDatabase
  };
})(window);
