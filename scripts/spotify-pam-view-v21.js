/*
 * Spotify pam-view-service patch (v2.1) - hien nhan "Spotify Premium" mau xanh trong Ho so
 * Endpoints (Spotify 9.1.x):
 *   GET  /pam-view-service/v1/GetPremiumPlanRow                         -> PremiumPlanRow
 *   POST /pam-view-service/spotify.pam.v2.PamViewService/GetYourPremiumBadge -> YourPremiumBadge
 *   POST /pam-view-service/spotify.pam.v2.PamViewService/GetPlanOverview     -> SpotifyPlan
 * Sua truc tiep protobuf (khong can schema day du), giu nguyen cac field khac.
 * Ho tro ca Connect envelope (0x00 + 4 byte length) neu co.
 */
(function () {
  "use strict";
  var url = String(($request && $request.url) || "");
  if (!/\/pam-view-service\//i.test(url)) { $done({}); return; }

  var kind = /GetPremiumPlanRow/i.test(url) ? "row"
    : /GetYourPremiumBadge/i.test(url) ? "badge"
    : /GetPlanOverview/i.test(url) ? "overview"
    : null;
  if (!kind) { $done({}); return; }

  var PLAN_NAME = "Spotify Premium";
  var COLOR = "#1ED760";
  var IDENT = "premium";

  function toBytes(b) {
    if (!b) return new Uint8Array(0);
    if (b instanceof Uint8Array) return b;
    if (typeof ArrayBuffer !== "undefined" && b instanceof ArrayBuffer) return new Uint8Array(b);
    if (b.buffer instanceof ArrayBuffer) return new Uint8Array(b.buffer, b.byteOffset || 0, b.byteLength || b.length || 0);
    if (typeof b === "string") {
      var a = new Uint8Array(b.length);
      for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i) & 0xff;
      return a;
    }
    return null;
  }

  var raw = toBytes($response && $response.body);
  if (!raw) { $done({}); return; }

  // Connect / gRPC-Web envelope: flag(1) + length(4, big-endian) + message
  var envelope = false;
  var inner = raw;
  if (raw.length >= 5 && raw[0] === 0) {
    var envLen = ((raw[1] << 24) | (raw[2] << 16) | (raw[3] << 8) | raw[4]) >>> 0;
    if (envLen === raw.length - 5) {
      envelope = true;
      inner = raw.subarray(5);
    }
  }

  function readVarint(buf, pos) {
    var val = 0, mul = 1, b;
    for (;;) {
      if (pos >= buf.length) throw new Error("truncated varint");
      b = buf[pos++];
      val += (b & 0x7f) * mul;
      if ((b & 0x80) === 0) return { value: val, pos: pos };
      mul *= 128;
      if (mul > 9007199254740992) throw new Error("varint too long");
    }
  }

  function varintBytes(v) {
    var out = [];
    v = v >>> 0;
    while (v > 0x7f) { out.push((v & 0x7f) | 0x80); v >>>= 7; }
    out.push(v);
    return out;
  }

  function utf8Bytes(s) {
    var out = [], i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
      else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
    }
    return out;
  }

  function concat(chunks) {
    var len = 0, i, off = 0;
    for (i = 0; i < chunks.length; i++) len += chunks[i].length;
    var out = new Uint8Array(len);
    for (i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
    return out;
  }

  function slice(buf) { return buf.subarray ? buf.subarray(0) : new Uint8Array(buf); }

  function encString(no, str) {
    var b = utf8Bytes(str);
    return concat([new Uint8Array(varintBytes(((no << 3) | 2) >>> 0)), new Uint8Array(varintBytes(b.length)), new Uint8Array(b)]);
  }

  function encVarint(no, val) {
    return concat([new Uint8Array(varintBytes(((no << 3) | 0) >>> 0)), new Uint8Array(varintBytes(val))]);
  }

  function encBytes(no, bytes) {
    return concat([new Uint8Array(varintBytes(((no << 3) | 2) >>> 0)), new Uint8Array(varintBytes(bytes.length)), bytes]);
  }

  function parseFields(buf) {
    var pos = 0, fields = [];
    while (pos < buf.length) {
      var start = pos;
      var tag = readVarint(buf, pos); pos = tag.pos;
      var no = Math.floor(tag.value / 8);
      var wire = tag.value & 7;
      var pStart, pEnd;
      if (wire === 0) {
        var v = readVarint(buf, pos); pos = v.pos;
        pStart = start; pEnd = pos;
      } else if (wire === 1) {
        pos += 8; pStart = start; pEnd = pos;
      } else if (wire === 2) {
        var l = readVarint(buf, pos); pos = l.pos;
        pStart = pos; pos += l.value; pEnd = pos;
      } else if (wire === 5) {
        pos += 4; pStart = start; pEnd = pos;
      } else {
        throw new Error("unsupported wire " + wire);
      }
      if (pos > buf.length) throw new Error("truncated field");
      fields.push({ no: no, wire: wire, raw: buf.subarray(start, pos), payload: buf.subarray(pStart, pEnd) });
    }
    return fields;
  }

  // Replace string fields by number, keep all other field bytes untouched.
  function setStringFields(buf, updates) {
    var fields = parseFields(buf);
    var keys = {};
    var k;
    for (k in updates) if (Object.prototype.hasOwnProperty.call(updates, k)) keys[k] = true;
    var chunks = [], i;
    for (i = 0; i < fields.length; i++) {
      if (!keys[fields[i].no]) chunks.push(fields[i].raw);
    }
    for (k in updates) {
      if (Object.prototype.hasOwnProperty.call(updates, k)) chunks.push(encString(Number(k), updates[k]));
    }
    return concat(chunks);
  }

  function setVarintAndStringFields(buf, varints, strings) {
    var fields = parseFields(buf);
    var drop = {}, k, i, chunks = [];
    for (k in varints) if (Object.prototype.hasOwnProperty.call(varints, k)) drop[k] = true;
    for (k in strings) if (Object.prototype.hasOwnProperty.call(strings, k)) drop[k] = true;
    for (i = 0; i < fields.length; i++) if (!drop[fields[i].no]) chunks.push(fields[i].raw);
    for (k in varints) if (Object.prototype.hasOwnProperty.call(varints, k)) chunks.push(encVarint(Number(k), varints[k]));
    for (k in strings) if (Object.prototype.hasOwnProperty.call(strings, k)) chunks.push(encString(Number(k), strings[k]));
    return concat(chunks);
  }

  function patchRow(bytes) {
    // PremiumPlanRow: 3 plan_name, 4 color_code, 6 plan_type_id, 16 plan_category, 18 plan_identifier
    var updates = {};
    updates[3] = PLAN_NAME;
    updates[4] = COLOR;
    updates[18] = IDENT;
    return setStringFields(bytes, updates);
  }

  function patchBadge(bytes) {
    // YourPremiumBadge: 1 name, 2 version, 3 color_code
    return setVarintAndStringFields(bytes, { 2: 2 }, { 1: PLAN_NAME, 3: COLOR });
  }

  function patchOverview(bytes) {
    // SpotifyPlan: 1 subscription (SubscriptionInfo), 2 notice (Notice)
    // SubscriptionInfo: 2 plan_variant, 3 plan_name, 4 plan_category, 5 color_code
    var fields = parseFields(bytes);
    var chunks = [], i, sawSub = false, sawNotice = false;
    for (i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (f.no === 1 && f.wire === 2) {
        sawSub = true;
        var sub;
        try { sub = setVarintAndStringFields(f.payload, { 2: 2 }, { 3: PLAN_NAME, 4: IDENT, 5: COLOR }); }
        catch (e) { sub = f.payload; }
        chunks.push(encBytes(1, sub));
      } else if (f.no === 2 && f.wire === 2) {
        sawNotice = true;
        var notice;
        try {
          var nf = parseFields(f.payload), nc = [];
          for (var j = 0; j < nf.length; j++) {
            if (nf[j].no !== 7) nc.push(nf[j].raw);
          }
          nc.push(encVarint(7, 2)); // subscription status
          notice = concat(nc);
        } catch (e2) { notice = f.payload; }
        chunks.push(encBytes(2, notice));
      } else if (f.no === 3) {
        // drop purchase CTA / actions
      } else {
        chunks.push(f.raw);
      }
    }
    if (!sawSub) {
      var subMin = concat([encVarint(2, 2), encString(3, PLAN_NAME), encString(4, IDENT), encString(5, COLOR)]);
      chunks.push(encBytes(1, subMin));
    }
    if (!sawNotice) chunks.push(encBytes(2, encVarint(7, 2)));
    return concat(chunks);
  }

  var out;
  try {
    if (kind === "row") {
      out = patchRow(inner);
    } else if (kind === "badge") {
      out = patchBadge(inner);
    } else {
      out = patchOverview(inner);
    }
  } catch (e) {
    console.log("spotify-pam: " + kind + " pass-through (" + (e && e.message ? e.message : e) + ")");
    $done({});
    return;
  }

  if (envelope) {
    var head = new Uint8Array(5);
    head[0] = 0;
    head[1] = (out.length >>> 24) & 255;
    head[2] = (out.length >>> 16) & 255;
    head[3] = (out.length >>> 8) & 255;
    head[4] = out.length & 255;
    out = concat([head, out]);
  }

  console.log("spotify-pam: patched " + kind + " " + raw.length + "->" + out.length + " bytes");
  $done({ body: out });
})();
