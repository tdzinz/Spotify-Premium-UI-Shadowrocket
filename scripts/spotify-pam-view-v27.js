/*
 * Spotify pam-view-service patch (v2.7) - hien nhan xanh "Spotify Premium" trong Ho so
 * Endpoints (Spotify 9.1.x / 9.2.x):
 *   GET  /pam-view-service/v1/GetPremiumPlanRow                              -> PremiumPlanRow
 *   POST /pam-view-service/spotify.pam.v2.PamViewService/GetYourPremiumBadge -> YourPremiumBadge
 *   POST /pam-view-service/spotify.pam.v2.PamViewService/GetPlanOverview     -> SpotifyPlan
 *
 * PremiumPlanRow (schema moi): 3 premium_plan, 4 premium_plan_color, 16 plan_tier (2=PREMIUM),
 *   18 premium_plan_short_name (chu hien trong pill xanh).
 * YourPremiumBadge: 1 plan_name_short, 2 plan_tier (2=PREMIUM), 3 plan_color.
 * Giu nguyen cac field khac; ho tro Connect envelope (ke ca trailer frame).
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
  var TIER_PREMIUM = 2;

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

  // Connect / gRPC-Web envelope: flag(1) + length(4, big-endian) + message [+ trailer frame]
  var envelope = false, trailer = null, inner = raw;
  if (raw.length >= 5 && raw[0] === 0) {
    var envLen = ((raw[1] << 24) | (raw[2] << 16) | (raw[3] << 8) | raw[4]) >>> 0;
    if (envLen <= raw.length - 5) {
      var rest = raw.length - 5 - envLen;
      var nextFlag = raw.length > 5 + envLen ? raw[5 + envLen] : -1;
      if (rest === 0 || (rest >= 5 && (nextFlag === 2 || nextFlag === 0x80))) {
        envelope = true;
        inner = raw.subarray(5, 5 + envLen);
        trailer = rest > 0 ? raw.subarray(5 + envLen) : null;
      }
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

  function varint64Bytes(v) {
    var out = [];
    while (v >= 128) { out.push((v % 128) | 128); v = Math.floor(v / 128); }
    out.push(v | 0);
    return out;
  }

  function encVarint64(no, val) {
    return concat([new Uint8Array(varintBytes(((no << 3) | 0) >>> 0)), new Uint8Array(varint64Bytes(val))]);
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

  function utf8Decode(bytes) {
    var s = "", i, c;
    for (i = 0; i < bytes.length; i++) {
      c = bytes[i];
      if (c < 0x80) s += String.fromCharCode(c);
      else if (c < 0xe0) { s += String.fromCharCode(((c & 0x1f) << 6) | (bytes[++i] & 0x3f)); }
      else { s += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f)); }
    }
    return s;
  }

  function concat(chunks) {
    var len = 0, i, off = 0;
    for (i = 0; i < chunks.length; i++) len += chunks[i].length;
    var out = new Uint8Array(len);
    for (i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
    return out;
  }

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
      var pStart, pEnd, val = null;
      if (wire === 0) {
        var v = readVarint(buf, pos); pos = v.pos; val = v.value; pStart = start; pEnd = pos;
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
      fields.push({ no: no, wire: wire, raw: buf.subarray(start, pos), payload: buf.subarray(pStart, pEnd), value: val });
    }
    return fields;
  }

  function summarize(buf) {
    try {
      var fs = parseFields(buf), out = [], i, f, v;
      for (i = 0; i < fs.length && i < 14; i++) {
        f = fs[i];
        if (f.wire === 0) out.push(f.no + "=" + f.value);
        else if (f.wire === 2 && f.payload.length <= 40) {
          v = utf8Decode(f.payload);
          if (/^[\x20-\x7e]+$/.test(v)) out.push(f.no + '="' + v + '"');
          else out.push(f.no + "={" + f.payload.length + "}");
        } else out.push(f.no + ":w" + f.wire + "(" + f.payload.length + ")");
      }
      return "[" + out.join(" ") + "]";
    } catch (e) { return "[unparsed " + buf.length + "B]"; }
  }

  // Replace fields by number (strings + varints), keep every other field untouched.
  function rewriteFields(buf, strings, varints) {
    var fields = parseFields(buf), drop = {}, k, i, chunks = [];
    for (k in strings) if (Object.prototype.hasOwnProperty.call(strings, k)) drop[k] = true;
    for (k in varints) if (Object.prototype.hasOwnProperty.call(varints, k)) drop[k] = true;
    for (i = 0; i < fields.length; i++) if (!drop[fields[i].no]) chunks.push(fields[i].raw);
    for (k in varints) if (Object.prototype.hasOwnProperty.call(varints, k)) chunks.push(encVarint(Number(k), varints[k]));
    for (k in strings) if (Object.prototype.hasOwnProperty.call(strings, k)) chunks.push(encString(Number(k), strings[k]));
    return concat(chunks);
  }

  function patchRow(bytes) {
    // 3 premium_plan, 4 premium_plan_color, 16 plan_tier (GIU NGUYEN), 18 premium_plan_short_name
    // Giu tier goc cua server de row va badge cung tier -> app khong an row.
    if (!bytes || bytes.length === 0) {
      return concat([encString(3, PLAN_NAME), encString(4, COLOR), encString(18, PLAN_NAME)]);
    }
    return rewriteFields(bytes, { 3: PLAN_NAME, 4: COLOR, 18: PLAN_NAME }, {});
  }

  function patchBadge(bytes) {
    // 1 plan_name_short, 2 plan_tier, 3 plan_color
    // KHONG doi plan_tier: app doi chieu tier cua badge voi product state; neu dat 2 (PREMIUM)
    // trong khi product state con Free thi app an badge. Giu tier goc (Free) + doi ten/mau.
    if (!bytes || bytes.length === 0) {
      return concat([encString(1, PLAN_NAME), encVarint(2, 1), encString(3, COLOR)]);
    }
    return rewriteFields(bytes, { 1: PLAN_NAME, 3: COLOR }, {});
  }

  function planFeature(desc) {
    // Feature: 1 icon (1=CHECK), 2 description, 4 color
    return concat([encVarint(1, 1), encString(2, desc), encString(4, COLOR)]);
  }

  function patchOverview(bytes) {
    // SpotifyPlan: 1 subscription, 2 notice, 3 actions (giu nguyen actions goc neu co)
    var keep = [], fields = [], i;
    try { fields = bytes && bytes.length ? parseFields(bytes) : []; } catch (e) { fields = []; }
    for (i = 0; i < fields.length; i++) {
      if (fields[i].no === 1 || fields[i].no === 2) continue;
      keep.push(fields[i].raw);
    }
    var LOGO_URL = "https://storage.googleapis.com/pr-newsroom-wp/1/2023/05/Spotify_Primary_Logo_RGB_Green.png";
    // SubscriptionInfo: 2 plan_variant, 3 plan_name, 4 plan_category, 5 color_code,
    // 19 background_image_url, 20 repeated features
    var sub = concat([
      encVarint(2, 2),
      encString(3, PLAN_NAME),
      encString(4, PLAN_NAME),
      encString(5, COLOR),
      encString(19, LOGO_URL),
      encBytes(20, planFeature("Nghe nh\u1ea1c kh\u00f4ng qu\u1ea3ng c\u00e1o")),
      encBytes(20, planFeature("Ph\u00e1t b\u00e0i h\u00e1t theo th\u1ee9 t\u1ef1 b\u1ea5t k\u1ef3")),
      encBytes(20, planFeature("S\u1eafp x\u1ebfp h\u00e0ng \u0111\u1ee3i nghe")),
      encBytes(20, planFeature("H\u1ebft h\u1ea1n: 28/08/3000"))
    ]);
    // Notice: 1 message, 4 timestamp (ms), 7 status (2=subscription), 8 settings { 2 auto_renew }
    var expiryMs = Date.UTC(3000, 7, 28, 0, 0, 0);
    var notice = concat([
      encString(1, "payment_notice"),
      encVarint64(4, expiryMs),
      encVarint(7, 2),
      encBytes(8, encVarint(2, 1))
    ]);
    var parts = [encBytes(1, sub), encBytes(2, notice)];
    if (keep.length) parts.push(concat(keep));
    return concat(parts);
  }

  var outInner;
  try {
    if (kind === "row") outInner = patchRow(inner);
    else if (kind === "badge") outInner = patchBadge(inner);
    else outInner = patchOverview(inner);
  } catch (e) {
    console.log("spotify-pam: " + kind + " pass-through (" + (e && e.message ? e.message : e) + ")");
    $done({});
    return;
  }

  var origSummary = summarize(inner);
  var newSummary = summarize(outInner);
  console.log("spotify-pam: " + kind + " " + origSummary + " -> " + newSummary);
  var out = outInner;
  if (envelope) {
    var head = new Uint8Array(5);
    head[0] = 0;
    head[1] = (out.length >>> 24) & 255;
    head[2] = (out.length >>> 16) & 255;
    head[3] = (out.length >>> 8) & 255;
    head[4] = out.length & 255;
    var parts = [head, out];
    if (trailer) parts.push(trailer);
    out = concat(parts);
  }

  $done({ body: out });
})();
