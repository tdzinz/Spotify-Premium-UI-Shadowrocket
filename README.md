# Spotify Premium UI (Shadowrocket)

Làm Spotify hiển thị **giao diện Premium** thay vì Free bằng cách sửa protobuf response của Spotify (account attributes) trên các host `spclient.wg.spotify.com` / `*spclient.spotify.com`.

## Cách hoạt động

- `user-customization-service/v1/customize` và `bootstrap/v1/bootstrap` (POST, protobuf): script `spotify-proto-v10.js` (dựa trên `app2smile/rules/js/spotify-proto.js`) decode response, đặt:
  - `type = premium`, `catalogue = premium`, `name = Spotify Premium`
  - `ads = false`, `on-demand = true`, `offline = true`, `high-bitrate = true`
  - `player-license = premium`, `financial-product = pr:premium,tc:0`
  - `subscription-enddate` / `product-expiry` = hiện tại + 1 tháng
  - `nft-disabled = 1` (ẩn tab quảng cáo membership)
  - rồi encode lại và trả về app.
- `spotify-req-v10.js`:
  - đổi `platform=iphone` → `platform=ipad` cho `artistview` / `album-entity-view` (JSON, giống script app2smile gốc);
  - bỏ header `if-none-match` / `if-modified-since` trên `customize` / `bootstrap` để server trả body mới, không bị 304.
- `binary-body-mode=1` + `max-size=0` để Shadowrocket trả body dạng byte cho protobuf.

## Cài đặt

Module (khuyên dùng):

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-UI.module
```

Cài trực tiếp:

```
shadowrocket://install?module=https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-UI.module
```

Conf riêng:

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-UI.conf
```

Script remote:

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/scripts/spotify-req-v10.js?v=1.0
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/scripts/spotify-proto-v10.js?v=1.0
```

## Cách test

1. Tắt/xoá các module/script Spotify cũ (All_In_One cũng có 2 script Spotify) — chỉ giữ một bản.
2. Bật HTTPS Decryption + CA tin cậy; MITM có `spclient.wg.spotify.com` và `*spclient.spotify.com`.
3. Tắt hẳn Spotify (vuốt khỏi đa nhiệm) rồi mở lại.
4. Nếu patch chạy, sẽ có thông báo `Spotify Premium UI — bootstrap/customize — Da patch giao dien Premium` (chỉ 1 lần mỗi phiên chạy script).
5. Vào Hồ sơ / Cài đặt xem có hiện `Spotify Premium` thay cho `Free` không.

## Giới hạn (nói thật)

- Đây chỉ là sửa **dữ liệu app nhận** để đổi UI: tên gói, ẩn quảng cáo, hiện vài nút Premium.
- **Không phải Premium thật**: chất lượng 320kbps, tải offline thật, số lần skip, phát đầy đủ bài... vẫn do server Spotify quyết định theo tài khoản. Server vẫn có thể từ chối stream/che bài.
- Spotify cập nhật đổi schema protobuf hoặc kiểm tra chữ ký thì script có thể ngừng tác dụng; khi đó log `SpotifyUI error` sẽ xuất hiện (script tự bỏ qua, không làm hỏng response gốc).
- Chưa test trên iPhone thật; logic đã test bằng payload protobuf mô phỏng cho cả `customize` và `bootstrap`.

## Credit

- `spotify-proto.js` gốc: app2smile (`app2smile/rules`) — bản trong repo này được chỉnh nhẹ để chịu được `ArrayBuffer`/`Uint8Array`, bỏ qua an toàn khi lỗi, và cảnh báo 1 lần.
- `spotify-json.js` gốc: app2smile.
