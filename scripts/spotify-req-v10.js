/*
 * Spotify Premium UI - request rewrite (v1.0)
 * - artistview / album-entity-view: platform=iphone -> platform=ipad (JSON endpoints, như app2smile)
 * - bootstrap / customize: bỏ if-none-match / if-modified-since để server trả body mới (proto patch chạy được)
 * Không sửa tài khoản thật, chỉ đổi dữ liệu app nhận.
 */
(function () {
  "use strict";
  var url = String(($request && $request.url) || "");
  var src = (($request && $request.headers) || {});
  var headers = {};
  var k;
  for (k in src) {
    if (Object.prototype.hasOwnProperty.call(src, k)) headers[k] = src[k];
  }
  var changed = false;

  if (url.indexOf("platform=iphone") >= 0) {
    url = url.replace(/platform=iphone/g, "platform=ipad");
    changed = true;
  }

  if (/\/(user-customization-service\/v1\/customize|bootstrap\/v1\/bootstrap)(\?|$)/i.test(url)) {
    for (k in headers) {
      if (!Object.prototype.hasOwnProperty.call(headers, k)) continue;
      if (/^(if-none-match|if-modified-since|etag)$/i.test(k)) {
        delete headers[k];
        changed = true;
      }
    }
  }

  if (changed) {
    $done({ url: url, headers: headers });
  } else {
    $done({});
  }
})();
