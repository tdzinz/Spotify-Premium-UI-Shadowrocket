# Spotify Premium UI (Shadowrocket)

Module làm Spotify hiển thị **giao diện Premium** (nhãn xanh `Spotify Premium` trong Hồ sơ) và chặn quảng cáo/upsell phía client.

## Bản mới nhất: v2.1 (không cần token/license) — có patch nhãn Premium trong Hồ sơ

v2.1 = v2.0 + script `spotify-pam-view-v21.js` sửa protobuf các endpoint `pam-view-service`:
- `GET /pam-view-service/v1/GetPremiumPlanRow` → `plan_name = "Spotify Premium"`, `color_code = "#1ED760"`, `plan_identifier = "premium"`
- `POST .../GetYourPremiumBadge` → `name = "Spotify Premium"`, `version = 2`, `color_code = "#1ED760"`
- `POST .../GetPlanOverview` → đổi tên gói, bỏ CTA mua gói, đặt trạng thái subscription

Đây là các endpoint Spotify 9.1.x dùng để vẽ dòng **"Gói Premium của bạn | Spotify Premium"** trong Hồ sơ / ngăn kéo tài khoản; trước đây chỉ patch `account attributes` nên app vẫn hiển thị `Spotify Free`.

**Cài v2.1:**

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-v2.1.module
```

```
shadowrocket://install?module=https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-v2.1.module
```

Conf:

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-v2.1.conf
```

Sau khi cài: tắt hẳn Spotify → **đăng xuất rồi đăng nhập lại** (hoặc xoá app cài lại) để app lấy lại plan row/badge mới, vì Spotify cache `pam-view-service` và product state.

---

## Bản v2.0 (không cần token/license)

Đây là bản đầy đủ, gộp toàn bộ logic của module `Spotify Premium v1.1` (bản có token trên `locket-studio-gold.vercel.app`), **đã bỏ hoàn toàn phần kiểm tra license/token**, scripts được host trực tiếp trên GitHub raw.

**Cài module (khuyên dùng):**

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-v2.0.module
```

Cài trực tiếp:

```
shadowrocket://install?module=https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-v2.0.module
```

Conf riêng:

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-v2.0.conf
```

### Thành phần v2.0

- **Patch protobuf** (`bootstrap/v1/bootstrap`, `user-customization-service/v1/customize`, `remote-config-resolver/v*/configuration`, `nebula/v*/configuration/attributes` cho app 9.1.98+):
  - đặt `type = premium`, `catalogue = premium`, `player-license = premium`, `financial-product = pr:premium,tc:0`, `ads/on-demand/offline/high-bitrate...`
  - đặt **`name = "Spotify Premium"`** → app hiện nhãn xanh **Spotify Premium** ở dòng "Gói Premium của bạn" trong Hồ sơ (như ảnh mẫu)
  - `nft-disabled = 1`, ẩn upsell/trial
- **Chặn quảng cáo protobuf**: search (`browsita/v*/browse`), home (`casita/v*/home/*`), scroll (`scrollsita/v*/scroll/spotify`).
- **Gabo**: `gabo-receiver-service` trả response 200 rỗng.
- **Rule/URL Rewrite**: chặn QUIC `spotify.com`, chặn `aet.spotify.com`, `pendragon`, `/ads/`, `/ad-logic/`, `ad-on-app-open`, `premium-marketing/upsellOffer`.
- **Header Rewrite**: bỏ `if-none-match` cho `bootstrap` + `customize` + `remote-config-resolver` + `nebula` để không bị 304.
- **MITM**: `spclient.wg.spotify.com`, `*spclient.spotify.com`.

### Script v2.0 (đã bỏ token)

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/scripts/spotify-gabo-v20.js?v=2.0
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/scripts/spotify-search-ads-v20.js?v=2.0
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/scripts/spotify-home-ads-v20.js?v=2.0
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/scripts/spotify-scroll-ads-v20.js?v=2.0
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/scripts/spotify-proto-v20.js?v=2.0
```

Script gốc: devchristian1337 (`loon-plugins`, MIT) — đã lược bỏ lớp license gate, giữ nguyên logic gốc.

### Cách test

1. Tắt/xoá module Spotify cũ (cả bản v1.0, v1.1 có token, và 2 dòng Spotify trong All_In_One) — chỉ giữ **một** bản v2.0.
2. Bật HTTPS Decryption + CA tin cậy; MITM có `spclient.wg.spotify.com` và `*spclient.spotify.com`.
3. Tắt hẳn Spotify (vuốt khỏi đa nhiệm) rồi mở lại.
4. Vào Hồ sơ → dòng "Gói Premium của bạn" phải hiện nhãn xanh **Spotify Premium**.
5. Muốn xem log: Shadowrocket → Log, tìm `spotify-proto:` / `Spotify Home:` / `Spotify search:` / `Spotify scroll:` / `Auto-generated gabo response`.

### Lưu ý

- Chỉ sửa dữ liệu app nhận; **không phải Premium thật** — server Spotify vẫn quyết định 320kbps/offline/audio ads. Quảng cáo chèn giữa bài (audio ad break) không xoá được bằng response rewrite.
- Nếu Spotify đổi cấu trúc protobuf/config, script sẽ tự bỏ qua (`pass-through`) chứ không làm hỏng app; khi đó cần cập nhật snapshot/logic.
- Chưa test trên iPhone thật; đã test nạp script, gọi `$done` đúng cho gabo/search/home/scroll/proto với payload rỗng và dữ liệu lỗi (đều pass-through an toàn).

---

## Bản cũ: v1.0 (app2smile proto patch)

Module tối giản chỉ patch `bootstrap` + `customize` theo schema app2smile, không chặn quảng cáo:

```
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-UI.module
https://raw.githubusercontent.com/tdzinz/Spotify-Premium-UI-Shadowrocket/main/Spotify-Premium-UI.conf
```

Bản này vẫn giữ trong repo để tham khảo; khuyến nghị dùng **v2.0**.
