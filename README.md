# Hành Trình Chi Viện 559 — Game Tương Tác Môn VNR (1954–1960)

Game đua đội đồng đội 5 phút dành cho thuyết trình trên lớp (tên các đội chung chung `Đội 1` – `Đội 10` thi đua dọc lộ trình lịch sử Hà Nội → Bến Tre):
- **5 Vai trò đồng đội phối hợp bắt buộc (4–5 người/đội):**
  1. **Lái Xe:** Đẩy quãng đường mạnh nhất (+28 NL/câu), nhưng tiêu hao Xăng chung của đội.
  2. **Hậu Cần:** Trả lời đúng tự bơm xăng, chuyên bơm đầy bình (x1.25 tốc độ) và nạp Pin cho đồng đội.
  3. **Kỹ Sư:** Người duy nhất sửa được Xe kẹt, gỡ bẫy tức thì và bọc Khiên cho đội.
  4. **Tấn Công:** Rải đinh chặn xe đội khác (-50% tốc độ) & tung Sương mù / Nhiễu sóng / Khóa nhịp.
  5. **Truyền Tin (người thứ 5):** Soi đáp án 50/50 gửi thẳng sang máy đồng đội & bật Hiệu lệnh x1.4 điểm toàn đội.
- **Combo Đồng Lòng:** 3 thành viên khác nhau trong đội cùng trả lời đúng trong 10 giây sẽ bứt tốc +60 NL cho đội.
- **Top 5 về đích sớm nhất:** Bỏ màn hình xem lại đáp án (tránh cheat) và hiển thị **Top 5 thành viên về đích sớm nhất** + xếp hạng các đội.
- **Hệ thống âm thanh CC0 tích hợp sẵn:** Nhạc nền chiến dịch sôi động trên máy chiếu (`bgm-race.mp3`), nhạc chiến thắng (`victory.mp3`) và hiệu ứng âm thanh chuẩn trên mọi điện thoại/laptop.

---

## 1. Chạy thử ngay trên laptop (Windows)

Nháy đúp chuột vào file `start.bat`, hoặc mở terminal chạy:

```powershell
cd C:\Users\diegonguyen\Desktop\vnr-chi-vien-559
node server.js
```

- Màn hình máy chiếu (Host): `http://localhost:3000/host` (không gắn `?pin=` lên URL — nhập PIN ẩn dấu sao trong ô khóa!)
- Màn hình người chơi (Player): `http://localhost:3000/`
- Khi đang chơi, Host có nút **`Kết thúc sớm`** (kèm xác nhận gọn) và trò chơi cũng **tự động kết thúc** ngay khi tất cả các đội tham gia đều về đích 100%.

---

## 2. Bảo mật Host khi chiếu lên máy chiếu ở lớp
1. **Đổi `HOST_PIN` và `HOST_PATH` trên Render:** Vào Render Dashboard → Service của bạn → **Environment** → đặt `HOST_PIN` thành mật khẩu riêng của nhóm (VD `vnrnhom1`) và có thể đổi `HOST_PATH` sang đường dẫn bí mật (VD `/dieukhien-nhom1`) để sinh viên không đoán được link Host.
2. **Không bao giờ để `?pin=` trên thanh địa chỉ khi đang chiếu máy chiếu:** Chỉ mở `/host` (hoặc `HOST_PATH`), nhập PIN dạng mật khẩu (`••••`) rồi mới cắm máy chiếu. Nếu có lỡ mở `?pin=...`, trang cũng tự xóa sạch khỏi thanh địa chỉ!

---

## 2. Cách cho cả lớp chơi trên điện thoại khi lên lớp (WiFi trường yếu)

### Phương án A — Chắc ăn nhất trên laptop: Laptop bắt 4G Hotspot + Cloudflare Tunnel
WiFi trường thường không tốn nhiều băng thông với game này, **nhưng hay bật chặn giao tiếp LAN (Client Isolation)** khiến điện thoại không vào được IP `192.168.x.x`.

1. Mở **4G/5G Hotspot từ điện thoại của bạn** cho riêng **laptop** kết nối. Cả lớp vẫn dùng 4G hoặc WiFi trường bình thường.
2. Chạy `node server.js` trên laptop (`start.bat`).
3. Mở thêm 1 cửa sổ terminal chạy **Cloudflare Quick Tunnel**:
   ```powershell
   cloudflared tunnel --url http://localhost:3000
   ```
4. Copy link `https://xxxx.trycloudflare.com` dán vào ô **"Link vào game"** trên màn hình Host → **Mã QR tự động đổi** theo link đó cho cả lớp quét vào chơi ngay!

### Phương án B — Deploy miễn phí lên Render (Không phụ thuộc mạng laptop)
Repo đã cấu hình sẵn `render.yaml`:
1. Đẩy thư mục lên GitHub.
2. Vào Render.com → **New +** → **Blueprint** → chọn repo.
3. Mở `<url-render>/host?pin=1959` trên máy chiếu (nhớ mở trước giờ thuyết trình khoảng 2 phút để gói free của Render thức dậy).
