# Hướng Dẫn Bật Xác Nhận Thanh Toán Tự Động (Miễn Phí 100%)

Website **BO Aquarium** đã tích hợp sẵn **4 kênh thanh toán**:
1. **VietQR NAPAS 247 (Offline EMVCo QR):** Tự sinh mã QR chuẩn Ngân hàng Nhà nước ngay trên trình duyệt với đúng **số tiền + mã đơn hàng** (không phụ thuộc API bên ngoài, 0% phí giao dịch).
2. **Thanh toán khi nhận hàng (COD):** Khách điền tên, SĐT, địa chỉ và gửi phiếu đơn gọn đẹp qua Zalo/Shopee chỉ với 1 chạm.
3. **Đặt qua Shopee (`quocbaohvtc`):** Dành cho khách muốn áp mã Freeship/Voucher Shopee.
4. **Tự động nhảy trạng thái "Đã thanh toán"** ngay khi tiền vào tài khoản qua **SePay** hoặc **PayOS** + **Cloudflare Worker** (miễn phí).

---

## Cách 1 (Nhanh nhất — 30 giây, không cần đăng ký gì thêm)
1. Mở trang web BO Aquarium → bấm nút **⚙ Cài đặt TT** trên thanh đầu trang (hoặc sửa trực tiếp file `scripts/payment-config.js`).
2. Chọn **Ngân hàng**, nhập **Số tài khoản**, **Tên chủ tài khoản** và **SĐT Zalo**.
3. Ngay lập tức mọi đơn hàng trên web sẽ hiện mã **VietQR** điền sẵn số tiền và nội dung `BOxxxxxx`. Tiền chuyển khoản vào thẳng tài khoản ngân hàng của bạn trong 2 giây.

---

## Cách 2 (Tự động báo "Đã nhận tiền" trên màn hình khách bằng SePay + Cloudflare Worker)
Dành cho trường hợp bạn muốn khi khách quét mã QR xong, màn hình web tự động tích xanh báo **Thanh toán thành công** mà không cần kiểm tra thủ công:

1. **Tạo tài khoản SePay miễn phí:** Vào `https://my.sepay.vn` → kết nối tài khoản ngân hàng nhận tiền (gói Free hỗ trợ cá nhân).
2. **Tạo Cloudflare Worker miễn phí:**
   - Đăng nhập `https://dash.cloudflare.com` → **Workers & Pages** → **Create Worker** → đặt tên `bo-aquarium-pay`.
   - Vào mục **Storage & Databases → KV** → tạo 1 namespace tên `ORDERS_KV` rồi gắn (Bind) vào Worker với tên biến đúng là `ORDERS_KV`.
   - Dán toàn bộ nội dung file `cloudflare-worker/worker.js` vào Worker và bấm **Deploy**.
3. **Gắn Webhook trên SePay:**
   - Trong trang quản trị SePay → **Webhooks** → thêm URL: `https://bo-aquarium-pay.<ten-cua-ban>.workers.dev/webhook/sepay`.
   - Nếu đặt khóa bảo mật API Key, thêm biến môi trường `SEPAY_API_KEY` trong phần Settings của Worker.
4. **Điền link Worker lên web:** Dán URL `https://bo-aquarium-pay.<ten-cua-ban>.workers.dev` vào ô `webhookApiUrl` trong `scripts/payment-config.js` (hoặc mục **⚙ Cài đặt TT**).
