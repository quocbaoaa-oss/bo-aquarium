/* ==========================================================================
   BO AQUARIUM — Merchant Payment & Webhook Configuration
   File này cho phép chủ shop điền Ngân hàng, Số tài khoản, Zalo và Webhook
   SePay / PayOS mà KHÔNG cần sửa code giao diện.
   Ngoài ra có thể bấm nút "⚙ Cài đặt TT" ngay trên đầu trang web để cấu hình.
   ========================================================================== */

window.BO_PAYMENT_DEFAULT = {
  // 1. Tài khoản nhận tiền VietQR (NAPAS 247 — 50+ ngân hàng & MoMo/ZaloPay, 0% phí)
  bankBin: '970422',         // Mã BIN ngân hàng (VD: 970422 = MB Bank, 970436 = Vietcombank, 970407 = Techcombank)
  bankShortName: 'MBBank',   // Tên viết tắt ngân hàng
  accountNo: '',             // Điền Số tài khoản nhận tiền thật tại đây (VD: '0988123456')
  accountName: '',           // Điền Tên chủ tài khoản IN HOA KHÔNG DẤU (VD: 'NGUYEN QUOC BAO')

  // 2. Kênh nhận đơn COD & Xác nhận chuyển khoản (Zalo / Điện thoại)
  zaloPhone: '',             // SĐT Zalo nhận đơn (VD: '0988123456') — để trống sẽ dẫn về Chat Shopee
  shopeeStoreUrl: 'https://shopee.vn/quocbaohvtc',

  // 3. Kênh Webhook tự động xác nhận thanh toán (PayOS / SePay qua Cloudflare Worker miễn phí)
  // Xem hướng dẫn chi tiết trong thư mục cloudflare-worker/
  webhookApiUrl: '',         // URL Cloudflare Worker (VD: 'https://bo-pay.ten-ban.workers.dev')
  webhookProvider: 'sepay'   // 'sepay' hoặc 'payos'
};
