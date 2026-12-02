/* ==========================================================================
   BO AQUARIUM — Official Storefront + Multi-Channel Free Payment Hub
   1. Offline EMVCo / NAPAS 247 VietQR (50+ Banks & MoMo/ZaloPay, 0% fee)
   2. COD + One-Click Zalo / Shopee Order Slip
   3. SePay / PayOS Realtime Webhook Auto-Confirmation
   4. Direct Shopee Voucher Links + Product Deep-Linking (?sp=<id>)
   ========================================================================== */

const CART_STORAGE_KEY = 'bo_aquarium_cart_v1';
const MERCHANT_CFG_STORAGE_KEY = 'bo_aquarium_merchant_cfg_v1';
const CUSTOMER_STORAGE_KEY = 'bo_aquarium_customer_v1';

const VIETQR_BANKS = [
  { bin: '970422', shortName: 'MBBank', name: 'MB Bank — Quân Đội' },
  { bin: '970436', shortName: 'Vietcombank', name: 'Vietcombank — Ngoại Thương' },
  { bin: '970407', shortName: 'Techcombank', name: 'Techcombank — Kỹ Thương' },
  { bin: '970415', shortName: 'VietinBank', name: 'VietinBank — Công Thương' },
  { bin: '970418', shortName: 'BIDV', name: 'BIDV — Đầu Tư & Phát Triển' },
  { bin: '970416', shortName: 'ACB', name: 'ACB — Á Châu' },
  { bin: '970405', shortName: 'Agribank', name: 'Agribank — NN & PTNT' },
  { bin: '970423', shortName: 'TPBank', name: 'TPBank — Tiên Phong' },
  { bin: '970432', shortName: 'VPBank', name: 'VPBank — Việt Nam Thịnh Vượng' },
  { bin: '970403', shortName: 'Sacombank', name: 'Sacombank — Sài Gòn Thương Tín' },
  { bin: '970441', shortName: 'VIB', name: 'VIB — Quốc Tế' },
  { bin: '970437', shortName: 'HDBank', name: 'HDBank — Phát Triển TP.HCM' },
  { bin: '970448', shortName: 'OCB', name: 'OCB — Phương Đông' },
  { bin: '970443', shortName: 'SHB', name: 'SHB — Sài Gòn Hà Nội' },
  { bin: '970426', shortName: 'MSB', name: 'MSB — Hàng Hải' },
  { bin: '970431', shortName: 'Eximbank', name: 'Eximbank — Xuất Nhập Khẩu' },
  { bin: '970454', shortName: 'BVBank', name: 'BVBank — Bản Việt' },
  { bin: '963388', shortName: 'Timo', name: 'Timo Digital Bank' },
  { bin: '546034', shortName: 'CAKE', name: 'CAKE by VPBank' },
  { bin: '971025', shortName: 'MoMo', name: 'Ví MoMo (NAPAS 247)' }
];

function resolveImg(key) {
  return (window.__REEF_IMAGES__ && window.__REEF_IMAGES__[key]) || key;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeVi(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function stripAsciiClean(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* --- OFFLINE EMVCo / NAPAS 247 VIETQR ENGINE (Zero External API Dependency) --- */
const VIETQR_CRC_TABLE = (() => {
  const table = [];
  for (let n = 0; n < 256; n++) {
    let crc = 0;
    let c = n << 8;
    for (let i = 0; i < 8; i++) {
      crc = (crc ^ c) & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      c <<= 1;
    }
    table.push(crc & 0xffff);
  }
  return table;
})();

function emvLeaf(id, val) {
  const s = String(val);
  return id + String(s.length).padStart(2, '0') + s;
}

function crc16Ccitt(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc = ((crc << 8) ^ VIETQR_CRC_TABLE[((crc >> 8) ^ str.charCodeAt(i)) & 0xff]) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function buildVietQrPayload({ bankBin, accountNo, amount, addInfo }) {
  const cleanAcc = String(accountNo || '').replace(/[^A-Za-z0-9]/g, '');
  const cleanBin = String(bankBin || '').replace(/\D/g, '');
  const cleanAmt = amount && Number(amount) > 0 ? String(Math.round(Number(amount))) : '';
  const cleanMemo = stripAsciiClean(addInfo).slice(0, 25);

  let payload = '';
  payload += emvLeaf('00', '01');
  payload += emvLeaf('01', cleanAmt ? '12' : '11');
  payload += emvLeaf(
    '38',
    emvLeaf('00', 'A000000727') +
      emvLeaf('01', emvLeaf('00', cleanBin) + emvLeaf('01', cleanAcc)) +
      emvLeaf('02', 'QRIBFTTA')
  );
  payload += emvLeaf('53', '704');
  if (cleanAmt) payload += emvLeaf('54', cleanAmt);
  payload += emvLeaf('58', 'VN');
  if (cleanMemo) payload += emvLeaf('62', emvLeaf('08', cleanMemo));
  payload += '6304';
  return payload + crc16Ccitt(payload);
}

function renderQrSvg(payloadText) {
  const gen = window.__QRGEN && window.__QRGEN.QrCode;
  if (!gen) return '';
  const qr = gen.encodeText(payloadText, gen.Ecc.MEDIUM);
  const border = 2;
  const modules = qr.size + border * 2;
  const parts = [];
  for (let y = 0; y < modules; y++) {
    let x = 0;
    while (x < modules) {
      if (!qr.getModule(x - border, y - border)) {
        x++;
        continue;
      }
      const x0 = x;
      while (x < modules && qr.getModule(x - border, y - border)) x++;
      parts.push(`M${x0} ${y}h${x - x0}v1h-${x - x0}z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${modules} ${modules}" shape-rendering="crispEdges" role="img" aria-label="Mã thanh toán VietQR NAPAS 247"><rect width="${modules}" height="${modules}" fill="#ffffff"/><path fill="#08141e" d="${parts.join('')}"/></svg>`;
}

/* --- PRODUCT CATALOG & INDEX --- */
const PRODUCTS = [{"id":"sp-57051929255","shopeeId":"57051929255","sku":"creatreefcoralsavius","order":0,"name":"CREAT REEF - Điều trị nhiễm khuẩn cho san hô - Điều trị RTN/STN","brand":"CREAT REEF","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":224000,"maxPrice":224000,"stock":1,"variants":[{"id":"282192225442","name":"Mặc định","sku":"creatreefcoralsavius","price":224000,"stock":1}],"image":"assets/shopee/57051929255.webp","shopeeUrl":"https://shopee.vn/product/31849504/57051929255","specs":["Kho: 1","SKU: creatreefcoral"],"description":"👑 TÊN SẢN PHẨM: Điều trị nhiễm khuẩn cho san hô - Điều trị RTN/STN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sản phẩm giúp hỗ trợ san hô điều trị các bệnh nhiễm trùng do vi khuẩn và nấm gây ra ở san hô khiến san hô mất cấu trúc xương và chết không rõ lý do.\n👉 Loại bỏ, ngăn ngừa vi khuẩn, nấm có hại cho san hô trước khi cho vào bể.\n👑 HƯỚNG DẪN SỬ DỤNG\n👉 Dùng cho san hô mới vào bể: 2ml/1 lít nước ngâm trong vòng 10 phút\n👉 Dùng điều trị toàn bộ bể cá: 1 chai 10ml dùng cho 500 lit nước. Tắt UV, Ozone và bỏ than hoạt tính trước khi dùng thuốc. Sau 5 ngày thay 30% nước và thêm than hoạt tính để đảm bảo san hô khoẻ mạnh.\n👉 Bảo quản nhiệt độ từ 3-5 độ sau khi mở nắp."},{"id":"sp-56350235441","shopeeId":"56350235441","sku":"","order":1,"name":"KORALLEN ZUCHT ZEOFOOD PLUS 100ml 30ml 10ml","brand":"KORALLEN-ZUCHT","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":190000,"maxPrice":561000,"stock":4,"variants":[{"id":"390021578354","name":"10ml chiết","sku":"zeofood10","price":190000,"stock":2},{"id":"390021578355","name":"30ml chiết","sku":"zeofood30","price":561000,"stock":2}],"image":"assets/shopee/56350235441.webp","shopeeUrl":"https://shopee.vn/product/31849504/56350235441","specs":["2 phân loại","100ml","Kho: 4"],"description":"👑 TÊN SẢN PHẨM: KORALLEN ZUCHT ZEOFOOD PLUS\n👑 MÔ TẢ SẢN PHẨM:\n👉 ZEOfood Plus là một axit amin và phụ gia vitamin được thiết kế để cung cấp dinh dưỡng cho san hô và làm tăng quần thể vi khuẩn có lợi. ZEOfood Plus hoạt động tương tự như ZEOfood7 nhưng hiệu quả hơn nhiều là một trong “Big Four” (ZEOvit, ZEObak, ZEOfood, ZEOstart) cần thiết cho hệ thống dinh dưỡng cực thấp ZEOvit tiêu chuẩn.\n👉 Liều dùng: Tại tuần đầu tiên của mỗi tháng, sử dụng 6 giọt ZEOfood Plus 100ml cho 100L (27 US Gal) nước hàng ngày. Sau đó trong 3 tuần còn lại của tháng sử dụng với liều lượng 2 giọt cho mỗi 100L (27 US Gal) nước 3 lần / tuần."},{"id":"sp-55207559237","shopeeId":"55207559237","sku":"","order":2,"name":"BOX ĐỰNG BỘ TEST HANNA ĐA LƯỢNG TIỆN LỢI - HỘP ĐỰNG TEST HANNA NO3, PO4","brand":"HANNA DIY","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":224000,"maxPrice":224000,"stock":40,"variants":[{"id":"335673159648","name":"Vàng","sku":"in3dhanna","price":224000,"stock":10},{"id":"335673159647","name":"Xanh","sku":"in3dhanna","price":224000,"stock":10},{"id":"335673159645","name":"Đen","sku":"in3dhanna","price":224000,"stock":10},{"id":"335673159646","name":"Đỏ","sku":"in3dhanna","price":224000,"stock":10}],"image":"assets/shopee/55207559237.webp","shopeeUrl":"https://shopee.vn/product/31849504/55207559237","specs":["4 phân loại","Kho: 40"],"description":"👑 TÊN SẢN PHẨM: BOX ĐỰNG BỘ TEST HANNA ĐA LƯỢNG TIỆN LỢI - HỘP ĐỰNG TEST HANNA NO3, PO4\n👑 ĐẶC ĐIỂM:\n👉 Chất liệu: Nhựa PETG bền, thân thiện với môi trường\n👉 Công nghệ: In 3D chính xác, độ hoàn thiện cao\n👉 Đựng tiện lợi bộ test Hanna 2 chất NO3, PO4\n👉 Dễ tháo lắp, dễ vệ sinh, có thể tái sử dụng lâu dài"},{"id":"sp-54752310482","shopeeId":"54752310482","sku":"hanna772","order":3,"name":"Thuốc thử hanna 772/755 diy - Hanna 772-25 - Hanna 755-25","brand":"HANNA DIY","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":493000,"maxPrice":493000,"stock":7,"variants":[{"id":"297211997743","name":"Mặc định","sku":"hanna772","price":493000,"stock":7}],"image":"assets/shopee/54752310482.webp","shopeeUrl":"https://shopee.vn/product/31849504/54752310482","specs":["Kho: 7","SKU: hanna772"],"description":"👑 TÊN SẢN PHẨM: Thuốc thử Hanna 772 diy - Thuốc thử Hanna 755 diy\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thuốc test thay thế thuốc chính háng Hanna 772/755\n👉 Bộ thuốc gồm 1 lọ dung dịch\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Các bước sử dụng như dùng hoá chất hãng\n👉 Bơm 1ml thuốc thử vào cuvet > lắc đều cuvet\n👉 Cho vào máy Hanna đọc thông số\n👉 Một bộ có thể dùng đến 60 lần test. Tiết kiệm tới 70% so với thuốc hãng."},{"id":"sp-54606399281","shopeeId":"54606399281","sku":"","order":4,"name":"IOD TROPIC - BỔ SUNG IOD CHO BỂ CÁ CẢNH BIỂN 50ML-TROPIC MARIN","brand":"TROPIC MARIN","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":169000,"maxPrice":775000,"stock":10,"variants":[{"id":"445578119853","name":"Chiết lẻ 10ml","sku":"iodtropic10","price":169000,"stock":8},{"id":"445578119852","name":"Nguyên seal 50ml","sku":"iodtropic50","price":775000,"stock":2}],"image":"assets/shopee/54606399281.webp","shopeeUrl":"https://shopee.vn/product/31849504/54606399281","specs":["2 phân loại","50ML","Kho: 10"],"description":"👑 TÊN SẢN PHẨM: IOD TROPIC\n👑 ĐẶC ĐIỂM:\n👉 Giải pháp cung cấp Lugol (nước I-ốt) cho bể cá biển\n👉 Nguyên tố vi lượng quan trọng đối với sinh vật và các loài không xương sống\n👉 Cải thiện sự thích nghi với ánh sáng và màu sắc của anthozoa, đặc biệt là san hô cứng\n👉 Thích hợp cho một bể cá nuôi cá biển, san hô mềm, LPS, SPS, thức ăn lọc khác hoặc động vật giáp xác\n👉 Cần thiết cho việc làm cứng vỏ chitinous của lớp giáp xác\n👑 THÀNH PHẦN\n👉 Chứa kali và Iod\n👉 Liều lượng và sử dụng\n👉 Cho một giọt/200L ngày một lần.\n👑 LƯU Ý: Liều lượng có thể tăng lên nếu mất độ cá trong bế nhiều, không được vượt quá liều lượng 1 giọt /100L nước để tránh gây hại đến sinh vật"},{"id":"sp-54507361875","shopeeId":"54507361875","sku":"","order":5,"name":"Giá Treo Đế Frag San Hô In 3D  – Hít kính Kính 5–15mm – Không Cần Keo – Phụ Kiện Bể Cá Biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":38000,"maxPrice":167000,"stock":80,"variants":[{"id":"430655351703","name":"Frag đơn,Vàng","sku":"frag3ddon","price":38000,"stock":10},{"id":"430655351702","name":"Frag đơn,Xanh","sku":"frag3ddon","price":38000,"stock":10},{"id":"430655351700","name":"Frag đơn,Đen","sku":"frag3ddon","price":38000,"stock":10},{"id":"430655351701","name":"Frag đơn,Đỏ","sku":"frag3ddon","price":38000,"stock":10},{"id":"430655351707","name":"Giá frag 1 tầng,Vàng","sku":"frag3d1tang","price":167000,"stock":10},{"id":"430655351706","name":"Giá frag 1 tầng,Xanh","sku":"frag3d1tang","price":167000,"stock":10},{"id":"430655351704","name":"Giá frag 1 tầng,Đen","sku":"frag3d1tang","price":167000,"stock":10},{"id":"430655351705","name":"Giá frag 1 tầng,Đỏ","sku":"frag3d1tang","price":167000,"stock":10}],"image":"assets/shopee/54507361875.webp","shopeeUrl":"https://shopee.vn/product/31849504/54507361875","specs":["8 phân loại","15mm","Kho: 80"],"description":"👑 TÊN SẢN PHẨM: GIÁ TREO FRAG IN 3D 3 TẦNG\n👑 ĐẶC ĐIỂM:\n👉 Chất liệu: Nhựa PLA PLUS/PETG bền, thân thiện với môi trường\n👉 Công nghệ: In 3D chính xác, độ hoàn thiện cao\n👉 Kích thước khe treo: Gắn được vách kính dày từ 5mm đến 15mm\n👉 Số tầng: 3 tầng\n👉 Giữ chắc frag: Có gờ chặn chống trượt, không cần gắn keo\n👉 Gắn chắc chắn vào nhiều loại kính (5–15 ly), không làm xước kính\n👉 Dễ tháo lắp, dễ vệ sinh, có thể tái sử dụng lâu dài\n👉 Treo frag gần mặt nước – tăng hiệu quả chiếu sáng và dòng chảy\n👉 Tiết kiệm diện tích bể, giải pháp tối ưu khi đá sống bị đầy\n👉 Phù hợp với frag mềm, LPS, SPS, zoa, mushroom..."},{"id":"sp-54453025433","shopeeId":"54453025433","sku":"","order":6,"name":"Đế frag di chuyển san hô siêu hít tiện lợi - Đế frag Sps hít chống xoay, chống rơi - Đế frag thông minh sps","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":16000,"maxPrice":25900,"stock":1110,"variants":[{"id":"395291123161","name":"Bộ chống rơi 23mm","sku":"fragchongrơi23","price":16000,"stock":570},{"id":"395291123162","name":"Bộ chống rơi 30mm","sku":"fragchongroi30","price":19000,"stock":340},{"id":"446783769903","name":"Bộ chống rơi 40mm","sku":"fragchongroi40","price":25900,"stock":200}],"image":"assets/shopee/54453025433.webp","shopeeUrl":"https://shopee.vn/product/31849504/54453025433","specs":["3 phân loại","Kho: 1110"],"description":"👑 TÊN SẢN PHẨM: Bộ đế frag san hô chữ T chống rơi thông minh -Bộ đế frag san hô chữ T siêu hít thông minh\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu bằng sứ nung dễ thấm nước, không bị vỡ vụn.\n👉 Có thể dễ dàng di chuyển, chống xoay.\n👉 Không gây hại cho bể và san hô.\n👉 Sử dụng được với tất cả san hô."},{"id":"sp-54151919561","shopeeId":"54151919561","sku":"wwcthucan","order":7,"name":"WWC - Thức ăn tăng màu cho cá biển - Astaxanthin và các sắc tố","brand":"WWC","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":167000,"maxPrice":167000,"stock":2,"variants":[{"id":"415189107859","name":"Mặc định","sku":"wwcthucan","price":167000,"stock":2}],"image":"assets/shopee/54151919561.webp","shopeeUrl":"https://shopee.vn/product/31849504/54151919561","specs":["Kho: 2","SKU: wwcthucan"],"description":"👑 TÊN SẢN PHẨM: Thức ăn tăng màu cho cá biển - Astaxanthin và các sắc tố\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thức ăn cho bể cá nước mặn giúp tăng màu sắc cho cá biển.\n👉 Làm tăng NO3, PO4 không đáng kể.\n👑 HƯỚNG DẪN SỬ DỤNG\n👉 Cho ăn mỗi ngày 1-2 thìa tuỳ theo lượng cá trong bể\n👉 Bảo quản nơi khô ráo."},{"id":"sp-53851938328","shopeeId":"53851938328","sku":"creatreefvisinh","order":8,"name":"CREAT REEF - Vi sinh 2 trong 1 cho bể nước mặn - Vi sinh Nitrat hoá","brand":"CREAT REEF","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":167000,"maxPrice":167000,"stock":5,"variants":[{"id":"355189026671","name":"Mặc định","sku":"creatreefvisinh","price":167000,"stock":5}],"image":"assets/shopee/53851938328.webp","shopeeUrl":"https://shopee.vn/product/31849504/53851938328","specs":["Kho: 5","SKU: creatreefvisin"],"description":"👑 TÊN SẢN PHẨM: Vi sinh 2 trong 1 cho bể nước mặn - Vi sinh Nitrat hoá\n👑 MÔ TẢ SẢN PHẨM:\n👉 Giúp phục hồi và cân bằng hệ vi sinh cho bể nước mặn\n👉 Chứ 42 loại vi sinh có lợi, mô phỏng moi trường tự nhiên 1 cách hoàn hảo\n👉 Đây là một cộng đồng vi sinh Nitrat hoá đặc hiệu với nước biển, được hoạt hoá ở cấp độ phòng thì nghiệm.\n👉 Giúp phân giải nhanh các hợp chất hữu cơ NO3, PO4\n👉 Hỗ trợ xử lý Cyano, rêu tảo, các loại vi khuẩn bất lợi cho bể san hô và phục hồi san hô lột.\n👑 HƯỚNG DẪN SỬ DỤNG\n👉 Mở nắp, ấn để trộn đều 2 hoạt chất, lắc đều trước khi cho vào bể.\n👉 Mỗi lọ 10ml dùng cho 1000l nước bể.\n👉 Bảo quản nhiệt độ từ 3-5 độ sau khi mở nắp."},{"id":"sp-53850228230","shopeeId":"53850228230","sku":"","order":9,"name":"(Chính Hãng) vi sinh biodigest , thức ăn vi sinh bioptim cho bể cá","brand":"PRODIBIO","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":42000,"maxPrice":191000,"stock":17,"variants":[{"id":"340020800022","name":"1 ống biodigest","sku":"biodigest1","price":42000,"stock":10},{"id":"340020800024","name":"1 ống biotim","sku":"biotim1","price":42000,"stock":5},{"id":"340020800023","name":"5 ống biodigest","sku":"biodigest5","price":191000,"stock":2},{"id":"340020800025","name":"5 ống biotim","sku":"biotim5","price":191000,"stock":0}],"image":"assets/shopee/53850228230.webp","shopeeUrl":"https://shopee.vn/product/31849504/53850228230","specs":["4 phân loại","Kho: 17"],"description":"👑 TÊN SẢN PHẨM: Vi sinh bổ sung cho bể cá cảnh Biodigest\n👑 MÔ TẢ SẢN PHẨM:\n👉 Lợi ích của vi sinh:\nVi sinh bổ sung cho bể cá cảnh Biodigest. Các vi sinh có ích đóng vai trò then chốt trong việc sử lý chất thải trong bể cá cảnh. Toàn bộ quá trình lọc vi sinh phụ thuộc vào hiệu quả hoạt động của các vi sinh có lợi này. Vi sinh giúp chuyển hoá các chất có hại như ammoniac; nitrite thành nitrate (là một chất gần như vô hại với cá cảnh, san hô và cây thuỷ sinh nếu ở nồng độ thấp)."},{"id":"sp-49653039188","shopeeId":"49653039188","sku":"thanredsea","order":10,"name":"(NGUYÊN SEAL) REDSEA THAN HOẠT TÍNH REEF-SPEC CARBON - REDSEA - THAN LỌC CHẤT ĐỘC BỂ NƯỚC MẶN","brand":"RED SEA","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":448000,"maxPrice":1235000,"stock":17,"variants":[{"id":"297251416774","name":"Hộp 500ml","sku":"thanredsea250g","price":448000,"stock":0},{"id":"297251416775","name":"Hộp 1000ml","sku":"thanredsea500g","price":785000,"stock":11},{"id":"297251416776","name":"Hộp 2000ml","sku":"thanredsea1000g","price":1235000,"stock":6}],"image":"assets/shopee/49653039188.webp","shopeeUrl":"https://shopee.vn/product/31849504/49653039188","specs":["3 phân loại","Kho: 17","SKU: thanredsea"],"description":"👑 TÊN SẢN PHẨM: THAN HOẠT TÍNH REEF- SPEC CARBON REDSEA\n👑 ĐỂ LOẠI BỎ CÁC CHẤT Ô NHIỄM VÀ MÀU VÀNG TRONG NƯỚC:\n👉Liều lượng khuyến nghị của REEF-SPEC Carbon là khoảng 50 gr (100 ml) trên 200 L nước trong khoảng thời gian 1-2 tháng đối với một bể cá rạn san hô được thả vừa phải.\n👑 ĐỂ SỬ DỤNG SAU KHI DÙNG THUỐC CHỮA BỆNH:\n👉Liều lượng khuyến nghị của REEF-SPEC Carbon của Red Sea để hấp thụ dư lượng thuốc là khoảng 100 gr (200 ml) trên 200 L trong khoảng thời gian một tuần.\n👑ĐẶC ĐIỂM:\n👉Loại bỏ nhanh chóng các chất ô nhiễm hữu cơ\n👉Tổng dung lượng hấp thụ cao\n👉Lượng thải PO4 cực kì thấp\n👉Thích hợp cho cả hồ nước ngọt và nước mặn\n👑HƯỚNG DẪN SỬ DỤNG:\n👉Hoạt động hấp phụ của Carbon phụ thuộc vào sự tiếp xúc giữa Carbon với nước, do đó dòng nước vừa phải sẽ làm tăng hiệu quả.\n👉Dòng nước chảy mạnh sẽ làm giảm thời gian tiếp xúc và cản trở quá trình kết dính của các phân tử hữu cơ với Carbon.\n👉Dòng nước chảy mạnh cũng có thể làm cho các hạt mài vào nhau, giải phóng vật liệu Carbon vào nước.\n👉Rửa sạch dưới vòi nước trước khi sử dụng\n👉Do không khí bị mắc kẹt trong các lỗ rỗng nên Carbon sẽ nổi lên, do đó nên ngâm Carbon trong nước RO cho đến khi thoát hết không khí ra ngoài.\n👉Đặt Carbon ở vị trí có lưu lượng nước từ 1000-1500 l/h với mỗi 50 gr carbon."},{"id":"sp-49600260155","shopeeId":"49600260155","sku":"","order":11,"name":"KORALLEN-ZUCHT  ZEObak, ZEOZym","brand":"KORALLEN-ZUCHT","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":253000,"maxPrice":663000,"stock":7,"variants":[{"id":"267095166851","name":"Zeozym chiết 25gram","sku":"zeozym25","price":253000,"stock":3},{"id":"320021537707","name":"Zeobak chiết 10ml","sku":"zeobak10","price":506000,"stock":4},{"id":"321581459421","name":"Zeobak seal 10ml","sku":"zeobak10seal","price":663000,"stock":0}],"image":"assets/shopee/49600260155.webp","shopeeUrl":"https://shopee.vn/product/31849504/49600260155","specs":["3 phân loại","Kho: 7"],"description":"👑 TÊN SẢN PHẨM: KORALLEN-ZUCHT ZEOBAK - KORALLEN ZUCHT ZEOZYM\n👑 MÔ TẢ SẢN PHẨM:\nKORALLEN-ZUCHT ZEOBAK\n👉 ZEObak là giải pháp hỗ trợ vô cùng hữu hiệu trong việc đảm bảo sự khỏe manh, cân bằng và hiệu quả cho những vi khuẩn có lợi trong bể.\n👉 ZEObak được sử dụng kết hợp với ZEOfood và ZEOstart để tạo ra các sinh vật phù du giúp san hô được hấp thụ tốt hơn\n👉 Tạo thành chuỗi vi sinh khử những chất có hại cho sinh vật.\n👉 Sử dụng kết hợp ZEObak và ZEOfood giúp màu của san hô đẹp và rực rỡ hơn ngay khi sử dụng.\n👉 Sử dụng trực tiếp vào nước với liều lượng 1 giọt/100L nước.\n👉 Sử dụng 1 hoặc 2 lần mỗi tuần, tùy vào thể tích bể cá.\n👉 Nếu có thể khi sử dụng ZEObak nên tắt máy Skimmer trong thời gian ngắn\nKORALLEN ZUCHT ZEOZYM\n👉 ZEOzym kích thích sinh học làm tăng sự trao đổi chất của vi sinh, vi khuẩn có lợi và khuếch đại tác dụng của ZEObak và BioMate. Giúp kiểm soát tảo nhờn (Cyanobacteria) về mặt sinh học. ZEOym cũng sẽ tăng cường hiệu suất skimmer của protein và loại bỏ các chất độc hại. Từ đó giúp cải thiện chất lượng môi trường bể của bạn và giúp san hô tăng trưởng khỏe mạnh\n👉 Hòa tan 1 muống cafe cho sẵn KZ ZEOzym 250g cho mỗi 1000L ( 270 US Gal) riêng với khoảng 0.5L nước trong bể. Để trong 6-8 tiếng sau đó sử dụng trực tiếp vào bể"},{"id":"sp-48050866977","shopeeId":"48050866977","sku":"","order":12,"name":"( Chiết lẻ 1kg) Muối cho bể cá biển, bể san hô Blue Treasure SPS Sea Salt","brand":"BLUE TREASURE","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":90000,"maxPrice":100000,"stock":0,"variants":[{"id":"385075658728","name":"Fish Sea Salt","sku":"BlueTreasurefish1kg","price":90000,"stock":0},{"id":"385075658727","name":"LPS Sea Salt","sku":"BlueTreasureLPS1kg","price":95000,"stock":0},{"id":"385075658726","name":"SPS Sea Salt","sku":"BlueTreasureSPS1kg","price":100000,"stock":0}],"image":"assets/shopee/48050866977.webp","shopeeUrl":"https://shopee.vn/product/31849504/48050866977","specs":["3 phân loại","1kg","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Muối cho bể cá biển, bể san hô Blue Treasure SPS Sea Salt (Túi 6,67kg, 3.35kg nguyên seal ) - Muối bể nước mặn\n👑 MÔ TẢ SẢN PHẨM:\n👉 👉 👉 Tuỳ chọn theo phân loại\n👉 SPS sea salt: muối nuôi san hô cứng\n👉 LPS sea salt: muối nuôi san hô mềm\n👉 fish sea salt: muối nuôi cá\n👉 Công thức mới của muối biển Blue Treasure SPS là kết quả của nhiều năm nghiên cứu về nhu cầu của san hô trong bể cá rạn san hô và sự phát triển, nuôi dưỡng của các sinh vật biển khác trên khắp thế giới. Đây là sản phẩm lý tưởng cho bể cá nước mặn.\n👉 Công thức mới của muối biển Blue Treasure SPS được phát triển đặc biệt cho sự sinh trưởng và nuôi dưỡng của SPS, công thức mới này có hàm lượng canxi, magie, strontium và các nguyên tố vi lượng thiết yếu khác của nước biển tự nhiên theo yêu cầu .\n👉 Ngoài ra, nó còn bổ sung thêm Ca, Mg, K và các khoáng chất vi lượng khác để duy trì đủ các yếu tố cần thiết để tồn tại và giúp SPS phát triển.\n👉 Nó được sản xuất bằng quy trình sản xuất cực kỳ nghiêm ngặt theo yêu cầu ISO 9001: 2008.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Dùng 1kg muối biển Blue Treasure SPS hòa với 28,5 lít nước khử ion cho đến khi muối tan hoàn toàn hoặc lấy 35 gram muối biển SPS hòa tan trong 1 lít nước khử ion để tạo thành nước biển.\n👉 Ở nhiệt độ 23-25C/73-77F, trọng lượng riêng của nước muối phải nằm trong khoảng từ 1,024 đến 1,026.\n👉 Không giống như các loại muối công nghiệp hóa hơi khác, natri clorua của Blue Treasure Salt được tinh chế từ nước muối ngầm tinh khiết, không bị ô nhiễm."},{"id":"sp-46757387126","shopeeId":"46757387126","sku":"","order":13,"name":"BOX ĐỰNG BỘ TEST SALIFERT ĐA LƯỢNG TIỆN LỢI - HỘP ĐỰNG TEST KH, CA, MG","brand":"SALIFERT","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":224000,"maxPrice":224000,"stock":39,"variants":[{"id":"350655492542","name":"Vàng","sku":"in3dsalifert","price":224000,"stock":10},{"id":"350655492541","name":"Xanh","sku":"in3dsalifert","price":224000,"stock":10},{"id":"350655492539","name":"Đen","sku":"in3dsalifert","price":224000,"stock":9},{"id":"350655492540","name":"Đỏ","sku":"in3dsalifert","price":224000,"stock":10}],"image":"assets/shopee/46757387126.webp","shopeeUrl":"https://shopee.vn/product/31849504/46757387126","specs":["4 phân loại","Kho: 39"],"description":"👑 TÊN SẢN PHẨM: BOX ĐỰNG BỘ TEST SALIFERT ĐA LƯỢNG TIỆN LỢI - HỘP ĐỰNG TEST KH, CA, MG\n👑 ĐẶC ĐIỂM:\n👉 Chất liệu: Nhựa PETG bền, thân thiện với môi trường\n👉 Công nghệ: In 3D chính xác, độ hoàn thiện cao\n👉 Đựng tiện lợi bộ test 3 chất KH, CA, MG\n👉 Dễ tháo lắp, dễ vệ sinh, có thể tái sử dụng lâu dài"},{"id":"sp-46357391291","shopeeId":"46357391291","sku":"frag3d3tang","order":14,"name":"Giá Treo Đế Frag San Hô In 3D 3 tầng – Treo Kính 5–15mm – Không Cần Keo – Phụ Kiện Bể Cá Biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":281000,"maxPrice":281000,"stock":9,"variants":[{"id":"188814953514","name":"Mặc định","sku":"frag3d3tang","price":281000,"stock":9}],"image":"assets/shopee/46357391291.webp","shopeeUrl":"https://shopee.vn/product/31849504/46357391291","specs":["15mm","Kho: 9","SKU: frag3d3tang"],"description":"👑 TÊN SẢN PHẨM: GIÁ TREO FRAG IN 3D 3 TẦNG\n👑 ĐẶC ĐIỂM:\n👉 Chất liệu: Nhựa PLA PLUS/PETG bền, thân thiện với môi trường\n👉 Công nghệ: In 3D chính xác, độ hoàn thiện cao\n👉 Kích thước khe treo: Gắn được vách kính dày từ 5mm đến 15mm\n👉 Số tầng: 3 tầng\n👉 Giữ chắc frag: Có gờ chặn chống trượt, không cần gắn keo\n👉 Gắn chắc chắn vào nhiều loại kính (5–15 ly), không làm xước kính\n👉 Dễ tháo lắp, dễ vệ sinh, có thể tái sử dụng lâu dài\n👉 Treo frag gần mặt nước – tăng hiệu quả chiếu sáng và dòng chảy\n👉 Tiết kiệm diện tích bể, giải pháp tối ưu khi đá sống bị đầy\n👉 Phù hợp với frag mềm, LPS, SPS, zoa, mushroom..."},{"id":"sp-45900247940","shopeeId":"45900247940","sku":"","order":15,"name":"Muối cho bể cá biển, bể san hô Blue Treasure SPS Sea Salt (Túi 6,67kg, 3.35kg nguyên seal )","brand":"BLUE TREASURE","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":336000,"maxPrice":617000,"stock":58,"variants":[{"id":"292094487538","name":"LPS (túi 3,35kg)","sku":"BlueTreasureLPS3.35","price":336000,"stock":0},{"id":"292094487539","name":"Fish (túi 6,67kg)","sku":"BlueTreasurefish","price":561000,"stock":0},{"id":"292094487537","name":"LPS (túi 6,67kg)","sku":"BlueTreasureLPS","price":583000,"stock":0},{"id":"292094487536","name":"SPS (túi 6,67kg)","sku":"BlueTreasureSPS","price":617000,"stock":58}],"image":"assets/shopee/45900247940.webp","shopeeUrl":"https://shopee.vn/product/31849504/45900247940","specs":["4 phân loại","6,67kg","Kho: 58"],"description":"👑 TÊN SẢN PHẨM: Muối cho bể cá biển, bể san hô Blue Treasure SPS Sea Salt (Túi 6,67kg, 3.35kg nguyên seal ) - Muối bể nước mặn\n👑 MÔ TẢ SẢN PHẨM:\n👉 👉 👉 Tuỳ chọn theo phân loại\n👉 SPS sea salt: muối nuôi san hô cứng\n👉 LPS sea salt: muối nuôi san hô mềm\n👉 fish sea salt: muối nuôi cá\n👉 Công thức mới của muối biển Blue Treasure SPS là kết quả của nhiều năm nghiên cứu về nhu cầu của san hô trong bể cá rạn san hô và sự phát triển, nuôi dưỡng của các sinh vật biển khác trên khắp thế giới. Đây là sản phẩm lý tưởng cho bể cá nước mặn.\n👉 Công thức mới của muối biển Blue Treasure SPS được phát triển đặc biệt cho sự sinh trưởng và nuôi dưỡng của SPS, công thức mới này có hàm lượng canxi, magie, strontium và các nguyên tố vi lượng thiết yếu khác của nước biển tự nhiên theo yêu cầu .\n👉 Ngoài ra, nó còn bổ sung thêm Ca, Mg, K và các khoáng chất vi lượng khác để duy trì đủ các yếu tố cần thiết để tồn tại và giúp SPS phát triển.\n👉 Nó được sản xuất bằng quy trình sản xuất cực kỳ nghiêm ngặt theo yêu cầu ISO 9001: 2008.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Dùng 1kg muối biển Blue Treasure SPS hòa với 28,5 lít nước khử ion cho đến khi muối tan hoàn toàn hoặc lấy 35 gram muối biển SPS hòa tan trong 1 lít nước khử ion để tạo thành nước biển.\n👉 Ở nhiệt độ 23-25C/73-77F, trọng lượng riêng của nước muối phải nằm trong khoảng từ 1,024 đến 1,026.\n👉 Không giống như các loại muối công nghiệp hóa hơi khác, natri clorua của Blue Treasure Salt được tinh chế từ nước muối ngầm tinh khiết, không bị ô nhiễm."},{"id":"sp-44369301317","shopeeId":"44369301317","sku":"","order":16,"name":"Dung dịch Dip san hô Coral Dip – Coral Rx 29ml","brand":"CORAL RX","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":179000,"maxPrice":707000,"stock":11,"variants":[{"id":"261582038407","name":"Chai chiết 5ml","sku":"coralrxdip5ml","price":179000,"stock":5},{"id":"261582038406","name":"Nguyên seal 29ml","sku":"coralrxdip29ml","price":707000,"stock":6}],"image":"assets/shopee/44369301317.webp","shopeeUrl":"https://shopee.vn/product/31849504/44369301317","specs":["2 phân loại","29ml","Kho: 11"],"description":"👑 TÊN SẢN PHẨM: Dung dịch dip san hô Coral Dip – Coral Rx 29ml\n👑 MÔ TẢ SẢN PHẨM:\n👉 Dung dịch dip san hô Coral Dip – Coral Rx là sản phẩm chuyên dụng dùng để dip san hô mới trước khi cho vào hồ cá cảnh biển.\n👉 Cách dùng: pha 30 giọt cho 4L nước trong hồ cá, mix cho hỗn hợp được hòa tan đều vào nhau.\n👉 Nhúng san hô vào hỗn hợp dung dịch từ 5 – 10 phút, sau đó lấy ra và rửa lại bằng nước trong hồ cá.\n👉 Đóng gói: Chai chiết 5ml hoặc nguyên Seal 29ml\n👑 LƯU Ý:\n👉 Nên sử dụng các sản phẩm dip trước khi cho san hô vào bể để loại bỏ các loại sâu kí sinh trên san hô."},{"id":"sp-44362320284","shopeeId":"44362320284","sku":"thuocdoman","order":17,"name":"Thước đo độ mặn Resun SWH-01 -dụng cụ đo mặn hồ cá biển - chuyên dùng cho bể hải sản","brand":"RESUN","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":123000,"maxPrice":123000,"stock":50,"variants":[{"id":"266030477970","name":"Mặc định","sku":"thuocdoman","price":123000,"stock":50}],"image":"assets/shopee/44362320284.webp","shopeeUrl":"https://shopee.vn/product/31849504/44362320284","specs":["Kho: 50","SKU: thuocdoman"],"description":"👑 TÊN SẢN PHẨM: THƯỚC ĐO ĐỘ MẶN REDSUN SWH-01\n👑 MÔ TẢ SẢN PHẨM:\n👉 Nhúng chìm thước vào trong bể, hoặc đổ đầy nước vào thước đo rồi đọc chỉ số\n👉 Độ mặn được định nghĩa là lượng muối được hòa tan trong nước biển. Ở đây, ‰ hay ppt (phần nghìn) không phải là đơn vị đo của độ muối, đó chỉ là kí hiệu để biểu diễn đơn vị đo nồng độ (g/kg) của các muối hòa tan trong nước biển.\n👉 Tỉ trọng được định nghĩa là tỉ số giữa tỉ trọng của dung dịch (tại nhiệt độ nhất định) trên tỉ trọng của nước tinh khiết ( tại nhiệt độ nhất định)\n👑 Bảng đo độ mặn của nước:\n👉Nước ngọt: 0.01-0.5 ppt (các sông hồ, hồ chứa)\n👉Nước ngọt nhạt: 0.01-0.2 ppt\n👉Nước ngọt lợ: 0.2-0.5 ppt\n👉Nước lợ: 0.5-30ppt (các hồ, biển nội địa, cửa sông)\n👉Nước lợ nhạt: 0.5-4 ppt -Nước lợ vừa: 4-18 ppt\n👉Nước lợ mặn: 18-30 ppt\n👉Nước mặn: trên 30 ppt -Nước biển: 30-40 ppt (Đại dương, biển hở, biển nội địa, vịnh vũng, cửa sông)\n👉Nước quá mặn: 40-300 ppt (một số hồ vịnh vũng)"},{"id":"sp-44262307176","shopeeId":"44262307176","sku":"","order":18,"name":"Tinh dầu tỏi Garlic Guard - tinh dầu tỏi cao cấp chuyên dụng cho cá cảnh nước mặn","brand":"SEACHEM","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":111000,"maxPrice":212000,"stock":0,"variants":[{"id":"258726592454","name":"5ml chiết lẻ","sku":"GarlicGuard5","price":111000,"stock":0},{"id":"258726592453","name":"10ml nguyên seal","sku":"GarlicGuard10","price":212000,"stock":0}],"image":"assets/shopee/44262307176.webp","shopeeUrl":"https://shopee.vn/product/31849504/44262307176","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Tinh dầu tỏi Garlic Guard\n👑 MÔ TẢ SẢN PHẨM\n👉 Garlic Guard là một chất bổ sung chuyên biệt dựa trên chiết suất tỏi, Nó chứa Vitamin, Omega-3, dầu cá và kháng sinh tự nhiên, thành phần của nó có lợi cho hệ thống miễn dịch, tăng sức đề kháng và có đặc tính kháng khuẩn, kháng virus và kháng nấm. Omega-3 phong phú của nó có tác động tích cực đến hệ thần kinh và chức năn tim của cá. arlic Guard tăng cường hệ thống miễn dịch của cá chống lại virus và ký sinh trùng. Rất khuyến khích sử dụng trong quá trình điều trị và cách ly\n👉 Hướng dẫn sử dụng: lắc trước khi sử dụng và ngâm thức ăn trong Garlic Guardđể ngăn ngừa và kiểm soát ký sinh trùng hiệu quả hơn, cho ăn cám ngâm tinh dầu tỏi 1 đến 2 lần mỗi tuần.\n👑 ĐÓNG GÓI:\n👉 Chai 10ml nguyên seal\n👉 Chai 5ml chiết lẻ."},{"id":"sp-43801251670","shopeeId":"43801251670","sku":"","order":19,"name":"BO Amino Mix - Thức ăn bổ sung Vitamin, Acid Amin cho san hô - Thức ăn san hô sps, lps","brand":"BO AQUARIUM","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":67000,"maxPrice":280000,"stock":26,"variants":[{"id":"280100949424","name":"Lọ 10ml (dùng thử)","sku":"boamino10ml","price":67000,"stock":8},{"id":"280100949425","name":"Lọ 30ml","sku":"boamino30ml","price":167000,"stock":8},{"id":"280100949426","name":"Lọ 50ml","sku":"boamino50ml","price":280000,"stock":10}],"image":"assets/shopee/43801251670.webp","shopeeUrl":"https://shopee.vn/product/31849504/43801251670","specs":["3 phân loại","Kho: 26"],"description":"👑 TÊN SẢN PHẨM: BO Amino Mix\n👑 MÔ TẢ SẢN PHẨM:\n👉 BO Amino Mix là sản phẩm chứa Vitamin và Acid Amin cho san hô.\n👉 Sản phẩm bao gồm các thành phần: vitamin A, D3, B1, B2, PP, B5, B6, B12, L-Lysine, DL-Methionine, L-Valine, L-Leucine, L-Isoleucine, L-Phenylalanine, L-Tryptophan.\n👉 Nó thúc đẩy sự trao đổi chất, giúp tăng trưởng sự phát triển cho san hô.\n👉 Amino axit trong bể rất dễ dàng bị loại bỏ bởi việc vệ sinh bể bởi vậy bổ sung Amino axit trong bể là một việc cần thiết\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 1 giọt sử dụng cho 100l nước, sử dụng 2 ngày / lần. Tắt skimmer khi sử dụng.\n👉 Tuy nhiên, mỗi bể sẽ có cách hấp thụ chất dinh dưỡng khác nhau. Bạn nên sử dụng ½ (hoặc ¼) liều lượng trong vài ngày để thử được phản ứng sản phẩm, của sinh vật trong bể rồi tăng liều lượng dần theo quy định.\n👉 Nên sử dụng vào ban đêm, bởi lúc đó các xúc tu của san hô nở to nhất, dễ dàng hấp thu các dưỡng chất nhất.\n👑 LƯU Ý: BẢO QUẢN TỦ MÁT KHI NHẬN ĐƯỢC HÀNG."},{"id":"sp-43051619242","shopeeId":"43051619242","sku":"","order":20,"name":"Nút Hít Kính 5 li | Nút Hít Giữ Ống Oxy, CO2, ống Dosing - Dây sủi Oxy, CO2 - Đầu sủi Oxy (Hàng Loại 1)","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":11000,"maxPrice":17000,"stock":76,"variants":[{"id":"285132933366","name":"Hít kính","sku":"hitkinh","price":11000,"stock":4},{"id":"285132933368","name":"Đầu sủi vuông 1,5cm","sku":"dausuivuong","price":11000,"stock":30},{"id":"285132933367","name":"Dây sủi 2m","sku":"sui1m","price":17000,"stock":42}],"image":"assets/shopee/43051619242.webp","shopeeUrl":"https://shopee.vn/product/31849504/43051619242","specs":["3 phân loại","Kho: 76"],"description":"👑 TÊN SẢN PHẨM: Nút Hít Kính 5 li | Nút Hít Giữ Ống Oxy, CO2, ống Dosing - Kẹp Giữ Cốc Sủi Oxy, Sủi CO2 Thủy Sinh (Hàng Loại 1)\n👑 MÔ TẢ SẢN PHẨM\n👉 Chất Liệu: Nhựa dẻo trong suốt\n👉 Kích thước: 5mm\n👉 Công dụng:\n- Dùng cố định ống oxy, CO2, ống Dosing vào thành hồ;\n- Kẹp giữ/cố định các loại cốc sủi vào thành hồ."},{"id":"sp-42414752232","shopeeId":"42414752232","sku":"","order":21,"name":"Bóng đèn UV thay thế cho đèn UV Atman 18W, 36W","brand":"ATMAN","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":224000,"maxPrice":280000,"stock":0,"variants":[{"id":"276220697685","name":"Bóng 18W","sku":"bonguv18w","price":224000,"stock":0},{"id":"281220697283","name":"Bóng 36W","sku":"bonguv36w","price":280000,"stock":0}],"image":"assets/shopee/42414752232.webp","shopeeUrl":"https://shopee.vn/product/31849504/42414752232","specs":["2 phân loại","18W","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Bóng đèn UV thay thế cho đèn UV Atman 18W, 36W\n👑 MÔ TẢ SẢN PHẨM:\n👉 Bóng đèn UV thay thế cho đèn UV Atman 18W, 36W được làm từ thủy tinh thạch anh cao cấp giúp tiêu thụ điện năng thấp và khả năng chiếu sáng khử trùng hoàn hảo hơn. Bóng đèn UV thay thế này được sử dụng để thay thế cho các bóng đèn UV atman sau 1 thời gian sử dụng ( quá 8000h hoặc quá 1 năm sử dụng )\n👑 THÔNG SỐ KỸ THUẬT:\n👉 Bóng đèn UV thay thế cho đèn UV Atman 11W,18W, 36W\n👉 Chất liệu: thủy tinh thạch anh.\n👉 Tuổi thọ: ~ 8000 giờ.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Trước khi thay bóng đèn mới, cần kiểm tra chấn lưu và tắc te (nếu có) xem có hoạt động tốt hay không để tránh làm cháy bóng.\n👉 Lắp đặt hoàn thiện hệ thống UV, sau đó tiến hành mở điện và quan sát ánh sáng một cách gián tiếp để kiểm tra bóng đèn.\n👑 LƯU Ý:\n👉 Không nhìn trực tiếp vào ánh sáng của đèn UV.\n👉 Bóng đèn thay thế dùng được cho các bộ đèn UV Atman gắn ngoài\n#phukienthuysinh #thuysinh #cacanh #tepcanh #bancan #cabien #aquarium #terrarium #marine #pond #bonguv #bongdenuv #bonguvthaythe #bonguv5w #bonguv9w #bonguv11w #bonguv18w ##bonguv36w #bonguv55w #uvthaythe #denuvthaythe"},{"id":"sp-41882392754","shopeeId":"41882392754","sku":"","order":22,"name":"Muối biển Colorful Pro-Reef Sea thùng GIẤY 20kg - túi 6.7kg","brand":"COLORFUL","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":225000,"maxPrice":652000,"stock":38,"variants":[{"id":"396177498165","name":"2kg chiết lẻ","sku":"proreefsea2kg","price":225000,"stock":1},{"id":"346441839493","name":"2kg nguyên seal","sku":"","price":247000,"stock":12},{"id":"396177498166","name":"Túi 6,7kg","sku":"proreefsea7kg","price":652000,"stock":25}],"image":"assets/shopee/41882392754.webp","shopeeUrl":"https://shopee.vn/product/31849504/41882392754","specs":["3 phân loại","20kg","Kho: 38"],"description":"👑 TÊN SẢN PHẨM: Muối biển Colorful Pro-Reef Sea\n👑 ĐẶC ĐIỂM:\n👉 Được duy trì ở mức lý tưởng để san hô phát triển khung xương vững chắc:\n👉 Muối Colorful Pro-Reef Sea (Bản Nâng Cấp) – Chuẩn Mực Vi Lượng Cho Bể San Hô Chuyên Nghiệp – Giải Pháp Kinh Tế Cho Bể San Hô.\n👉 Nếu bạn đang tìm kiếm một loại muối pha nước biển nhân tạo có thông số ổn định, giá thành hợp lý và bao bì bảo quản tốt, thì dòng Pro-Reef Sea Salt (Colorful Sea) phiên bản thùng nhựa mới nhất chính là ứng cử viên sáng giá. Đây là dòng muối “nội địa Trung” chất lượng cao đang được rất nhiều đồng ngư tại thị trường nội địa Trung Quốc đánh giá tốt về khả năng hòa tan và độ ổn định.\n👑 THÔNG TIN CHI TIẾT:\n👉 Thương hiệu Colorful Sea (海之绚)Thương hiệu chuyên dụng cho hồ cá biển.\n👉 Dòng sản phẩm: Pro-Reef Sea Salt – Dòng chuyên dụng cho bể san hô (Reef tank).\n👉 Phiên bản: Muối San Hô (Bản Nâng Cấp). Đây là bản cải tiến về độ hòa tan và vi lượng so với bản cũ.\n👉 KH (Độ kiềm) 8 – 9 Mức KH an toàn, giúp ổn định pH và hỗ trợ san hô phát triển khung xương mà không gây sốc.\n👉 CA (Canxi): 420 – 450 ppm Hàm lượng Canxi cao, lý tưởng cho san hô cứng (SPS/LPS) phát triển nhanh.\n👉 MG (Magie): 1250 – 1350 ppm – Tỷ lệ Magie chuẩn giúp cân bằng ion, ngăn chặn kết tủa Canxi.\n👉 pH8.20 – 8.40: Độ pH hoàn hảo mô phỏng nước biển tự nhiên.\nĐặc Điểm Nổi Bật:\n👉 Công thức “Nâng Cấp” (Upgrade Version)\n👉 Khác với các dòng muối giá rẻ thông thường, phiên bản Pro-Reef Sea Salt này được tinh lọc kỹ hơn. Nhà sản xuất sử dụng nguyên liệu đầu vào tinh khiết, loại bỏ các tạp chất dư thừa, giúp nước trong vắt sau khi pha.\n👉 Độ hòa tan cực nhanh\n👉 Một trong những điểm mạnh được nhấn mạnh là khả năng tan nhanh. Không để lại cặn bẩn màu nâu hay vẩn đục khó chịu, giúp tiết kiệm thời gian chuẩn bị nước thay cho hồ cá.\n👉 “Sạch” Độc Tố\n👉 Sản phẩm cam kết không chứa Nitrate (NO3) và Phosphate (PO4). Đây là yếu tố then chốt để kiểm soát rêu hại bùng phát trong bể san hô – nỗi ám ảnh của mọi người chơi cá biển.\n👉 Thùng 20kg: Thiết kế 3 túi nhỏ, mỗi túi 6,7kg tránh ẩm và sử dụng thuận tiện."},{"id":"sp-41600803014","shopeeId":"41600803014","sku":"hanna782diy","order":23,"name":"Thuốc thử hanna 782 diy - Hanna 782-25 - Hanna 782-80","brand":"HANNA DIY","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":493000,"maxPrice":493000,"stock":7,"variants":[{"id":"265064344191","name":"Mặc định","sku":"hanna782diy","price":493000,"stock":7}],"image":"assets/shopee/41600803014.webp","shopeeUrl":"https://shopee.vn/product/31849504/41600803014","specs":["Kho: 7","SKU: hanna782diy"],"description":"👑 TÊN SẢN PHẨM: Thuốc thử Hanna 782 diy\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thuốc test thay thế thuốc chính háng Hanna 782\n👉 Bộ thuốc gồm 3 lọ: Lọ 1 và 2 là Dung dịch, lọ 3 là bột.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Nhỏ 5 giọt lọ 1 vào cuvet > lắc đều cuvet\n👉 Lắc đều lọ 2 30s và nhỏ 2 giọt vào cuvet > Lắc đều cuvet\n👉 Thêm 1 thìa bột lọ 3 vào cuvet > Lắc đều cuvet\n👉 Cho vào máy Hanna đọc thông số\n👉 Một bộ có thể dùng đến 80 lần test. Tiết kiệm tới 70% so với thuốc hãng."},{"id":"sp-41112307114","shopeeId":"41112307114","sku":"boxvll","order":24,"name":"Box đựng vật liệu lọc bể nước mặn - Hộp đựng vật liệu lọc - Hộp đựng than hoạt tính","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":100000,"maxPrice":100000,"stock":15,"variants":[{"id":"157909032294","name":"Mặc định","sku":"boxvll","price":100000,"stock":15}],"image":"assets/shopee/41112307114.webp","shopeeUrl":"https://shopee.vn/product/31849504/41112307114","specs":["Kho: 15","SKU: boxvll"],"description":"👑 TÊN SẢN PHẨM: HỘP ĐỰNG VẬT LIỆU LỌC TIỆN DỤNG\n👑 MÔ TẢ SẢN PHẨM:\n👉 Được làm từ chất liệu PVC, hộp lưu trữ phương tiện lọc này được thiết kế để sử dụng lâu dài, đảm bảo nó có thể chịu được việc sử dụng thường xuyên trong môi trường thủy sinh\n👉 Với kích thước 12cmx12cmx11.5cm / 4.72inchx4.72inchx4.53 inch, hộp lưu trữ này nhỏ gọn nhưng đủ rộng rãi để chứa nhiều loại phương tiện lọc khác nhau, làm cho nó trở thành một bổ sung thiết thực cho thiết lập bể cá của bạn\n👉 Khối lọc hồ cá này đóng vai trò như một giải pháp lưu trữ linh hoạt cho nhu cầu phương tiện lọc bể cá của bạn.\n👉 Thiết kế rỗng của hộp cho phép nước tối ưu qua phương tiện lọc, nâng cao hiệu quả lọc và góp phần tạo ra nước trong hơn trong bể cá của bạn\n👉 Gói bao gồm hộp lưu trữ phương tiện lọc PVC, (Xin lưu ý không đi kèm với bất kỳ phương tiện lọc nào) để sắp xếp các thành phần lọc của bể cá của bạn một cách hiệu quả\n👉 12cmx12cmx11.5cm"},{"id":"sp-40475848150","shopeeId":"40475848150","sku":"vastocean360","order":25,"name":"Tạo sóng thông minh 360 độ Vastocean","brand":"VASTOCEAN","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":145000,"maxPrice":145000,"stock":7,"variants":[{"id":"310023063650","name":"Mặc định","sku":"vastocean360","price":145000,"stock":7}],"image":"assets/shopee/40475848150.webp","shopeeUrl":"https://shopee.vn/product/31849504/40475848150","specs":["Kho: 7","SKU: vastocean360"],"description":"👑 TÊN SẢN PHẨM: Tạo sóng cho bể cá xoay 360 độ\n👑 MÔ TẢ SẢN PHẨM:\n👉 Hỗ trợ xoay đủ 360 độ điều chỉnh dòng chảy theo bất kỳ hướng nào , phạm vi hoạt động rộng\n👉 Hiệu suất chống thấm nước cao đảm bảo an toàn và ổn định.\n👉 Hoạt động êm không gây tiếng ồn , an toàn\n👉 Cải thiện quá trình oxy hóa cũng như giúp cá, san hô và các loài thủy sinh khác của bạn tận hưởng môi trường sống sinh động và tràn đầy năng lượng."},{"id":"sp-40362315852","shopeeId":"40362315852","sku":"","order":26,"name":"Thuốc trị Redbugs, Bỏ đọ, Flatworms cho bể nước mặn","brand":"BO AQUARIUM","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":167000,"maxPrice":167000,"stock":10,"variants":[{"id":"281029934626","name":"Mặc định","sku":"","price":167000,"stock":10}],"image":"assets/shopee/40362315852.webp","shopeeUrl":"https://shopee.vn/product/31849504/40362315852","specs":["Kho: 10"],"description":"👑 TÊN SẢN PHẨM: THUỐC TRỊ REDBUGS CHO BỂ NƯỚC MẶN - THUỐC TRỊ BỌ ĐỎ BỂ CÁ\n👑 MÔ TẢ SẢN PHẨM:\n👉 Mỗi liều chưa 16mg hoạt chất Milbemycin giúp xử lý dứt điểm tình trạng redbugs trong bể nước mặn\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Mỗi liều tương đương 400l nước bể.\n👉 Đánh liên tục ít nhất là 3-5 liều. Mỗi liều cách nhau đúng 7 ngày\n👉 Pha 1 liều với 1l RODI, đánh thẳng vào bể san hô. Tắt Skimmer trong thời gian 2 tiếng và loại bỏ hoàn toàn than hoạt tính.\n👉 Sau khi đánh thuốc từ 12-14 tiếng thay từ 20% - 40% nước bể. Thuốc có thể làm chết pod và các loại ký sinh, flatworms làm tặng Ammonia nên phải thay nước và châm vi sinh liên tục\n👉 Thuốc phải đánh tối thiếu 3 liều theo đúng chu kỳ 7 ngày."},{"id":"sp-29805589436","shopeeId":"29805589436","sku":"","order":27,"name":"VI SINH MICROBACTER CLEAN – BRIGHTWELL AQUATICS","brand":"BRIGHTWELL","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":169000,"maxPrice":663000,"stock":0,"variants":[{"id":"185248017937","name":"100ml chiết","sku":"bacterclean100","price":169000,"stock":0},{"id":"185248017938","name":"250ml chiết","sku":"bacterclean250","price":393000,"stock":0},{"id":"185248017939","name":"500ml chiết","sku":"bacterclean500","price":663000,"stock":0}],"image":"assets/shopee/29805589436.webp","shopeeUrl":"https://shopee.vn/product/31849504/29805589436","specs":["3 phân loại","Hết tạm thời"],"description":"👑TÊN SẢN PHẨM: VI SINH MICROBACTER CLEAN – BRIGHTWELL AQUATICS\n👑 MÔ TẢ SẢN PHẨM:\n👉 Brightwell Aquatics MicrōBacter CLEAN là một phức hợp chọn lọc đặc biệt gồm các vi sinh và enzym cực kỳ hiệu quả. không chỉ làm giảm nồng độ nitơ hữu cơ, amoniac, nitrit, nitrat, photphat và cacbon hữu cơ trong tất cả các hệ sinh thái biển mà còn giúp việc bảo trì dễ dàng bằng cách hạn chế sự tích tụ của các mảng bám.\n👑 LỢI ÍCH:\n👉 Chủ động làm sạch tự nhiên trên tất cả các bề mặt trang trí (layout,…) và kính.\n👉Loại bỏ sự tích tụ của các chất gây hại và lớp phủ không mong muốn, làm cho việc loại bỏ bằng cách cạo và hút bụi dễ dàng hơn.\n👉 Hình thành các đàn vi khuẩn sinh sôi và liên tục làm sạch bể.\n👉 Giảm nhanh cacbon hữu cơ, amoniac, nitrit, nitrat và photphat.\n👉Tiêu hóa thức ăn thừa / chưa tiêu hóa, phân, mảnh vụn và các chất hữu cơ tiềm ẩn khác, dẫn đến chất nền bể cá sạch hơn và khỏe mạnh hơn (mà không cần phải làm sạch thủ công hoặc xáo trộn chất nền).\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Lắc đều trước khi sử dụng.\n👉 Hòa tan một lượng MicroBacter CLEAN thích hợp(xem bên dưới) vào khoảng 250ml nước bể rồi cho hỗn hợp vào bể.\n+ Hệ thống bể ổn định : 20ml (4 nắp) /100 lít nước bể, sử dụng đều đặn hàng tuần.\n+ Hệ thống bể có vấn đề, cần làm sạch nhanh : 30ml/100 lít nước vào ngày đầu tiên, sau đó thêm 5ml/100 lít nước hàng ngày ➡️ trong 2 tuần hoặc lâu hơn đến khi đạt được kết quả mong muốn.\nTắt skimmer và đèn UV trong khoảng thời gian 4 giờ sau khi bổ sung vào hồ.\n👉 Vi khuẩn hoạt động chậm, vì vậy có thể mất đến 8 đến 10 tuần để có kết quả đầy đủ đối với các hệ thống bể đã lâu không vệ sinh, bị bỏ quên."},{"id":"sp-29767190140","shopeeId":"29767190140","sku":"napbunuoc","order":28,"name":"(HÀNG TỐT) Nắp Bù nước tự động thông minh không cần cắm điện sử dụng cho cả nước mặn và nước ngọt - Bù nước tự động","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":43000,"maxPrice":111000,"stock":13,"variants":[{"id":"285158815331","name":"Loại thường","sku":"bunuocthuong","price":43000,"stock":13},{"id":"285158815332","name":"Loại cao cấp","sku":"bunuoccaocap","price":111000,"stock":0}],"image":"assets/shopee/29767190140.webp","shopeeUrl":"https://shopee.vn/product/31849504/29767190140","specs":["2 phân loại","Kho: 13","SKU: napbunuoc"],"description":"👑 TÊN SẢN PHẨM: Nắp Bù nước tự động thông minh\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sản phẩm chỉ bao gồm nắp nhựa ( không kèm chai) ( tặng kèm đoạn dây sủi)\n👉 Chất liệu nhựa ABS bền đẹp\n👉 Sử dụng được cho bể có độ dày 5mm-6mm-8mm\n👉 sử dụng nguyên lý chênh lệch áp suất nước để dễ dàng bổ sung lượng nước mất đi mà không cần phải sử dụng thiết bị cắm điện\n👉 tùy chỉnh được độ sâu của nước mình muốn bổ sung thêm.\n👉 sản phẩm thiết kế với nắp vặn phù hợp với các chai nhựa: chai nước khoáng, nước ngọt cocacola…\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Cắt ống sủi theo nhu cầu thực tế của bạn khi cần bổ sung nước đã cạn ( ống ngắn xác định mực nước ban đầu- ống dài xác định mực nước cạn cần bổ sung).\n👉 đầu dây tiếp xúc với nước nên cắt chéo 1 góc 45 độ.\n👉 xác định độ dày của kính để có thể dụng thêm miếng đệm hoặc không."},{"id":"sp-29717182713","shopeeId":"29717182713","sku":"khuco2","order":29,"name":"CO2 REMOVE gói 1000g - VẬT LIỆU LỌC KHÔNG KHÍ LOẠI BỎ 95% CO2 giảm rêu tảo và tăng PH","brand":"BO AQUARIUM","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":167000,"maxPrice":661000,"stock":80,"variants":[{"id":"176791679925","name":"1kg","sku":"vlkhuco21kg","price":167000,"stock":61},{"id":"176791679926","name":"5kg","sku":"vlkhuco25kg","price":661000,"stock":19}],"image":"assets/shopee/29717182713.webp","shopeeUrl":"https://shopee.vn/product/31849504/29717182713","specs":["2 phân loại","1000g","Kho: 80"],"description":"👑 TÊN SẢN PHẨM: VẬT KIỂU KHỬ CO2 - CO2 REMOVE\n👑 MÔ TẢ SẢN PHẨM:\n👉 Bộ lọc không khi, kết nối với protein skimmer như 1 bộ lọc, loại bỏ 95% CO2 và các hạt bụi mịn từ không khí\n👉 Các hạt sẽ đổi từ màu hồng đậm sang màu trắng khi hết tác dụng\n👉 Loại bỏ CO2 giúp nâng cao và duy trì nồng độ pH ổn định rất có lợi cho sức khỏe tổng thể của bể cá của bạn, cải thiện sức khỏe và sự phát triển của san hô là một biện pháp phòng ngừa hiệu quả để loại bỏ các chất ô nhiễm airbourne xâm nhập vào bể cá.\n👉 Kết nối với hệ thống hút khí skimmer protein để loại bỏ CO2 mà tảo cần để phát triển. Nếu không có CO2, tảo không thể quang hợp và theo cách này CO2 trở thành yếu tố hạn chế đối với tất cả các loài tảo (tảo lam, tảo tóc, v.v.)"},{"id":"sp-29692279194","shopeeId":"29692279194","sku":"","order":30,"name":"Thuốc thử hanna 736/774 diy - Hanna 736-25 - Hanna 774-25","brand":"HANNA DIY","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":493000,"maxPrice":493000,"stock":22,"variants":[{"id":"253963955034","name":"Mặc định","sku":"","price":493000,"stock":22}],"image":"assets/shopee/29692279194.webp","shopeeUrl":"https://shopee.vn/product/31849504/29692279194","specs":["Kho: 22"],"description":"👑 TÊN SẢN PHẨM: Thuốc thử Hanna 736 diy - Thuốc thử Hanna 774 diy\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thuốc test thay thế thuốc chính háng Hanna 736/774\n👉 Bộ thuốc gồm 2 lọ: Lọ 1 là Dung dịch, lọ 2 là bột.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Nhỏ 5 giọt lọ 1 vào cuvet > lắc đều cuvet\n👉 Thêm 1 thìa bột lọ 2 vào cuvet > Lắc đều cuvet\n👉 Cho vào máy Hanna đọc thông số\n👉 Một bộ có thể dùng đến 70 lần test. Tiết kiệm tới 70% so với thuốc hãng."},{"id":"sp-29667185198","shopeeId":"29667185198","sku":"muoitim5kg","order":31,"name":"(Túi 5Kg) MUỐI REDSEA CORAL PRO SALT ( Muối tím ) - Muối cho hồ cá biển - Muối pha hồ nước mặn - Muối chiết lẻ","brand":"RED SEA","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":618000,"maxPrice":618000,"stock":0,"variants":[{"id":"195544344289","name":"5kg","sku":"muoitim5kg","price":618000,"stock":0}],"image":"assets/shopee/29667185198.webp","shopeeUrl":"https://shopee.vn/product/31849504/29667185198","specs":["5Kg","Hết tạm thời","SKU: muoitim5kg"],"description":"TÊN SẢN PHẨM: MUỐI REDSEA CORAL PRO SALT\n👑MÔ TẢ SẢN PHẨM:\n👉 Muối RedSea chứa độ cân bằng sinh học cao với các yếu tố nền tảng : Canxi, Magie, Cacbonat cần thiết cho sự tăng trưởng của san hô. Là sản phẩm lý tưởng cho các bể san hô LPS , SPS và các mảnh san hô mới frag.\n👉 Thành phần tự nhiên thân thiện với môi trường .\n👉 Với chỉ số các nồng độ gần như tương ứng với nước biển tự nhiên.\n👉 Bổ sung đầy đủ các nguyên tố vi lượng\n👉 Không có Nitrat hoặc Phốtphat\n👉 Không chứa kim loại nặng độc hại\n👉 Độ ẩm thấp.\n👑 Không giống như môi trường nước biển tự nhiên có chứa lên đến 70 nguyên tố vi lượng , môi trường nhân tạo trong hồ cá biển luôn bị thay đổi do quá trình sinh học , trao đổi chất của các sinh vật sống trong hồ dẫn đến thiếu hụt một số nguyên tố quan trọng. Chính vì vậy Coral Pro Satl ra đời sau quá trình nghiên cứu chuyên sâu về sự cần thiết cũng như đảm bảo sự cân bằng của các yếu tố chủ đạo Canxi , Magie , kiềm .\n👉 Khi pha muối Coral Pro Satl với nước RO sẽ tạo nên nước biển có độ PH 8,2 - 8,5 .\n👉 Liều dùng : 1kg/ 30l nước RO tạo ra độ mặn 1025.\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#skimmer #skimmerboyu #skimmer_boyu #skimmernano70 #skimmer_nano_70 #skimmermini #skimmer_mini #skimmerae301 #skimmer_ae_301 #skimmertreo #skimmer_treo #skimmernano50 #skimmer_nano50 #skimmeraquaexcel #skimmer_aqua_excel #skimmercu5 #skimmer_cu5 #skimmersq90 #skimmer_sq90\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh"},{"id":"sp-29590468535","shopeeId":"29590468535","sku":"vastocantron15mm","order":32,"name":"Nam châm lau kính bể cá Vastocean","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":280000,"maxPrice":280000,"stock":0,"variants":[{"id":"129431042717","name":"Mặc định","sku":"vastocantron15mm","price":280000,"stock":0}],"image":"assets/shopee/29590468535.webp","shopeeUrl":"https://shopee.vn/product/31849504/29590468535","specs":["Hết tạm thời","SKU: vastocantron15"],"description":"👑 TÊN SẢN PHẨM: Nam châm lau bể cá | Vastocean\n👑 MÔ TẢ SẢN PHẨM:\n👉 Nam châm cọ bể siêu sạch, siêu bám dính\n👉 Thích hợp cho bể cá có kính dưới 15mm, nhỏ gọn dễ sử dụng"},{"id":"sp-29359153935","shopeeId":"29359153935","sku":"","order":33,"name":"Cây Cạo Rêu Bể Cá | Chất Liệu Hợp Kim Magie Nhẹ - Bền - Đẹp | Cạo Rêu Bể Cá Có Kèm Lưỡi Thay Thế | Hãng Bishui Fenghe","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":145000,"maxPrice":212000,"stock":10,"variants":[{"id":"217756408955","name":"48cm","sku":"caoreu48","price":145000,"stock":9},{"id":"217756408956","name":"58cm","sku":"caoreu58","price":212000,"stock":1}],"image":"assets/shopee/29359153935.webp","shopeeUrl":"https://shopee.vn/product/31849504/29359153935","specs":["2 phân loại","Kho: 10"],"description":"👑 TÊN SẢN PHẨM: Cây cạo rêu bể cá - Có Kèm Lưỡi Thay Thế và Nắp Bảo Vệ Bishui Fenghe\n👑 Bộ sản phẩm bao gồm\n👉 01 cây cạo rêu\n👉 10 lưỡi cạo kèm theo\n👉 Lục giác mở lưỡi khi thay thế\n👉 Nắp bảo vệ\n👑 Đặc điểm:\n👉 Cây cạo rêu bể cá dùng cạo sạch mọi loại rêu tảo cứng đầu bám trên thành kính, giúp hồ của bạn luôn trong sạch và đẹp mắt;\n👉 Tay nắm và đầu lắp dao cạo bằng nhựa ABS nguyên khối cứng cáp;\n👉 Cán cây cạo rêu bằng hợp kim magie, nhẹ - bền - đẹp, dễ dàng tháo lắp;\n👉 Lưỡi cạo dễ dàng lắp đặt và thay thế; bộ có kèm 5 lưỡi cạo và lục giác cho bạn thay thế khi cần;\n👉 Ngoài ra, cạo rêu còn có nắp đậy, an toàn cho trẻ em.\n👑 Hướng dẫn sử dụng:\n👉 Sản phẩm này dùng để làm sạch các loại tảo cứng đầu trong bể cá, lưỡi dao của nó rất sắc bén nên sẽ có nắp đậy an toàn, khi không sử dụng vui lòng đặt tránh xa tầm tay trẻ em, đồng thời gài nắp an toàn đúng vị trí;\n-Cách mở nắp là dùng ngón tay cái của cả hai tay đẩy về phía trước và xuống dưới để mở, thiết kế này nhằm tránh trẻ em có thể mở dễ dàng.\n👑 Lưu ý:\n👉 Đọc kỹ mô tả trước khi mua hàng, để tránh nhầm lẫn."},{"id":"sp-29310440966","shopeeId":"29310440966","sku":"","order":34,"name":"Lens chụp hình san hô, bể cá biển VASTOCEAN - Lens chụp hình siêu lớn - CORAL FILTER","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":370000,"maxPrice":370000,"stock":2,"variants":[{"id":"241543307763","name":"Bộ siêu lớn","sku":"lensvastoceanlon","price":370000,"stock":2}],"image":"assets/shopee/29310440966.webp","shopeeUrl":"https://shopee.vn/product/31849504/29310440966","specs":["Kho: 2"],"description":"👑 TÊN SẢN PHẨM: Lens chụp hình san hô, bể cá biển VASTOCEAN - CORAL FILTER\n👑 MÔ TẢ SẢN PHẨM:\n👉 𝙇𝙚𝙣𝙨 𝙘𝙝𝒖̣𝙥 𝙝𝒊̀𝙣𝙝 𝙗𝒆̂̉ 𝙨𝙖𝙣 𝙝𝒐̂, 𝙗𝒆̂̉ 𝙘𝒂́ 𝙗𝙞𝒆̂̉𝙣 𝙘𝙝𝙪𝙮𝒆̂𝙣 𝙣𝙜𝙝𝙞𝒆̣̂𝙥!\n👉 Bể cá của bạn luôn mờ nhạt , tối màu khi nhìn qua điện thoại, Hình ảnh đăng lên mạng trông xấu xi khác xa so với mắt nhìn ngoài thực tế\n👉 Giải phát cho bạn đã có với bộ kit Lens lọc màu với nhiều chế độ chụp và nhiều lựa chọn màu sắc cho bạn\nBộ kit Lens chụp hình san hô , bể cá biển VASTOCEAN- CORAL FILTER với ống kính rộng, phù hợp cho hầu hết điện thoại, và máy ảnh phổ biến hiện nay\n👑 Bộ lens VASTOCEAN- CORAL FILTER bao gồm :\n👉 kẹp lens\n👉 Thấu kính cam\n👉 Thấu kính vàng\n👉 Túi đựng"},{"id":"sp-29259163667","shopeeId":"29259163667","sku":"","order":35,"name":"Ống cho San Hô ăn - Ống Hút dung dịch - dài 45cm","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":67000,"maxPrice":77000,"stock":0,"variants":[{"id":"233148907917","name":"ống 45cm","sku":"ongchoantron","price":67000,"stock":0},{"id":"233148907918","name":"ống 50cm","sku":"ongchoanbauduc","price":77000,"stock":0}],"image":"assets/shopee/29259163667.webp","shopeeUrl":"https://shopee.vn/product/31849504/29259163667","specs":["2 phân loại","45cm","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Ống cho San Hô ăn - Ống Hút dung dịch - dài 45cm\n👑 ĐẶC ĐIỂM SẢN PHẨM:\n👉 Ống được làm từ nhựa acrylic và bóng cao su an toàn cho bể cá và sử dụng\n👉 Công dụng: bón thức ăn cho san hô, cá,\n👉 Có thể dùng để hút hóa chất, dung dịch v.v...\n👉 Có 2 loại bóng hút tròn và bầu dục. Loại bầu dục to hơn, dày hơn và hút khoẻ hơn.\n👉 Có 2 đầu hút thay thế."},{"id":"sp-29105592551","shopeeId":"29105592551","sku":"","order":36,"name":"Túi lưới đựng vật liệu lọc - túi lưới có khóa nhựa - an toàn cho bể cá nước mặn, bể san hô","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":11000,"maxPrice":19000,"stock":233,"variants":[{"id":"205248034350","name":"15*20cm","sku":"15x20cm","price":11000,"stock":38},{"id":"205248034351","name":"20*25cm","sku":"20x25cm","price":15000,"stock":45},{"id":"205248034352","name":"20*30cm","sku":"20x30cm","price":17000,"stock":84},{"id":"205248034353","name":"28*32cm","sku":"28x32cm","price":19000,"stock":66}],"image":"assets/shopee/29105592551.webp","shopeeUrl":"https://shopee.vn/product/31849504/29105592551","specs":["4 phân loại","Kho: 233"],"description":"👑 TÊN SẢN PHẨM: Túi lưới đựng vật liệu lọc - túi lưới có khóa nhựa\n👑 MÔ TẢ SẢN PHẨM:\n👉 Rất dễ thao tác khi cần sắp xếp thay đổi vật liệu lọc.(chỉ cần nhấc và nhấc từng túi lên là xong)\n👉 Dễ dàng khi thay rửa vệ sinh khoang lọc và vật liệu lọc\n👉 Nước thoát nhanh\n👉 Có thể để nhiều vật liệu lọc cùng một khoang lọc mà không lo bị lẫn lộn\n👉 Rất rất bền sử dụng được lâu\n👉 Màu ngẫu nhiên đen hoặc trắng"},{"id":"sp-28750637691","shopeeId":"28750637691","sku":"","order":37,"name":"Máy lọc màng cuốn tự động Vastocean - Tất lọc tự động - Lọc phân tự động - Auto Roll Filter","brand":"VASTOCEAN","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":618000,"maxPrice":1910000,"stock":0,"variants":[{"id":"176484954263","name":"5 Cuộn vải và lõi","sku":"cuonloithayvastocean","price":618000,"stock":0},{"id":"176484954264","name":"Máy + 1 cuộn vải","sku":"combomayvacuon","price":1910000,"stock":0}],"image":"assets/shopee/28750637691.webp","shopeeUrl":"https://shopee.vn/product/31849504/28750637691","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Máy lọc màng cuốn tự động Vastocean - Tất lọc tự động - Auto Roll Filter\n👑 MÔ TẢ SẢN PHẨM:\n👉 Máy lọc màng cuốn tự động Vastocean cho túi lọc từ 9-10cm là sản phẩm thay thế tất lọc cho bể cá\n👉 Nước bể cá được bơm qua màng lọc, chất bẩn trong nước sẽ tích tụ lại gây tắc màng lọc.\n👉 Khi đó nước dâng cao trong khoang lọc, và máy cuốn sẽ tự động kích hoạt cơ chế cuốn.\n👉 Phần màng lọc bẩn sẽ được loại bỏ và được thay thế bằng màng lọc mới. Quy trình này được lặp đi lặp tại giúp loại triệt để chất bẩn hữu cơ và chất bẩn thô trong bể cá một cách dễ dàng.\n👉 Thay thế màng lọc dễ dàng\n👑 THÔNG SỐ KỸ THUẬT:\n👉 Động cơ bơm DC 12V\n👉 Bộ khung Acrylic\n👉 Bộ điều khiển, cảnh báo\n👉 Kích thước 415x94x84mm\n👉 Cuộn vải thay thế: loại HL50 (50m)\n(Máy không bao gồm cuộn vải lọc)."},{"id":"sp-28397072620","shopeeId":"28397072620","sku":"","order":38,"name":"CHEMI CLEAN 2GR – CHEMICLEAN LOẠI BỎ TẢO ĐỎ CYANO AN TOÀN TRONG HỒ CÁ","brand":"BOYD CHEMICLEAN","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":159000,"maxPrice":730000,"stock":11,"variants":[{"id":"396724132710","name":"Chiết bể 100l (3m)","sku":"chemi100l","price":159000,"stock":7},{"id":"396724132709","name":"Seal 2gram","sku":"chemi2g","price":730000,"stock":4}],"image":"assets/shopee/28397072620.webp","shopeeUrl":"https://shopee.vn/product/31849504/28397072620","specs":["2 phân loại","2GR","Kho: 11"],"description":"👑 TÊN SẢN PHẨM: CHEMI CLEAN 2GR\n👑 HƯỚNG DẪN SỬ DỤNG:\n1. Cần phải tăng lượng oxy trong bể cá bằng cách sục khí mạnh hoặc dùng đá sủi bọt lớn.\n2. Tắt mọi đèn UV và máy tạo ozon và loại bỏ bất kỳ chất Chemi-pure hoặc carbon nào trong quá trình xử lý.\n3. Tiếp tục sử dụng máy tách bọt protein, mặc dù máy tách bọt có thể cần phải điều chỉnh hoặc tháo cốc thu để tránh tràn quá mức.\n4. Duy trì dòng nước chảy bình thường bằng máy bơm và máy phát điện.\n5. Thêm một muỗng Chemiclean cho mỗi 10 gallon nước hồ cá.\n6. Việc thành công có thể mất tới 48 giờ. Sau thời gian là 48 giờ, hãy thay 20% nước.\n7. Để tốt nhất, hãy tắt hoặc loại bỏ bất kỳ nguồn lọc carbon, đèn UV, skimmer protein và ozone trước khi cho Chemi Clean vào bể cá\nLặp lại nếu cần thiết\n👑 LƯU Ý: Lọ chiết cho bể 100l là 3 muỗng theo hướng dẫn của NSX\nChemi Clean sẽ loại bỏ hiệu quả tảo đỏ (cyano) trong bể cá biển."},{"id":"sp-28286769877","shopeeId":"28286769877","sku":"","order":39,"name":"Cốc đựng quỳ, cốc trồng cây thuỷ sinh hít kính gắn thành bể bằng thủy tinh","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":100000,"maxPrice":100000,"stock":7,"variants":[{"id":"49563329602","name":"Mặc định","sku":"","price":100000,"stock":7}],"image":"assets/shopee/28286769877.webp","shopeeUrl":"https://shopee.vn/product/31849504/28286769877","specs":["Kho: 7"],"description":"👑 TÊN SẢN PHẨM: Cốc đựng quỳ, cốc trồng cây thuỷ sinh hít kính gắn thành bể\n👑 MÔ TẢ SẢN PHẨM\n👉 Chất liệu: thuỷ tinh\n👉 Kích thước: 5*6*7 cm\n👉 Độ dày thuỷ tinh: 3mm\n👉 Cốc được làm dạng bán cầu, có 2 tấm hít kính bằng cao su để gắn vào thành bể"},{"id":"sp-28251301488","shopeeId":"28251301488","sku":"","order":40,"name":"Cuộn lọc thay thế máy lọc màng cuốn tự động Vastocean - Tất lọc tự động - Auto Roll Filter","brand":"VASTOCEAN","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":120000,"maxPrice":550000,"stock":0,"variants":[{"id":"79777157703","name":"1 cuộn HL50","sku":"cuonloithayvastocean","price":120000,"stock":0},{"id":"79777157704","name":"3 cuộn HL50","sku":"cuonloithayvastocean","price":345000,"stock":0},{"id":"79777157705","name":"5 cuộn HL50","sku":"cuonloithayvastocean","price":550000,"stock":0}],"image":"assets/shopee/28251301488.webp","shopeeUrl":"https://shopee.vn/product/31849504/28251301488","specs":["3 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Cuộn lọc thay thế máy lọc màng cuốn tự động Vastocean\n👑 MÔ TẢ SẢN PHẨM:\n👉 Máy lọc màng cuốn tự động Vastocean cho túi lọc từ 9-10cm là sản phẩm thay thế tất lọc cho bể cá\n👉 Nước bể cá được bơm qua màng lọc, chất bẩn trong nước sẽ tích tụ lại gây tắc màng lọc.\n👉 Khi đó nước dâng cao trong khoang lọc, và máy cuốn sẽ tự động kích hoạt cơ chế cuốn.\n👉 Phần màng lọc bẩn sẽ được loại bỏ và được thay thế bằng màng lọc mới. Quy trình này được lặp đi lặp tại giúp loại triệt để chất bẩn hữu cơ và chất bẩn thô trong bể cá một cách dễ dàng.\n👉 Thay thế màng lọc dễ dàng\n👉 Cuộn vải thay thế: loại HL50 (50m)"},{"id":"sp-27960451144","shopeeId":"27960451144","sku":"","order":41,"name":"KORALLEN-ZUCHT THAN HOẠT TÍNH ACTIVATED CARBON 100ML (Chiết lẻ)","brand":"KORALLEN-ZUCHT","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":111000,"maxPrice":111000,"stock":0,"variants":[{"id":"251543405633","name":"Chiết 100ml (45g)","sku":"thankz100ml","price":111000,"stock":0}],"image":"assets/shopee/27960451144.webp","shopeeUrl":"https://shopee.vn/product/31849504/27960451144","specs":["100ML","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: KORALLEN-ZUCHT THAN HOẠT TÍNH ACTIVATED CARBON 1000ML\n👑 MÔ TẢ SẢN PHẨM:\n👉 KZ Activated Carbon 1000ml là than hoạt tính chất lượng cao đặc biệt được phát triển cho bể nước mặn.\n👉 Nó giúp hấp thụ độc tố, các hợp chất độc hại và các hợp chất hữu cơ gây ố vàng và cả protein. Giúp cải thiện chất lượng nước và làm nước trong bể trong hơn. Kết quả độ mở rộng polyp san hô tốt hơn.\n👉 Cùng với bộ tứ “Big Four” : ZEObak, ZEOstart, ZEOfood, ZEOvit, than hoạt tính Activated Carbon là sản phẩm quan trọng giúp tạo nên hệ thống ZEOvit hoàn chỉnh. Tuy nhiên nó cũng được khuyến nghị sử dụng cho bất kỳ hệ thống cá cảnh biển nào khác.\n👑 Ưu điểm của Than hoạt tính KZ Activated Carbon 1L:\n👉 Than hoạt tính chất lượng cao\n👉 Không chưa NO3 và PO4\n👉 Hấp thụ độc tố, các hợp chất độc hại, hợp chất hữu cơ gây ố vàng\n👉 Giúp làm trong nước và cải thiện chất lượng nước\n👉 Không hấp thụ vi lượng và các nguyên tố có lợi trong bể.\n👑 Hướng dẫn sử dụng than hoạt tính KZ Activated Carbon:\n👉 Sử dụng: 1L Korallent Zucht Activated Carbon cho 1000L nước. Thay thế than hoạt tính mới hàng tháng, hoặc thay thế 2 tuần 1 lần với liều dùng 1 nửa (500ml/1000L)\n👉 Rửa sạch bằng nước nóng trước khi sử dung\n👉 Đặt than hoạt tính vào một túi lọc dạng lưới vào bể lọc của bạn hoặc đặt tất lọc lên trên vật liệu ZEOvit trong ZEOfilter.\n👉 Lưu ý khi sử dụng than hoạt tính Korallent Zucht Activated Carbon 1000ml\n👉 Có thể dùng riêng lẻ cho các bể san hô không sử dụng hệ thống ZEOvit\n👉 Khả năng kết hợp với hệ thống vi lượng KZ Coral System 1-4 : Có !\n👑 Thông số sản phẩm Korallent Zucht Activated Carbon 1L:\nDung tích: 1000ml\nXuất xứ: Korallen-zucht (Đức)\n👑 Lưu ý:\n👉 Bảo quản nơi khô ráo, thoáng mát, tránh ánh sáng mặt trời trực tiếp. Gói kĩ sau khi sử dụng.\n👉 Tránh xa tầm tay trẻ em. Sản phẩm chỉ sử dụng cho bể cá, không sử dụng cho người."},{"id":"sp-27959126776","shopeeId":"27959126776","sku":"","order":42,"name":"PHOSMINUS - Phosphate Remover - PO4 Remover - Vật liệu khử PO4 bể cá nước mặn","brand":"BO AQUARIUM","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":111000,"maxPrice":201000,"stock":102,"variants":[{"id":"207755352300","name":"100g","sku":"po4remover100","price":111000,"stock":62},{"id":"207755352301","name":"200g","sku":"po4remover200","price":201000,"stock":40}],"image":"assets/shopee/27959126776.webp","shopeeUrl":"https://shopee.vn/product/31849504/27959126776","specs":["2 phân loại","Kho: 102"],"description":"👑 TÊN SẢN PHẨM: PHOSMINUS - PO4 Remover\n👑 Là một giải pháp loại bỏ PO4 trong bể cá dùng được cho cả bể nước ngọt và nước mặn. Nồng độ PO4 cao có thể dẫn đến hệ lụy nguy hiểm như\n👉 Bùng nổ rêu, tảo có hại\n👉 Làm ảnh hưởng đến sự phát triển của các loại cây thủy sinh, cá cảnh…\n👉 Đối với bể san hô, PO4 làm giảm độ vôi hóa xương san hô lên đến 50%\n👉 Ức chế sự tich tụ của Stronti dẫn đến hiện tưỡng gãy cành, mất màu ở san hô cứng.\n👉 RowaPhos là vật liệu khử PO4 có cấu trúc dạng hạt mịn, nhỏ và ẩm. RowaPhos thường được sử dụng cùng với các loại lò khử giúp loại bỏ PO4 triệt để mà không thấm trở lại môi trường nước.\n👉 Trong một loạt thí nghiệm độc lập được tiến hành bởi Đại học kỹ thuật Berlin, nồng độ PO4 trong nước được khuyến nghị nên dưới 0.008mg/l. Đối với bể nước mặn, nồng độ PO4 nên được duy trì ở mức dưới 0.015mg/l. Với bể nước ngọt không nên để PO4 vượt quá 0.03mg/l. Để đạt hiệu quả tối đa nên sử dụng bộ khử PO4 ngay khi mới bắt đầu chạy bể mới.\n👑 Đặc điểm chính PO4 Remover vật liệu khử PO4 cho bể cá biển\n👉 Là vật liệu lọc loại bỏ PO4 hiệu quả.\n👉 Các hạt vật liệu tròn và nhỏ.\n👉 Sử dụng dễ dàng.\n👉 Không thẩm thấu trở lại môi trường nước.\n👉 Chuyển màu vàng khi đã hấp thu đủ PO4. Và cần thay thế.\n👑 Hướng dẫn sử dụng PO4 Remover vật liệu khử PO4 cho bể cá biển\n👉 Sử dụng kết hợp với lò khử để đạt hiệu quả tốt nhất.\n👉 100 gam PO4 Remover dùng cho 200 lít nước mặn.\n👑 Quy cách sản phẩm: được đóng gói vào hộp đựng 100 gam và 200 gam"},{"id":"sp-27835906955","shopeeId":"27835906955","sku":"","order":43,"name":"Sủi oxy tích điện siêu êm YEE - Sủi cực kì êm tích điện lên đến 50 tiếng","brand":"YEE","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":179000,"maxPrice":336000,"stock":0,"variants":[{"id":"243369268215","name":"S100A (1 vòi - 50h)","sku":"yees100a","price":179000,"stock":0},{"id":"243369268216","name":"S200B (2 vòi - 60h)","sku":"yees200b","price":336000,"stock":0}],"image":"assets/shopee/27835906955.webp","shopeeUrl":"https://shopee.vn/product/31849504/27835906955","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Sủi oxy tích điện siêu êm YEE - Sủi khoẻ, máy cực kì êm, tích điện lên đến 50 tiếng\n👑 MÔ TẢ SẢN PHẨM\n👉MÁY SỦI TÍCH ĐIỆN AC/DC YEE MODEL S100A, S200B SIÊU ÊM VÀ MẠNH TRONG MỨC CÔNG SUẤT\n👉Nhà sản xuất YEE thường update các sản phẩm đa dạng\n👑 PHÂN LOẠI:\n👉S100A: 1.5w, 1.5L/P, Pin 1800mA, chạy liên tục 26h, ở chế độ tiết kiệm ngắt nghỉ có thể lên đến 50h\n👉S200B: 3w, 2x1.5L/P, Pin 3350mA, chạy liên tục 24h, ở chế độ tiết kiệm ngắt nghỉ có thể lên đến 60h\n👉 Tặng kèm sủi và dây sủi.\n👑 LƯU Ý:\n👉 Sản phẩm không bao gồm củ sạc, củ sạc đi kèm có thể sử dụng loại ~ 5V-1A hoặc cao hơn\n👉 Tiếng ồn phát ra từ vòi dễ gây hiểu lầm với tiếng ồn của động cơ máy. Vì thế cần lắp dây dẫn khí vào hồ cá để loại bỏ tiếng ồn này mới có thể nghe thấy tiếng ồn của động cơ là rất nhỏ!\n👉 Không để máy thấp hơn mực nước trong hồ (Hoặc có thể sử dụng van 1 chiều để ngăn nước trào ngược)"},{"id":"sp-27763291542","shopeeId":"27763291542","sku":"","order":44,"name":"DIP SAN HÔ - DUNG DỊCH VỆ SINH VÀ PHÒNG NGỪA BỆNH CHO SAN HÔ – REVIVE CORAL CLEANER (Chiết 100ml)","brand":"TWO LITTLE FISHIES","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":100000,"maxPrice":392000,"stock":10,"variants":[{"id":"247591083568","name":"Chiết 50ml","sku":"rivive50ml","price":100000,"stock":5},{"id":"59470751342","name":"Chiết 100ml","sku":"rivive100ml","price":179000,"stock":4},{"id":"375114210086","name":"250ml","sku":"rivive250ml","price":392000,"stock":1}],"image":"assets/shopee/27763291542.webp","shopeeUrl":"https://shopee.vn/product/31849504/27763291542","specs":["3 phân loại","100ml","Kho: 10"],"description":"👑 TÊN SẢN PHẨM: DIP SAN HÔ - DUNG DỊCH VỆ SINH VÀ PHÒNG NGỪA BỆNH CHO SAN HÔ – REVIVE CORAL CLEANER\n👑 MÔ TẢ SẢN PHẨM:\n👉 Dung dịch vệ sinh và phòng ngừa bệnh cho san hô – Revive Coral Cleaner- Two Little Fishies\n👉 Revive Coral Cleaner là một sản phẩm mới được phát triển của dòng Julian Sprung dùng để vệ sinh, làm sạch các san hô sống, đá sống,…👉 Được sản xuất từ các thành phần có nguồn gốc tự nhiên.\n👉 Đảm bảo tính an toàn cho san hô cũng như không phá vỡ hệ vi sinh vốn có trong bể.\n👉 San hô thường được tắm bằng Revive Coral Cleaner sau khi mới tách hoặc sau khi vừa vận chuyển.\n👉 Đây chính là bước đầu tiên giúp san hô tránh được dịch bệnh cũng như là giúp san hô thích nghi với môi trường mới.\n👉 Dung tích: 100ml\n👉 Cách sử dụng:\n👑 HƯỚNG DẪN SỬ DỤNG:\nB1: Hoà tan 4 nắp (40ml) dung dịch với 1 gallon nước biển sạch ra thùng hoặc chậu riêng để tắm cho san hô.\nB2: Rửa sạch san hô trong 1-2 phút.\nB3: Sau khi tắm cho san hô bằng dung dịch vệ sinh Revive Coral Cleaner xong, đặt lại san hô vào bể ở nơi có luồng nước vừa phải.\n- Lưu ý:\nRevive Coral Cleaner không phải là thuốc, hay chất tẩy rửa.\nKhông sử dụng cho con người, hoặc sử dụng làm chất tẩy rửa gia đình\nNếu vô tình nuốt phải ( không gây ói mửa): uống 1 ly nước đầy và đến viện kiểm traNếu bị dính vào mắt: rửa mắt bằng nước sạch liên tục ít nhất trong 15p"},{"id":"sp-27376634691","shopeeId":"27376634691","sku":"","order":45,"name":"XINYOU XY-1878 lọc than hoạt tính cho bể cá bông lọc sinh hóa cho bể cá - Bông lọc than hoạt tính","brand":"XINYOU","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":55000,"maxPrice":55000,"stock":0,"variants":[{"id":"252670240814","name":"Mặc định","sku":"","price":55000,"stock":0}],"image":"assets/shopee/27376634691.webp","shopeeUrl":"https://shopee.vn/product/31849504/27376634691","specs":["Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: XINYOU XY-1878 lọc than hoạt tính cho bể cá bông lọc sinh hóa cho bể cá\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kích thước sản phẩm: 32cmx12cmx1cm\n👉 Sản phẩm được sử dụng để lọc bụi bẩn kết hợp khử khuẩn, lọc chất độc cho bể cá\n👉 Sản phầm gồm 2 lớp: 1 lớp lọc thô và 1 lớp lọc than hoạt tính. Lớp lọc thô có thể vệ sinh.\n👑 LƯU Ý: Thay thế 3 tháng một lần.\nNếu bông lọc bị bẩn, hãy vệ sinh kịp thời để giữ cho môi trường lọc sạch sẽ. Nếu bông lọc bị lỏng sau khi rửa nhiều lần, cần thay mới để đảm bảo hiệu quả lọc."},{"id":"sp-27225357693","shopeeId":"27225357693","sku":"","order":46,"name":"Đèn UV Diệt Khuẩn Atman UV-Lamp 36W, 18W - Đèn UV Cao Cấp Cho Bể Cá Cảnh biển, bể cá nước mặn","brand":"ATMAN","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":2021000,"maxPrice":2246000,"stock":0,"variants":[{"id":"166953409573","name":"Atman 18W","sku":"atman18w","price":2021000,"stock":0},{"id":"166953409572","name":"Atman 36W","sku":"atman36w","price":2246000,"stock":0}],"image":"assets/shopee/27225357693.webp","shopeeUrl":"https://shopee.vn/product/31849504/27225357693","specs":["2 phân loại","36W","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Đèn UV Diệt Khuẩn Atman UV-Lamp 36W, 18W\n👑 MÔ TẢ SẢN PHẨM:\n👉 Đèn UV Diệt Khuẩn Atman UV-Lamp 36W, 18W là đèn UV chất lượng đặt bên ngoài hồ cá, được thiết kế để sử dụng cùng với máy bơm của hồ. Buồng sáng phát ra các tia UV-C giúp tiêu diệt các loại tảo, vi khuẩn, virus và mầm bệnh trong nước, giúp nước luôn trong sạch và cá tép khỏe mạnh.\n👑 THÔNG SỐ KỸ THUẬT:\nAtman UV36W\n👉 Kích thước: 53 x 10 x 10 cm.\n👉 Công suất: 36W.\n👉 Lưu lượng nước: 8000 ~ 10000 lít / giờ.\n👉 Kích thước ống in / out: 13/20.\n👉 Dùng cho hồ dưới 35000 lít nước.\nAtman UV18W\n👉 Kích thước: 42 x 10 x 10 cm.\n👉 Công suất: 18W.\n👉 Lưu lượng nước: 6000 ~ 8000 lít / giờ.\n👉 Kích thước ống in / out: 13/20.\n👉 Dùng cho hồ dưới 20000 lít nước.\n👑 LƯU Ý:\n👉 Đèn UV phải được lắp đặt cẩn thận, bọc kín trong hộp chứa và dòng chảy của bơm phải thấp hơn lưu lượng nước.\n👉 Tắt UV từ 4-:6 Tiếng khi châm vi sinh vào bể"},{"id":"sp-27160446004","shopeeId":"27160446004","sku":"","order":47,"name":"DẦU TỎI HỖ TRỢ TIÊU HÓA SEACHEM GARLIC GUARD 100ml 250ml (tinh chất tỏi)","brand":"SEACHEM","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":85000,"maxPrice":358000,"stock":0,"variants":[{"id":"59461015990","name":"30ml chiết","sku":"dautoi30ml","price":85000,"stock":0},{"id":"59461015991","name":"100ml nguyên seal","sku":"dautoi100ml","price":212000,"stock":0},{"id":"59461015992","name":"250ml nguyên seal","sku":"dautoi250ml","price":358000,"stock":0}],"image":"assets/shopee/27160446004.webp","shopeeUrl":"https://shopee.vn/product/31849504/27160446004","specs":["3 phân loại","100ml","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: DẦU TỎI HỖ TRỢ TIÊU HÓA SEACHEM GARLIC GUARD 100ml 250ml\n👑 MÔ TẢ SẢN PHẨM:\n👉 Hỗ trợ tiêu hóa Seachem Garlic Guard 100ml, 250ml, 500ml là chất tạo mùi và hương vị hoàn toàn tự nhiên của tỏi cô đặc dành cho cá nước ngọt và nước mặn. Nghiên cứu từ Seachem đã chỉ ra rằng nhiều loài cá bị thu hút mạnh bởi mùi tỏi tự nhiên. Chỉ cần trộn Garlic Guard với bất kỳ loại thức ăn cá cảnh nào, cũng đều giúp thu hút sự quan tâm của những con cá biếng ăn.\n👉 Seachem Garlic Guard còn bổ sung thêm nhiều vitamin C chống oxy hóa, giúp cá phát triển khỏe mạnh.\n👑 HƯỚNG DẪN SỬ DỤNG HỖ TRỢ TIÊU HÓA SEACHEM GARLIC GUARD 100ML, 250ML, 500ML:\n👉 Lắc đều trước khi dùng, ngâm thức ăn với một ít Garlic Guard trước khi cho ăn.\n👑 LƯU Ý VỀ HỖ TRỢ TIÊU HÓA SEACHEM GARLIC GUARD100ML, 250ML, 500ML:\n👉 Seachem Garlic Guard dùng được cho bể thủy sinh và nước mặn, an toàn cho mọi loại cây thủy sinh và san hô."},{"id":"sp-27104443195","shopeeId":"27104443195","sku":"sulocyee","order":48,"name":"Sứ lọc cao cấp YEE , Sứ lọc cao cấp của hãng YEE Đài Loan","brand":"YEE","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":85000,"maxPrice":85000,"stock":0,"variants":[{"id":"215217305360","name":"Mặc định","sku":"sulocyee","price":85000,"stock":0}],"image":"assets/shopee/27104443195.webp","shopeeUrl":"https://shopee.vn/product/31849504/27104443195","specs":["Hết tạm thời","SKU: sulocyee"],"description":"👑TÊN SẢN PHẨM: Sứ lọc cao cấp YEE - Vật liệu lọc cao cấp cho bể cá cảnh\n👑 MÔ TẢ SẢN PHẨM:\n👉 Công nghệ xử lý nước thải ổn định bằng vi sinh vật\n👉 Lọc từng lớp, thấm nước và hút nước 2 trong 1, các khoảng trống quy mô nano được kết nối với nhau, khả năng hút nước không bị tắc nghẽn, khả năng thấm nước mạnh.\n👉 Sứ lọc cao cấp YEE sử dụng công nghệ nung ở nhiệt độ cao 1300 độ, 40 triệu hạt hình cầu, mạnh và cứng, không bột và không xỉ\n👉 Bao gồm 1 block kích thước 10x10x2 (cm)"},{"id":"sp-26913291414","shopeeId":"26913291414","sku":"coreuvastocean","order":49,"name":"Nam châm lau kính bể cá Vastocean Magnettic Cube","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":371000,"maxPrice":371000,"stock":10,"variants":[{"id":"241724021652","name":"Mặc định","sku":"coreuvastocean","price":371000,"stock":10}],"image":"assets/shopee/26913291414.webp","shopeeUrl":"https://shopee.vn/product/31849504/26913291414","specs":["Kho: 10","SKU: coreuvastocean"],"description":"👑 TÊN SẢN PHẨM: Nam châm lau kính bể cá Vastocean Magnettic Cube\n👑 MÔ TẢ SẢN PHẨM:\n👉 Nam châm cọ bể siêu sạch, siêu bám dính\n👉 Thích hợp cho bể cá có kính từ 12mm trở xuống, nhỏ gọn dễ sử dụng"},{"id":"sp-26809158821","shopeeId":"26809158821","sku":"","order":50,"name":"Thức ăn tươi Yee Fresh Shrimp dạng Artemia sinh khối, tiệt trùng, đảm bảo vệ sinh an toàn cho cá","brand":"YEE","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":100000,"maxPrice":145000,"stock":0,"variants":[{"id":"241465729639","name":"Lọ 360g","sku":"Artemiayee360","price":100000,"stock":0},{"id":"241465729640","name":"Lọ 550g","sku":"Artemiayee550","price":145000,"stock":0}],"image":"assets/shopee/26809158821.webp","shopeeUrl":"https://shopee.vn/product/31849504/26809158821","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Thức ăn tươi Yee Fresh Shrimp dạng Artemia sinh khối\n👑 MÔ TẢ SẢN PHẨM:\nĐiểm đặc biệt của Artemia sinh khối Yee Fresh Shrimp là đã được xử lý, tiệt trùng bằng tia cực tím mà vẫn giữ được độ tươi cùng chất dinh dưỡng vốn có của Artemia sinh khối và còn được bổ sung thêm các loại vitamin cần thiết cho cá cảnh.\nThành phần của Artemia sinh khối Yee Fresh Shrimp:\n👉 Artemia sinh khối.\n👉 Vitamin B1, B2, C.\n👉 D-Biotin, Axit Folic, B-caroten.\nCông dụng Artemia sinh khối Yee Fresh Shrimp\n👉 Hàm lượng đạm cao giúp kích size cá nhanh chóng.\n👉 Tăng cường sức đề kháng cho cá nhờ các loại vitamin và khoáng chất.\n👉 Hỗ trợ kích màu và làm sáng màu nhờ chất B-caroten.\nCách bảo quản:\n👉 Mỗi lần lấy ra một lượng vừa đủ để cá ăn hết trong 5 đến 10 phút và vặn thật chặt nắp chai, tránh tình trạng Artemia sinh khối Yee tiếp xúc lâu dài với không khí.\n👉 Bảo quản tại ngăn mát tủ lạnh, không nên để bên ngoài vì có thể làm hư hại.\nLưu ý:\n+ Khi mở nắp chai mà có mùi tanh thì đây là điều bình thường.\n+ Khi nhận dc sản phẩm hãy ngay lập tức cho vào ngăn mát tủ lạnh."},{"id":"sp-26735911066","shopeeId":"26735911066","sku":"","order":51,"name":"Đế frag di chuyển san hô chống xoay tiện lợi - Đế frag Sps chống xoay - Đế frag thông minh sps","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":12000,"maxPrice":23000,"stock":1559,"variants":[{"id":"218498568147","name":"Bộ thông thường","sku":"fragT","price":12000,"stock":919},{"id":"253714862470","name":"Nối dài chống xoay","sku":"noidaichongxoay","price":13000,"stock":202},{"id":"234208578284","name":"Bộ chống xoay 21mm","sku":"fragchongxoay","price":21000,"stock":296},{"id":"285618684643","name":"Bộ chống xoay 30mm","sku":"fragchongxoay30","price":23000,"stock":142}],"image":"assets/shopee/26735911066.webp","shopeeUrl":"https://shopee.vn/product/31849504/26735911066","specs":["4 phân loại","Kho: 1559"],"description":"👑 TÊN SẢN PHẨM: Bộ đế frag san hô chữ T chống xoay thông minh\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu bằng sứ nung dễ thấm nước, không bị vỡ vụn.\n👉 Có thể dễ dàng di chuyển, chống xoay.\n👉 Không gây hại cho bể và san hô.\n👉 Sử dụng được với tất cả san hô.\n👉 Chân nối dài cho đế frag chống xoay."},{"id":"sp-26657127472","shopeeId":"26657127472","sku":"","order":52,"name":"Máy cho cá ăn tự động jecod AF-250, AF-250B","brand":"JEBAO / JECOD","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":145000,"maxPrice":392000,"stock":0,"variants":[{"id":"195342579538","name":"Máy cho ăn giá rẻ","sku":"maychoantudong","price":145000,"stock":0},{"id":"226619361902","name":"Jecod AF-250B","sku":"jecodaf250b","price":324000,"stock":0},{"id":"226619361901","name":"Jecod AF-250","sku":"jecodaf250","price":392000,"stock":0}],"image":"assets/shopee/26657127472.webp","shopeeUrl":"https://shopee.vn/product/31849504/26657127472","specs":["3 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Máy cho cá ăn tự động jecod AF-250, AF-250B\n👑 THÔNG TIN SẢN PHẨM:\n👉 jecod AF 250 có thể lập trình với điều khiển thông minh, cho phép bạn điều chỉnh số lượng thức ăn, tần suất cho ăn và thời gian một cách dễ dàng phù hợp với người đi công tác.\n👉 jecod AF 250B không màn hình led có 3 chế độ cho ăn và thời gian cho ăn để lựa chọn phù hợp\n👑 THÔNG SỐ KỸ THUẬT:\n👉 Jebao AF-250:\n+ Cho ăn tự động lên đến 6 lần một ngày.\n+ Thiết kế nhỏ gọn và đa chức năng.\n+Màn hình LCD hiển thị cài đặt thời gian và nguồn điện.\n+ Dung tích bình đựng thức ăn là 250ml.\n+Dễ dàng đổ đầy và thích hợp cho các viên có kích thước lên đến 3 mm.\nkích thước 12x9x5cm\n👉 Jebao AF-250B:\n+ Cho ăn tự động lên đến 3 lần một ngày.\n+ Thiết kế nhỏ gọn và đa chức năng.\n+ Dung tích bình đựng thức ăn là 250ml.\n+Dễ dàng đổ đầy và thích hợp cho các viên có kích thước lên đến 3 mm.\nkích thước 12x9x5cm\n👑 Máy cho cá ăn tự động Jebao AF 250 có thể lập trình với điều khiển thông minh, cho phép bạn điều chỉnh số lượng thức ăn, tần suất cho ăn và thời gian một cách dễ dàng phù hợp với người đi công tác ."},{"id":"sp-26652321602","shopeeId":"26652321602","sku":"kimmaxspect","order":53,"name":"Kìm cắt san hô Maxspect- Kìm cắt san hô cao cấp- thép không rỉ","brand":"MAXSPECT","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":471000,"maxPrice":471000,"stock":8,"variants":[{"id":"250990018933","name":"Mặc định","sku":"kimmaxspect","price":471000,"stock":8}],"image":"assets/shopee/26652321602.webp","shopeeUrl":"https://shopee.vn/product/31849504/26652321602","specs":["Kho: 8","SKU: kimmaxspect"],"description":"👑 TÊN SẢN PHẨM: Kìm tỉa cắt san hô Maxspect\n👑 MÔ TẢ SẢN PHẨM:\n👉 Dụng cụ cắt tỉa san hô Maxspect\n👉 Chất liệu – Thép không gỉ.\n👉 Có thể dễ dàng cắt xuyên qua các cành san hô dày 1″ (2,5cm) và các mảnh vụn.\n👉 Dụng cụ cắt san hô chuyên nghiệp Maxspect Coral, được thiết kế dành riêng cho hồ cá biển với các thành phần chống ăn mòn bằng thép không gỉ, lý tưởng cho bộ xương SPS dày."},{"id":"sp-26607128187","shopeeId":"26607128187","sku":"","order":54,"name":"Kìm cắt san hô SPS vastocean, kìm cắt san hô thép không rỉ","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":527000,"maxPrice":527000,"stock":0,"variants":[{"id":"178343373859","name":"Kìm đầu mặt trăng","sku":"vastoceankimmattranglon","price":527000,"stock":0},{"id":"178343373858","name":"Kìm đầu thẳng","sku":"vastoceankimthanglon","price":527000,"stock":0}],"image":"assets/shopee/26607128187.webp","shopeeUrl":"https://shopee.vn/product/31849504/26607128187","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Kìm frag san hô SPS Vastocean size đại\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sử dụng thép không gỉ 316, bạn sẽ có thể tự tin sử dụng lâu dài trong bể cá nước mặn.\n👉 Độ cứng cao thích hợp cho san hô cứng dày như các dòng san hô ÚC, Acro...\n👉 Chống ăn mòn: lớp chống nước biển chất lượng cao trên khắp cơ thể, có thể hoạt động trực tiếp trong nước\n👉 Màu sắc: Đen\n👉 Thiết kế kỹ thuật: Thiết kế khuỷu tay khoa học giúp bạn dễ dàng cắt san hô trong nước"},{"id":"sp-26559159176","shopeeId":"26559159176","sku":"","order":55,"name":"Thức ăn cho cá biển YEE, thức ăn cân bằng dinh dưỡng, cám hàng chìm chậm , đạm cao, giúp cá lên màu","brand":"YEE","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":145000,"maxPrice":224000,"stock":0,"variants":[{"id":"241465748866","name":"Hộp 200ml","sku":"yee200ml","price":145000,"stock":0},{"id":"241465748867","name":"Hộp 500ml","sku":"yee500ml","price":224000,"stock":0}],"image":"assets/shopee/26559159176.webp","shopeeUrl":"https://shopee.vn/product/31849504/26559159176","specs":["2 phân loại","Hết tạm thời"],"description":"MÔ TẢ SẢN PHẨM\n🔺🔺🔺ĐẶC ĐIỂM\nTên sản phẩm: Thức ăn cho cá biển YEE, thức ăn cân bằng dinh dưỡng, cám hàng chìm chậm , đạm cao, giúp cá lên màu\n➡️ Cám Yee Fish Food thức ăn cân bằng dinh dưỡng cho cá biển nhỏ như cá hề, cá thia xanh, cá bống đầu vàng... và các loại cá biển nhỏ khác. Đặc tính của cám Yee là hạt cám thơm kích thích cá ăn. Bên cạnh đó cám Yee bổ sung đầy đủ các chất dinh dưỡng sẽ giúp cá lớn nhanh, tăng trọng, kích màu trên thân cá.\n🔺🔺🔺THÀNH PHẦN DINH ĐƯỠNG\n➡️ Chất đạm >= 45%.\n➡️ Chất béo >= 10%.\n➡️ Chất xơ <= 8%.\n➡️ Tro thô <= 13%.\n➡️ Phốt pho >= 1.2%.\n➡️ Lysine >= 1.6%.\n➡️ Độ ẩm <= 10%.\n➡️ Tảo xoắn Spirulina giàu Protein, Vitamin và khoáng chất cho cá.\n➡️ Men vi sinh giúp cá dễ tiêu hóa và hấp thụ các chất dinh dưỡng.\n➡️ Asthaxathin giúp kích màu và làm sáng màu trên thân cá\n🔺🔺🔺HƯỚNG DẪN CHO CÁ ĂN:\n➡️ Bạn cho cá ăn từ 2 – 3 lần/ngày với số lượng vừa phải đảm bảo rằng cá sẽ ăn hết thức ăn trong vòng 3 – 5 phút.\n➡️ Nếu quá 10 phút lượng thức ăn còn dư thì hãy vớt ra để hạn chế tình trạng dơ nước. mô"},{"id":"sp-26406508349","shopeeId":"26406508349","sku":"jecodelw30m","order":56,"name":"Tạo sóng Jebao ELW 30M wifi – mẫu mới 2023 cực êm","brand":"JEBAO","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":2528000,"maxPrice":2528000,"stock":0,"variants":[{"id":"207685845775","name":"Mặc định","sku":"jecodelw30m","price":2528000,"stock":0}],"image":"assets/shopee/26406508349.webp","shopeeUrl":"https://shopee.vn/product/31849504/26406508349","specs":["Hết tạm thời","SKU: jecodelw30m"],"description":"👑 TÊN SẢN PHẨM: Tạo sóng Jebao ELW 30M\n👑 THÔNG TIN SẢN PHẨM:\n👉 Sóng mỏng dễ che giấu & không làm mất tập trung vào bố cục bể cá\n👉 Nhỏ, đẹp và mạnh mẽ, giúp sục khí và loại bỏ chất thải của bể cá dễ dàng.\n👉 Tiếng ồn tối thiểu, kỹ thuật điều khiển tiếng ồn thấp.\n👉 Hỗ trợ không dây, Điều khiển từ xa, ngay cả khi bạn đi du lịch nước ngoài.\n👉 Điều khiển tần số tự động, 32 thiết bị có thể được liên kết với nhau\n👉 Tốc độ dòng chảy có thể được kiểm soát, 71 lưu lượng bánh răng * 71 tần số bánh răng\n👉 Khả năng kiểm soát hoàn toàn, với Tắt an toàn tích hợp và Chỉ báo lỗi để tạo điều kiện khắc phục sự cố\n👉 Đế từ tính chắc chắn với các giác hút giúp thân máy bơm ổn định và yên tĩnh hơn\n👑 THÔNG SỐ KỸ THUẬT:\n👉 Dùng cho bể: 100-120cm, độ dày kính: ≤ 15mm\n👉 Lưu lượng nước: 3900L/H – 13000L/H\n👉 Công suất: 9w-30w\n👉 Điện áp: 110v-240v 50/60 hz"},{"id":"sp-26306780454","shopeeId":"26306780454","sku":"caoreuvastocean","order":57,"name":"Cạo rêu nam châm cao cấp cho bể cá cảnh – VASTOCEAN","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":235000,"maxPrice":1123000,"stock":4,"variants":[{"id":"252935268419","name":"Phao","sku":"phaovas","price":235000,"stock":4},{"id":"256303030624","name":"Bộ cơ bản + Phao","sku":"phaovastocean","price":1123000,"stock":0}],"image":"assets/shopee/26306780454.webp","shopeeUrl":"https://shopee.vn/product/31849504/26306780454","specs":["2 phân loại","Kho: 4","SKU: caoreuvastocea"],"description":"👑 TÊN SẢN PHẨM: Cạo rêu STRONG MAGNETIC DOUBLE-HEAD SCRAPER – VASTOCEAN\n👑 THÔNG TIN SẢN PHẨM:\n👉 Lau kính Vastocean được thiết kế 2 trong 1 vừa có tác dụng làm sạch các mảng bẩn đơn giản vừa có tác dụng làm sạch cả các đám rêu cứng đâu.\n👉 Lau kính Vastocean trở thành một dụng cụ vệ sinh đa chức năng giúp cho việc vệ sinh bể chở nên dễ dãng và nhanh chóng hơn bao giờ hết.\n👉 Phần lưỡi cạo được chế tạo bằng thép không gỉ giúp việc loại bỏ các cặn bã cứng trở nên dễ dàng hơn so với các sản phẩm trước đây. Ở sản phẩm này mặt lưỡi còn có các khe hở giúp hạn chế việc mắc các hạt cát và làm giảm khả năng trầy xước kính.\n👉 Vì vậy bạn chỉ nên sử dụng mặt lưỡi Vastocean khi làm vệ sinh gần phần đáy hồ ( gần bề mặt cát ).\n👉 Phần lưỡi thép kim loại là thép không rỉ 316, nên vệ sinh bằng nước ngọt sau mỗi lần sử dụng để được sử dụng lâu dài"},{"id":"sp-26056952222","shopeeId":"26056952222","sku":"","order":58,"name":"Kẹp gắp san hô , nhíp gắp san hô thép không rỉ cho bẻ cá cảnh biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":111000,"maxPrice":179000,"stock":145,"variants":[{"id":"187693199780","name":"Nhíp 27cm cong","sku":"nhipcon27","price":111000,"stock":13},{"id":"187693199779","name":"Nhíp 27cm thẳng","sku":"nhipthang27","price":111000,"stock":18},{"id":"187693199782","name":"Nhíp 38cm cong","sku":"nhipcong38","price":145000,"stock":0},{"id":"187693199781","name":"Nhíp 38cm thẳng","sku":"nhipthang38","price":145000,"stock":8},{"id":"187693199783","name":"Nhip 48cm thẳng","sku":"nhipthang48","price":179000,"stock":46},{"id":"187693199784","name":"Nhíp 48 cm cong","sku":"nhipcong48","price":179000,"stock":60}],"image":"assets/shopee/26056952222.webp","shopeeUrl":"https://shopee.vn/product/31849504/26056952222","specs":["6 phân loại","Kho: 145"],"description":"👑 TÊN SẢN PHẨM: Nhíp gắp san hô thép không rỉ cho bể cá cảnh biển\n👑 THÔNG TIN SẢN PHẨM:\n👉 Chiều dài tuỳ chọn theo phân loại:\n27cm\n38cm\n48cm\n👉 Phân loại theo đầu nhíp\nNhíp thẳng\nNhíp cong\n👉 Nhíp gắp cho hồ cá cảnh biển có phần thân chất lượng cao, trọng lượng nhẹ nhưng có thể nâng được các vật nặng trong bể cá của bạn.\n👉 Nhỏ gọn, dễ dàng sử dụng\n👑 LƯU Ý:\n👉 Nên tráng qua nước ngọt sau mỗi lần sử dụng để dùng lâu dài"},{"id":"sp-25954054714","shopeeId":"25954054714","sku":"","order":59,"name":"Sứ lọc cao cấp Maxspect Nano Tech Bio Block, hộp 2 viên sứ lọc","brand":"MAXSPECT","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":451000,"maxPrice":525000,"stock":2,"variants":[{"id":"208410352345","name":"Nano Tech Bio Sphere","sku":"biosphere","price":451000,"stock":2},{"id":"250240925041","name":"Nano Tech Bio Block","sku":"sulocmaxspect","price":525000,"stock":0}],"image":"assets/shopee/25954054714.webp","shopeeUrl":"https://shopee.vn/product/31849504/25954054714","specs":["2 phân loại","Kho: 2"],"description":"👑 TÊN SẢN PHẨM: SỨ LỌC NANO MAXSPECT TECH BIO BLOCK\n👑 THÔNG TIN SẢN PHẨM:\n👉 Hạt nano có kích thước đồng nhất tạo thành một khối.\n👉 Diện tích mỗi khối 1.080 m2/ 11.635 ft2\n👉 Tổng diện tích mỗi hộp 2.160 m2/ 23.270 ft2\n👉 Xử lý 2,850 L / 750 Gal\n👉 Công nghệ xử lý nước thải ổn định bằng vi sinh vật với Bộ lọc sinh học hiếu khí (W-BAF).\n👉 Tỷ lệ cắt ngang bề mặt cực cao và diện tích lọc siêu lớn.\n👉 Nano-Tech Bio-Tech Bio Block được làm bằng các hạt gốm và hoàn toàn trơ.\n👉 Bao gồm 2 block kích thước 10x10x2,5 (cm).\n#redsea_ab+ #redseasalt #red_sea_salt\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#skimmer #skimmerboyu #skimmer_boyu #skimmernano70 #skimmer_nano_70 #skimmermini #skimmer_mini #skimmerae301 #skimmer_ae_301 #skimmertreo #skimmer_treo #skimmernano50 #skimmer_nano50 #skimmeraquaexcel #skimmer_aqua_excel #skimmercu5 #skimmer_cu5 #skimmersq90 #skimmer_sq90\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#bút_đo_độ_mặn #butdodoman #but_do_do_man #bútđođộmặncủanước #bút_đo_độ_mặn_của_nước #butdodomancuanuoc #but_do_do_man_cua_nuoc #máytạosóngtóclớn #máy_tạo_sóng_tóc_lớn #maytaosongtoclon #may_tao_song_toc_lon #máytạosóngjebao #máy_tạo_sóng_jebao #maytaosongjebao #may_tao_song_jebao #bioptim #skimmernano70 #skimmer_nano_70 #ốngnhòmđođộmặn #ống_nhòm_đo_độ_mặn #ongnhomdodoman #ong_nhom_do_do_man #skimmermini #skimmer_mini #skimmerqq2 #skimmer_qq2 #skimmernano50 #skimmer_nano_50 #skimmeraquaexcel #skimmer_aqua_excel #bútđođộmặnph5trong1 #bút_đo_độ_mặn_ph_5_trong_1 #butdodomanph5trong1 #but_do_do_man_ph_5_trong_1 #thướcđođộmặnresun #thước_đo_độ_mặn_resun #thuocdodomanresun #t\n#máytạosónghồc"},{"id":"sp-25879086024","shopeeId":"25879086024","sku":"","order":60,"name":"Thức ăn cho san hô cô đặc Vastocean 100ml / Vastocean Zooplankton/ Phytoplankton","brand":"VASTOCEAN","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":167000,"maxPrice":167000,"stock":0,"variants":[{"id":"195085292021","name":"Thức ăn tổng hợp","sku":"thucantonghop","price":167000,"stock":0},{"id":"195085292020","name":"Thực vật phù du","sku":"thucvatphudu","price":167000,"stock":0},{"id":"195085292019","name":"Động vật phù du","sku":"dongvatphudu","price":167000,"stock":0}],"image":"assets/shopee/25879086024.webp","shopeeUrl":"https://shopee.vn/product/31849504/25879086024","specs":["3 phân loại","100ml","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Thức ăn cho san hô cô đặc Vastocean 100ml / Vastocean Zooplankton/ Phytoplankton\n👑 MÔ TẢ SẢN PHẨM:\n👉 Động vật phù du (có chứa luân trùng) và thực vật phù du rất cần thiết cho sự phát triển của san hô. Nó chứa axit béo không bão hòa epa DHA, axit amin, vitamin tổng hợp, chất diệp lục, carotenoids, phycocyanin và protein\n👉 QUY CÁCH ĐÓNG GÓI: 100ml/chai\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Động vật phù du được khuyến nghị dùng liều 0,5 ~ 1 ml cho mỗi 100L nước\n👉 Thực vật phù du được khuyến nghị dùng liều 2 ~ 3 ml cho mỗi 200L nước.\n👉 liều lượng có thể được pha loãng với 3 lần nước hồ cá.\n👉 tắt skimmer và máy tạo sóng trong 15 phút trước khi dùng liều."},{"id":"sp-25801643559","shopeeId":"25801643559","sku":"","order":61,"name":"Vi sinh cho hồ cá cảnh MicroBacter 7 – Brightwell Aquatics - Thức ăn vi sinh bể cá biển chai chiết","brand":"BRIGHTWELL","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":141000,"maxPrice":276000,"stock":0,"variants":[{"id":"207163831750","name":"Micro Bacter 7,Chiết 100ml","sku":"bacter7100ml","price":141000,"stock":0},{"id":"207163831753","name":"Reef BioFuel,Chiết 100ml","sku":"biofuel100ml","price":141000,"stock":0},{"id":"207163831751","name":"Micro Bacter 7,Chiết 200ml","sku":"bacter7200ml","price":276000,"stock":0},{"id":"207163831754","name":"Reef BioFuel,Chiết 200ml","sku":"biofuel200ml","price":276000,"stock":0}],"image":"assets/shopee/25801643559.webp","shopeeUrl":"https://shopee.vn/product/31849504/25801643559","specs":["4 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: VI SINH MICROBACTER 7 - BRIGHTWELL AQUATICS\n👑 MÔ TẢ SẢN PHẦM:\n👉 Vi sinh Microbacter 7 là sản phẩm của Brightwell Aquatics sử dụng cho hồ cá cảnh biển.\n👉 Sản phẩm được nhiều nhà khoa học về sinh vật biển trên thế giới tin dùng với độ đậm đặc hơn 50% so với các đối thủ cạnh tranh khác.\n👉 Sản phẩm hỗ trợ phát triển các vi khuẩn có lợi không gây bệnh cũng như enzyme tự nhiên, được thiết kế đặc biệt để thiết lập lọc sinh học trong các bể cá , giúp duy trì độ ổn định và chất lượng nước tốt nhất cho bể cá của bạn.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Lắc đều trước khi sử dụng.\n👉 Hệ thống bể dinh dưỡng vừa – cao : 5ml/100 lít nước bể sử dụng hàng ngày trong 2 tuần đầu tiên. Sau 2 tuần giảm liều để duy trì nồng độ vi sinh trong bể.\n👉 Hệ thống dinh dưỡng thấp : 5ml/200 lít nước 1-2 lần mỗi tuần. Để duy trì nồng độ ổn định trong bể không nên sử dụng quá 1 giọt/40 lít nước mỗi ngày.\n👉 Nên sử dụng sản phẩm ở nơi có luồng nước thấp."},{"id":"sp-25779083440","shopeeId":"25779083440","sku":"","order":62,"name":"Nhiệt kế đo nhiệt độ nước bể cá nước mặn - Nhiệt kế dán Boyu - nhiệt kế độ chính xác cao","brand":"BOYU","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":33000,"maxPrice":43000,"stock":16,"variants":[{"id":"207491540615","name":"Dài 14,5cm","sku":"nhietkedai","price":33000,"stock":7},{"id":"207491540614","name":"Ngắn 10,5cm","sku":"nhietkengan","price":33000,"stock":9},{"id":"207491540613","name":"Boyu dán","sku":"nhietkedanboyu","price":43000,"stock":0}],"image":"assets/shopee/25779083440.webp","shopeeUrl":"https://shopee.vn/product/31849504/25779083440","specs":["3 phân loại","Kho: 16"],"description":"👑 TÊN SẢN PHẨM: Nhiệt kế đo nhiệt độ nước bể cá Boyu\n👑 MÔ TẢ SẢN PHẨM:\n👉 Xuất sứ: Trung quốc\n👉 Nhiệt kế đô nhiệt độ nước bể cá nước mặn\n👉 Giúp bạn đo chính xác nhiệt độ nước bể cho hồ cá của bạn\n👉 Sản phẩm của hãng Boyu- chất lượng cao\n👉 Phân loại sản phẩm:\n- Nhiệt kế dán Boyu\n- Nhiệt kế ngắn 10,5cm\n- Nhiệt kế dài 14,5cm"},{"id":"sp-25705626298","shopeeId":"25705626298","sku":"","order":63,"name":"(Giá rẻ) Kẹp rong cho hồ cá biển, kẹp nhựa, kẹp rong bể thuỷ sinh","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":67000,"maxPrice":95000,"stock":10,"variants":[{"id":"197243585330","name":"Rong biển","sku":"rongbien","price":67000,"stock":10},{"id":"197243585329","name":"Kẹp rong nhựa","sku":"kepronggiare","price":95000,"stock":0}],"image":"assets/shopee/25705626298.webp","shopeeUrl":"https://shopee.vn/product/31849504/25705626298","specs":["2 phân loại","Kho: 10"],"description":"👑 TÊN SẢN PHẨM: KẸP RONG BIỂN CHO BỂ NƯỚC MẶN\n👑 MÔ TẢ SẢN PHẦM:\n👉 Hoàn toàn không chứa kim loại\n👉 Bộ sản phẩm bao gồm:\n👉 1 kẹp rong\n👉 1 hít kính"},{"id":"sp-25679084812","shopeeId":"25679084812","sku":"","order":64,"name":"Dây Dosing Silicon siêu dày chuyên cho máy châm vi lượng, nhiều màu sắc - Dây sủi Oxy, CO2","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":17000,"maxPrice":17000,"stock":63,"variants":[{"id":"178192195368","name":"1m dây vàng","sku":"daydosevang","price":17000,"stock":17},{"id":"178192195366","name":"1m dây xanh da trời","sku":"daydosexanhdatroi","price":17000,"stock":13},{"id":"178192195367","name":"1m dây xanh lá cây","sku":"daydosexanhlacay","price":17000,"stock":17},{"id":"178192195369","name":"1m dây đỏ","sku":"daydosedo","price":17000,"stock":16}],"image":"assets/shopee/25679084812.webp","shopeeUrl":"https://shopee.vn/product/31849504/25679084812","specs":["4 phân loại","Kho: 63"],"description":"👑 TÊN SẢN PHẨM: Dây Dosing Silicon siêu dày chuyên cho máy châm vi lượng, nhiều màu sắc\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kích thước ngoài: 6mm\n👉 Kích thước trong: 4mm\n👉 Chất liệu: PU (mềm)\n👉 Màu sắc: tím, đỏ , xanh lá, cam, vàng, đen\n👑 CÔNG DỤNG SẢN PHẨM\n👉 Làm đường ống dẫn cho các loại hóa chất và phân nước ứng dụng cho hồ cá biển và hồ thủy sinh.\n👉 Làm đường ống dẫn cho oxy\n👉 Làm đường ống dẫn cho hệ thống CO2"},{"id":"sp-25651954494","shopeeId":"25651954494","sku":"thanredsea","order":65,"name":"REDSEA THAN HOẠT TÍNH REEF-SPEC CARBON - REDSEA - THAN LỌC CHẤT ĐỘC BỂ NƯỚC MẶN","brand":"RED SEA","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":77000,"maxPrice":280000,"stock":16,"variants":[{"id":"217347693130","name":"50g kèm túi lọc","sku":"thanredsea50g","price":77000,"stock":5},{"id":"167962736516","name":"100g kèm túi lọc","sku":"thanredsea100g","price":145000,"stock":8},{"id":"167962736517","name":"200g kèm túi lọc","sku":"thanredsea200g","price":280000,"stock":3}],"image":"assets/shopee/25651954494.webp","shopeeUrl":"https://shopee.vn/product/31849504/25651954494","specs":["3 phân loại","Kho: 16","SKU: thanredsea"],"description":"👑 TÊN SẢN PHẨM: THAN HOẠT TÍNH REEF- SPEC CARBON REDSEA\n👑 ĐỂ LOẠI BỎ CÁC CHẤT Ô NHIỄM VÀ MÀU VÀNG TRONG NƯỚC:\n👉Liều lượng khuyến nghị của REEF-SPEC Carbon là khoảng 50 gr (100 ml) trên 200 L nước trong khoảng thời gian 1-2 tháng đối với một bể cá rạn san hô được thả vừa phải.\n👑 ĐỂ SỬ DỤNG SAU KHI DÙNG THUỐC CHỮA BỆNH:\n👉Liều lượng khuyến nghị của REEF-SPEC Carbon của Red Sea để hấp thụ dư lượng thuốc là khoảng 100 gr (200 ml) trên 200 L trong khoảng thời gian một tuần.\n👑ĐẶC ĐIỂM:\n👉Loại bỏ nhanh chóng các chất ô nhiễm hữu cơ\n👉Tổng dung lượng hấp thụ cao\n👉Lượng thải PO4 cực kì thấp\n👉Thích hợp cho cả hồ nước ngọt và nước mặn\n👑HƯỚNG DẪN SỬ DỤNG:\n👉Hoạt động hấp phụ của Carbon phụ thuộc vào sự tiếp xúc giữa Carbon với nước, do đó dòng nước vừa phải sẽ làm tăng hiệu quả.\n👉Dòng nước chảy mạnh sẽ làm giảm thời gian tiếp xúc và cản trở quá trình kết dính của các phân tử hữu cơ với Carbon.\n👉Dòng nước chảy mạnh cũng có thể làm cho các hạt mài vào nhau, giải phóng vật liệu Carbon vào nước.\n👉Rửa sạch dưới vòi nước trước khi sử dụng\n👉Do không khí bị mắc kẹt trong các lỗ rỗng nên Carbon sẽ nổi lên, do đó nên ngâm Carbon trong nước RO cho đến khi thoát hết không khí ra ngoài.\n👉Đặt Carbon ở vị trí có lưu lượng nước từ 1000-1500 l/h với mỗi 50 gr carbon."},{"id":"sp-25620255430","shopeeId":"25620255430","sku":"phaobunuocvastocean","order":66,"name":"Phao bù nước RO - Phao bù nước cho bể cá nước mặn - Phao bù nước VASTOCEAN","brand":"VASTOCEAN","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":190000,"maxPrice":190000,"stock":0,"variants":[{"id":"108319418682","name":"1 Bộ phao","sku":"phaobunuocvastocean","price":190000,"stock":0}],"image":"assets/shopee/25620255430.webp","shopeeUrl":"https://shopee.vn/product/31849504/25620255430","specs":["Hết tạm thời","SKU: phaobunuocvast"],"description":"👑 TÊN SẢN PHẨM: Phao bù nước VASTOCEAN\n👑 MÔ TẢ SẢN PHẨM\n👉 Bạn có thể đặt van phao ở bất kì vị trí nào trong bể hoặc treo ở bên ngoài bể,…\n👉 Van phao có tác dụng tự động ngăn cản hiện tượng tràn nước ở hồ cá. Lắp đặt và sử dụng van phao Vastocean cũng rất đơn giản\n👉 Thích hợp với nhiều hệ thống bể nước, bể cá. Có thể lắp đặt cho bể kính dày 14mm\n👉 Lắp đặt dễ dàng\n👉 Ngăn tràn nước.\n👉 Van phao bù nước cao cấp có một giá đỡ được làm từ Acrylic gắn trực tiếp vào bể kính."},{"id":"sp-25575088878","shopeeId":"25575088878","sku":"","order":67,"name":"Lò khử NO3 Po4 cho bể cá cảnh - lò đảo bio pellet khử no3,po4 - Lò khử WAJABABY HD-S-N60, HD-S-N70","brand":"WAJABABY","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":230000,"maxPrice":764000,"stock":1,"variants":[{"id":"207443488808","name":"MS 200ml (chiết)","sku":"Ms200ml","price":230000,"stock":1},{"id":"207443488806","name":"N60","sku":"loN60","price":640000,"stock":0},{"id":"207443488807","name":"N70","sku":"loN70","price":764000,"stock":0}],"image":"assets/shopee/25575088878.webp","shopeeUrl":"https://shopee.vn/product/31849504/25575088878","specs":["3 phân loại","Kho: 1"],"description":"👑 TÊN SẢN PHẨM: LÒ KHỬ WAJABABY HD-S-N60, HD-S-N70\n👑 MÔ TẢ SẢN PHẨM:\n👉 Lò khử WAJABABY được thiết kế cho các hồ cá cảnh biển, hồ nuôi san hô, cùng với vật liệu lọc, chúng là một phương pháp dê dàng và hiệu quả nhất để khử các chất độc trong hệ thống lọc nước mặn.\n👉 Với bộ lọc đa năng của mình, Lò khử WAJABABY có thể vận hành các vật liệu lọc khác nhau như NP Biopellets New Fomula, RowaCarbon, GFO, vật liệu khử Nitrat (NO3). Cơ chế dòng chảy đặc biệt làm tăng thời gian và bề mặt tiếp xúc giữa vật liệu lọc và các phân tử nước, giúp cho hệ thống lọc hoạt động hiệu quả nhất.\n👑 THÔNG SỐ SẢN PHẨM\n👉 WAJABABY HD-S-N60\n- Nhà sản xuất: WAJABABY\n- Mã sản phẩm:HD-S-N60\n- Công suất bơm: 5w\n- Dùng cho bể 200-:-500l\n- Dung tích chứa vật liệu khử: 100-:-1000ml\n👉 WAJABABY HD-S-N70\n- Nhà sản xuất: WAJABABY\n- Mã sản phẩm:HD-S-N70\n- Công suất bơm: 15w\n- Dùng cho bể 600-:-1200l\n- Dung tích chứa vật liệu khử: 100-:-2000ml"},{"id":"sp-25561028251","shopeeId":"25561028251","sku":"","order":68,"name":"Lõi DI TDS Removal Chất Lượng Cao, Khử Khoáng Kim Loại Nặng (chỉ nên dùng sau RO)","brand":"BO AQUARIUM","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":167000,"maxPrice":673000,"stock":93,"variants":[{"id":"232487186212","name":"180gram vật liệu","sku":"DI200g","price":167000,"stock":52},{"id":"232487186211","name":"Vỏ + vật liệu","sku":"comboDI","price":292000,"stock":15},{"id":"232487186213","name":"1000g vật liệu","sku":"DI1000g","price":673000,"stock":26}],"image":"assets/shopee/25561028251.webp","shopeeUrl":"https://shopee.vn/product/31849504/25561028251","specs":["3 phân loại","Kho: 93"],"description":"TÊN SẢN PHẨM: LÕI TDS REMOVAL\n👑MÔ TẢ SẢN PHẦM:\n👉 Lõi Tds Removal có tác dụng lọc sạch nước sau màng RO đưa TDS về 0ppm Để pha muối cho hồ cá biển hoặc tạo nước tinh khiết cho hồ cá tép\n👉 Khử Kim loại nặng bằng ion hoá đảm bảo nước không còn tạp chất, tinh sạch nhất\n👉 Loại bỏ Sodium, Calcium, Sulfates, Alkalinity, Chlorides, Carbon dioxide & Silica mà màng lọc RO chưa lọc sạch được.\n👑 200gram tương đương 1 lần thay vật liệu lõi TDS\n👑 1000gram tương đương 5 lần thay vật liệu lõi TDS"},{"id":"sp-25516247556","shopeeId":"25516247556","sku":"hopkeodo","order":69,"name":"Keo dán rêu, dán san hô cho bể thủy sinh, bể cá biển- ADHESIVE ( đỏ, 1 hộp 25 tuýp )","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":366000,"maxPrice":366000,"stock":0,"variants":[{"id":"127854513067","name":"Mặc định","sku":"hopkeodo","price":366000,"stock":0}],"image":"assets/shopee/25516247556.webp","shopeeUrl":"https://shopee.vn/product/31849504/25516247556","specs":["Hết tạm thời","SKU: hopkeodo"],"description":"👑 TÊN SẢN PHẨM: KEO DÁN SAN HÔ ĐỎ\n👑 MÔ TẢ SẢN PHẨM:\n👉 Keo dán rêu Adhesive có thể dùng để dán các loại cây thủy sinh, rêu, dương xỉ vào đá, lũa, kính mà không gây ảnh hưởng đến cây được dán và các loại cá tép trong hồ.\n👉 Ista Instant Glue có thể dán trực tiếp trong nước không cần mang ra ngoài. Keo có thể sử dụng ngay cả khi vật bị ướt.\n👉 Keo có thể dùng để dán san hô trong hồ cá biển.\n👉 Keo khô trong vài giây nên cần thao tác nhanh và chính xác.\n👉 Khi sử dụng keo dán tránh không mất thời gian để cột dây và mất thẩm mỹ, mọi việc sẽ dễ dàng hơn.\n👉 Không tan trong nước, không độc hại và gây chết cá.\n👉 An toàn tiện lợi và dễ dử dụng."},{"id":"sp-25505623459","shopeeId":"25505623459","sku":"","order":70,"name":"Vi lượng Vastocean - bổ xung Kali, iod, Strontium - tăng màu cho san hô Vastocean","brand":"VASTOCEAN","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":156000,"maxPrice":156000,"stock":13,"variants":[{"id":"232413367720","name":"Iod","sku":"iodvastocean","price":156000,"stock":0},{"id":"232413367722","name":"Kali","sku":"kalivastocean","price":156000,"stock":8},{"id":"232413367721","name":"Strontium","sku":"strovastocean","price":156000,"stock":5}],"image":"assets/shopee/25505623459.webp","shopeeUrl":"https://shopee.vn/product/31849504/25505623459","specs":["3 phân loại","Kho: 13"],"description":"👑 TÊN SẢN PHẬM: VI LƯỢNG VASTOCEAN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kali: Kali đóng một vai trò thiết yếu trong việc vận chuyển các chất dinh dưỡng san hô trong mô mềm (bao gồm các chất dinh dưỡng được cung cấp bởi zooxanthellae). Kali ảnh hưởng đáng kể đến độ kiềm của mô mềm của san hô và sự hình thành aragonit trong bộ xương của san hô. Kali có liên quan đến các protein chromo đỏ. Bổ sung 5ml/100L nước mỗi tuần.\n👉 I2: chứa i-ốt và các halogen khác có liên quan đến nhiều quá trình sinh học, một trong số đó là sản xuất các sắc tố màu hồng trong mô mềm của san hô.\nCác halogen hoạt động như chất chống oxy hóa hóa trong mô mềm san hô, làm giảm khả năng mất màu của san hô.\nỞ điều kiện môi trường nước của hồ cá biển nhân tạo các nguyên tố này bị cạn kiệt nhanh chóng do quá trình oxy hóa và quá trình phản ứng với các chất khác.\nIốt và brom có liên quan đến protein chromo màu hồng (pocciloporin). Theo hàm lượng i-ốt trong bể, bổ sung 5ML / 100L mỗi tuần để i-ốt đạt mức bình thường trong bể cá\n👉 Strontium: Bổ sung strontium lý tưởng về mặt sinh học cho bể cá rạn san hô\n👑 Sản phẩm đóng gói chai 125ml\n👉 Tạo ra môi trường giống tự nhiên cho bể cá\n👉 Cung cấp chủ yếu strontium và carbon dioxide ở dạng tự nhiên và sinh học\n👉 Không làm xáo trộn cân bằng ion (ngược lại với việc bổ sung strontium clorua)\n👉 Chỉ các chất tự nhiên được hình thành khi hòa tan: không chelat, không phốt phát, không nitrat\n👑 Mỗi tuần bổ sung 5ML / 100L"},{"id":"sp-25501956198","shopeeId":"25501956198","sku":"","order":71,"name":"RED STARFISH - Ống cho cá ăn - Vòng cho cá ăn","brand":"RED STARFISH","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":167000,"maxPrice":201000,"stock":8,"variants":[{"id":"240051138775","name":"Ống 50","sku":"ongchoan50","price":167000,"stock":8},{"id":"240051138774","name":"Ống 70","sku":"ongchoan70","price":201000,"stock":0}],"image":"assets/shopee/25501956198.webp","shopeeUrl":"https://shopee.vn/product/31849504/25501956198","specs":["2 phân loại","Kho: 8"],"description":"👑 TÊN SẢN PHẨM: VÒNG CHO CÁ ĂN RED STARFISH\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sản phẩm vòng giữ thức ăn cho cá là một thiết bị hữu ích giúp giữ cho thức ăn tập trung ở một ví trí và không bị trôi lềnh bềnh trong hồ cá, giúp giảm thiểu lượng thức ăn dư thừa, giảm thiểu sự phát triển của tảo và bảo vệ chất lượng nước trong hồ.\n👉 Sản phẩm có 2 kích thước\n👉 RF-50 : đường kính 5 cm , cao 10 cm\n👉 RF 70 : đường kính 7cm , Cao 10 cm"},{"id":"sp-25472833131","shopeeId":"25472833131","sku":"","order":72,"name":"Test chỉ số nước san hô, bể cá biển Yier độ chính xác cao","brand":"BOYU","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":174000,"maxPrice":242000,"stock":1,"variants":[{"id":"217418848957","name":"PH","sku":"yierph","price":174000,"stock":1},{"id":"217418848960","name":"KH","sku":"yierkh","price":186000,"stock":0},{"id":"217418848958","name":"NO3","sku":"yierno3","price":186000,"stock":0},{"id":"217418848959","name":"PO4","sku":"yierpo4","price":186000,"stock":0},{"id":"217418848961","name":"CA","sku":"yierphca","price":242000,"stock":0},{"id":"217418848962","name":"MG","sku":"yiermg","price":242000,"stock":0}],"image":"assets/shopee/25472833131.webp","shopeeUrl":"https://shopee.vn/product/31849504/25472833131","specs":["6 phân loại","Kho: 1"],"description":"👑 TÊN SẢN PHẨM: SKIMMER BOYU WG-308, WG-310\n👑 MÔ TẢ SẢN PHẨM:\n👉 Test chỉ số nước san hô, bể cá biển Yier độ chính xác cao!\n👉 Việc test chỉ số nước rất quan trong trong việc chăm sóc san hô của bạn chúng giúp việc kiểm soát chất lượng nước tốt hơn với giá thành thực sự tốt, độ chính xác cao và tin cậy\n👉 Bộ test bao gồm các chỉ số:\nPH\nNo3 80-100 lần đo\nPo4 80-100 lần đo\nKH 50-60 lần đo\nCa 50 -60 lần đo\nMg 50 -60 lần đo\n👉 Độ chính xác cao, giá rẻ giúp bạn giảm thiếu chi phí duy trì bể hàng tháng\n👉 Bạn không cần lo lắng về chất lượng của yier sản phẩm được phân phối chính hãng bởi BO Aquarium"},{"id":"sp-25451957022","shopeeId":"25451957022","sku":"","order":73,"name":"Lưới chống nhảy - Chắn cá nhảy cho bể cá cảnh, bể san hô, bể nước biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":77000,"maxPrice":88000,"stock":2,"variants":[{"id":"177962785922","name":"Bộ kẹp 2 cái","sku":"kepluoi2","price":77000,"stock":0},{"id":"177962785924","name":"Lưới 100x50","sku":"luoi100x50","price":77000,"stock":2},{"id":"177962785923","name":"Lưới 100x60","sku":"luoi100x60","price":88000,"stock":0}],"image":"assets/shopee/25451957022.webp","shopeeUrl":"https://shopee.vn/product/31849504/25451957022","specs":["3 phân loại","Kho: 2"],"description":"👑 TÊN SẢN PHẨM: LƯỚI CHỐNG CÁ NHẢY\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kẹp mika chất lượng cao\n👉 Lưới cước siêu bền bỉ (3 kích thước: 100cm x 50cm, 100cmx60cm, 100cmx100cm, 100cmx200cm)\n👉 Chức năng: Bằng cách lắp đặt lưới chống nhảy cho bể cá đứng, có thể ngăn chặn hiệu quả thói quen nhảy của cá nhảy ra khỏi bể, bảo vệ tính mạng của cá, tránh thất thoát vốn và tài sản do cái chết của cá.\n👑 Lưu ý:\n👉 Quý khách muốn đặt tấm 100x100 xin vui lòng đặt 2 tấm 100x50\n👉 Quý khách muốn đặt tấm100x200 xin vui lòng đặt 4 tấm 100x50"},{"id":"sp-25401651556","shopeeId":"25401651556","sku":"Testsalifer","order":74,"name":"BỘ TEST SALIFERT KIỂM TRA CÁC CHẤT TRONG BỂ CÁ - TEST NƯỚC BỂ CÁ MẶN","brand":"SALIFERT","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":336000,"maxPrice":505000,"stock":1,"variants":[{"id":"241465533109","name":"PH","sku":"PH","price":336000,"stock":1},{"id":"176230050633","name":"Kiềm - ALK/KH","sku":"KH","price":392000,"stock":0},{"id":"176230050632","name":"Nitrate - NO3","sku":"NO3","price":448000,"stock":0},{"id":"176230050631","name":"Photphate - PO4","sku":"PO4","price":448000,"stock":0},{"id":"176230050634","name":"Calcium - CA","sku":"CA","price":482000,"stock":0},{"id":"176230050630","name":"Magiesium - MG","sku":"MG","price":505000,"stock":0}],"image":"assets/shopee/25401651556.webp","shopeeUrl":"https://shopee.vn/product/31849504/25401651556","specs":["6 phân loại","Kho: 1","SKU: Testsalifer"],"description":"👑 TÊN SẢN PHẨM: TEST ĐA LƯỢNG SALIFERT\n👑 MÔ TẢ SẢN PHẨM:\n👑 Các bộ kiểm tra Salifert được nhập khẩu chính hãng, chính ngạch.\n👑 Đảm báo chất lượng hàng hóa so với các bộ kiểm tra trôi nổi trên thị trường.\n👉 Test NO3\n👉 Test PO4\n👉 Test KH\n👉 Test MG\n👉 Test CA"},{"id":"sp-25235735969","shopeeId":"25235735969","sku":"","order":75,"name":"Nam châm chà hồ, cạo rêu bể cá mini cao cấp YEE, nam châm cạo rêu cho bể kính 10 ly","brand":"YEE","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":123000,"maxPrice":145000,"stock":0,"variants":[{"id":"197786709790","name":"3,5x3,5cm kính 6mm","sku":"caoreuyee6","price":123000,"stock":0},{"id":"197786709791","name":"3,5x3,5cm kính 10mm","sku":"caoreuyee10","price":145000,"stock":0}],"image":"assets/shopee/25235735969.webp","shopeeUrl":"https://shopee.vn/product/31849504/25235735969","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Nam châm chà hồ, cạo rêu bể cá mini cao cấp YEE\n👑 MÔ TẢ SẢN PHẨM:\n👉 Mẫu vuông : 3,5 x 3,5cm dành cho bể kính 10mm\n👉 Mẫu vuông : 3,5 x 3,5cm dành cho bể kính 6mm\n👉 Đặc điểm :Kích thước nhỏ dùng phù hợp với các bể mini, nano.\n👉 Thiết kế màu sắc thẩm mĩ.\n👉 Lực từ hút mạnh vệ sinh hiệu quả.\n👉 Mặt bằng chải nhựa đặt trong để cọ rêu tảo , mặt bằng chải mềm đặt bên ngoài để cọ , lau bụi, vết bẩn."},{"id":"sp-25229092582","shopeeId":"25229092582","sku":"","order":76,"name":"Đèn UV Diệt Khuẩn ENERG 36W - Đèn UV Cao cấp 360% cho bể cá cảnh - Đèn UV có chắn sáng","brand":"ENERG","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":280000,"maxPrice":448000,"stock":0,"variants":[{"id":"226309548042","name":"UV 5W","sku":"uvenerg5w","price":280000,"stock":0},{"id":"232769204924","name":"UV 7W","sku":"uvenerg7w","price":336000,"stock":0},{"id":"232769204925","name":"UV 9W","sku":"uvenerg9w","price":392000,"stock":0},{"id":"232769204926","name":"UV 11W","sku":"uvenerg11w","price":448000,"stock":0}],"image":"assets/shopee/25229092582.webp","shopeeUrl":"https://shopee.vn/product/31849504/25229092582","specs":["4 phân loại","36W","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Đèn UV cao cấp ENERG\n👑 MÔ TẢ SẢN PHẨM:\n👉 Đèn UV Diệt Khuẩn ENERG là đèn UV chất lượng đặt bên trong hồ cá, có lớp bảo vệ 360 độ. Đảm bảo nước lưu thông qua đèn UV và không ảnh hướng đến vi sinh vật. Buồng sáng phát ra các tia UV-C giúp tiêu diệt các loại tảo, vi khuẩn, virus và mầm bệnh trong nước, giúp nước luôn trong sạch và cá tép khỏe mạnh.\n👉 Đèn có bộ điều chỉnh tự do thiết lập thời gian. Tránh tiếp xúc lâu dài\n👉 Bao gồm các mẫu:\nĐèn UV 5W kèm điều khiển và chắn sáng 360\nĐèn UV 7W kèm điều khiển và chắn sáng 360\nĐèn UV 9W kèm điều khiển và chắn sáng 360\nĐèn UV 11W kèm điều khiển và chắn sáng 360\n👑 CÔNG DỤNG:\n👉 Diệt tảo, diệt khuẩn, khử trùng nước\n👉 Làm sạch chất lượng nước\n👉 Bao bọc bởi lớp vỏ nhựa bên ngoài chống va đập\n👉 Tiết kiệm điện, hiệu năng cao, ứng dụng tót\n👉 Thiết kế nhỏ gọn, tích hợp thêm bảng điều khiển sử dụng dễ dàng\n👉 Tuổi thọ lâu dài\n👑 LƯU Ý:\n- Ngắt điện khi thiết bị bị hở, lỗi, không hoạt động\n- Đặt xa tầm tay trẻ em\n- Không để thiết bị trên mặt nước, không để ánh sáng tia UV của đèn tiếp xúc trực tiếp với mắt\n- Không để thiết bị trực tiếp vào bể cá"},{"id":"sp-25151644095","shopeeId":"25151644095","sku":"","order":77,"name":"Thức ăn vi sinh Reef BioFuel - Brightwell Aquatics -Thức ăn vi sinh cho hồ cá biển","brand":"BRIGHTWELL","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":141000,"maxPrice":276000,"stock":0,"variants":[{"id":"148437847374","name":"Micro Bacter 7,Chiết 100ml","sku":"bacter7100ml","price":141000,"stock":0},{"id":"148437847377","name":"Reef BioFuel,Chiết 100ml","sku":"biofuel100ml","price":141000,"stock":0},{"id":"148437847375","name":"Micro Bacter 7,Chiết 200ml","sku":"bacter7200ml","price":276000,"stock":0},{"id":"148437847378","name":"Reef BioFuel,Chiết 200ml","sku":"biofuel200ml","price":276000,"stock":0}],"image":"assets/shopee/25151644095.webp","shopeeUrl":"https://shopee.vn/product/31849504/25151644095","specs":["4 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: THỨC ĂN VI SINH REEF BIOFUEL BRIGHTWELL AQUATICS\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thức ăn vi sinh Reef BioFuel là nguồn dinh dưỡng cho vi sinh Microbacter7, Nguồn carbon để thúc đẩy quá trình giảm phốt phát và nitrat tự nhiên nhanh chóng trong tất cả các thủy cung biển và rạn san hô\n👉 Thức ăn vi sinh Reef BioFuel giúp duy trì một bể cá biển cân bằng chất dinh dưỡng bằng cách cho phép người chơi tăng cường tốc độ phát triển và sinh sản của vi sinh vật có lợi.\n👉 Hỗ trợ việc khử phosphat và Nitơ, đặc biệt có lợi với những bể có số lượng lớn sinh vật.\n👉 Thay thế cho “phương pháp vodka” bằng một phương pháp an toàn về mặt sinh học.\n👉 Khuyến khích sinh sản của sinh vật phù du (một nguồn thức ăn quan trọng cho động vật không xương sống như san hô).\n👉 Kích thích polyp mở rộng ở tất cả các san hô.\n👉 Có thể được sử dụng để giúp đẩy nhanh quá trình lọc sinh học trong các thiết lập mới.\n👉 Các nghiên cứu hải dương học đã chỉ ra rằng có tới 90% cacbon hữu cơ hòa tan có trong nước biển có thể được vi khuẩn phiêu sinh (thực vật phù du) đồng hóa thành sinh khối mới. Sự đồng hóa chất dinh dưỡng này đồng thời loại bỏ nitơ (dưới dạng amoniac, nitrit và nitrat) và phốt pho (dưới dạng photphat) khỏi nước.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Lắc đều trước khi sử dụng\n👉 Đối với hệ thống bể dinh dưỡng cao – trung bình : Sử dụng 5ml cho ~200 lít sử dụng hàng ngày. Theo dõi nồng độ phosphate và nitrate với các dụng cụ test chính xác. Khi các nồng độ nitrae và phosphate giảm chuyển sang liều dùng cho hệ thống bể dinh dưỡng thấp (dưới đây)\n👉 Đối với hệ thống bể dinh dưỡng thấp : Sử dụng 5ml cho ~400 lít nước bể hàng ngày. Các bạn có thể giảm liều dùng xuống 50% để duy trì nồng độ ổn định trong bể.\n👑 CẢNH BÁO: ĐỂ XA TẦM TAY TRẺ EM"},{"id":"sp-25100950442","shopeeId":"25100950442","sku":"","order":78,"name":"VIBRANT - Vi sinh diệt rêu hồ cá biển - Vibrant chiết lẻ - Diệt rêu bể cá biển","brand":"VIBRANT","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":169000,"maxPrice":337000,"stock":0,"variants":[{"id":"194748561704","name":"Vibrant,50 ml","sku":"vibrant50ml","price":169000,"stock":0},{"id":"194748561705","name":"Vibrant,100ml","sku":"vibrant100ml","price":337000,"stock":0}],"image":"assets/shopee/25100950442.webp","shopeeUrl":"https://shopee.vn/product/31849504/25100950442","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: VI SINH DIỆT RÊU VIBRANT\n👑 MÔ TẢ SẢN PHẨM:\n👉 Vibrant là vi sinh hồ cá dạng lỏng mang tính cách mạng mới.\n👉 Bạn có thể tạm biệt tảo, nước đục và bể cá bẩn thỉu, cáu kỉnh đó và chào tạm biệt bể cá lấp lánh, trong vắt, không có tảo, sống động mà bạn hằng mong muốn!\n👑 LIỀU LƯỢNG:\n👉 Duy trì: Để bể cá được chăm sóc tốt, sạch sẽ, hãy thêm 1ml Vibrant vào mỗi 10 gallon nước bể cá 2 tuần một lần.\n👉 Diệt rêu: Đối với bể cá bẩn hơn, hãy thêm 1ml Vibrant vào 10 gallon nước bể cá mỗi tuần một lần.\n👉 Không cần phải ngừng sử dụng bất kỳ bộ lọc nào trong khi sử dụng Vibrant.\n👉 Vibrant an toàn với tất cả các loài cá, san hô và động vật không xương sống.\n👉 Vibrant hoạt động khác nhau trong mỗi bể cá. Một số người thấy kết quả gần như ngay lập tức và một số người sẽ phải thực hiện nhiều phương pháp điều trị để nó phát huy tác dụng. Nếu liều đầu tiên đánh gục nó, tuyệt vời! Nếu không, hãy làm theo lịch dùng thuốc và sớm muộn gì bạn cũng sẽ có một bể Vibrant sạch sẽ\n👑 THÀNH PHẦN:\n👉 95% hỗn hợp vi khuẩn được nuôi cấy\n👉 1% Axit amin (Axit Aspartic)\n👉 0,5% giấm\n👉 3.5% RO / DI Nước\n👑 LƯU Ý: LẮC ĐỀU VÀ BẢO QUẢN LẠNH SAU KHI SỬ DỤNG."},{"id":"sp-25052304262","shopeeId":"25052304262","sku":"","order":79,"name":"Vỉ nhựa lót đáy bể lọc dưới, lọc tràn trên - Vỉ Nhựa Nâng Đáy Lọc - Tấm Nhựa Kê Đáy Lọc Cho Bể Cá Biển","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":14000,"maxPrice":40000,"stock":18,"variants":[{"id":"194783096915","name":"Combo 2 chân nhựa","sku":"combo2chan","price":14000,"stock":13},{"id":"194783096914","name":"Tấm nhựa 21x27","sku":"tamnhua17x25","price":40000,"stock":5}],"image":"assets/shopee/25052304262.webp","shopeeUrl":"https://shopee.vn/product/31849504/25052304262","specs":["2 phân loại","Kho: 18"],"description":"👑 TÊN SẢN PHẨM: VỈ Nhựa Nâng Đáy Lọc Bể Cá - Tấm Nhựa Kê Đáy Lọc\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sử dụng để kê cao đáy bể lọc giúp cho đáy bể thông thoáng và không bị tích trữ vi khuẩn có hại.\n👉 Sử dụng nhựa siêu bền, tải trọng cao, không sợ bị sập gãy như các loại tấm kê khác.\n👉 Có thể kết nối các tấm kê đáy với nhau tạo thành 1 tấm vững chắc.\n👉 Lưu ý: Sản phẩm tấm nhựa kê đáy chưa bao gồm chân nhựa đi kèm, cần phải mua riêng chân nhựa.\nXuất xứ: Trung quốc"},{"id":"sp-25009565184","shopeeId":"25009565184","sku":"","order":80,"name":"Cảm tỏi AMF, Thức ăn cá AMF, Cám cao cấp cho cá cảnh nước mặn","brand":"AMF","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":190000,"maxPrice":190000,"stock":7,"variants":[{"id":"138847336491","name":"Cám tỏi C6 hộp","sku":"camtoiC6","price":190000,"stock":7}],"image":"assets/shopee/25009565184.webp","shopeeUrl":"https://shopee.vn/product/31849504/25009565184","specs":["Kho: 7"],"description":"👑 TÊN SẢN PHẨM: CÁM TỎI AMF\n👑 MÔ TẢ SẢN PHẨM\n👉 Cám cá AMF - Cám cao cấp cho cá cảnh nước mặn\n👉 Thành phần protein, tảo Spirulina cao, Cám có tinh dầu tỏi, có thể cho cá ăn với 1 lượng nhỏ thức ăn nhưng cá vẫn phát triển khoẻ mạnh,\n👉 Cám C6: Cám có tinh dầu tỏi, cỡ hạt khoảng 1,5mm cho cá có kích thước khoảng 4-:-6cm ( hộp 70gr )"},{"id":"sp-25002054390","shopeeId":"25002054390","sku":"ocamdieukhien","order":81,"name":"Ổ cắm cảm biến nhiệt chiller, sưởi chuyên dụng cho hồ cá cảnh biển - Ổ cắm 2 chiều - Dotech chuẩn EU","brand":"DOTECH","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":437000,"maxPrice":437000,"stock":17,"variants":[{"id":"214776531222","name":"Mặc định","sku":"ocamdieukhien","price":437000,"stock":17}],"image":"assets/shopee/25002054390.webp","shopeeUrl":"https://shopee.vn/product/31849504/25002054390","specs":["Kho: 17","SKU: ocamdieukhien"],"description":"👑 TÊN SẢN PHẨM: Ổ CẮM CẢM BIẾN NHIỆT CHILLER 2 CHIỀU - DOTECH\n👑 MÔ TẢ SẢN PHẨM:\n👉 Ổ cắm cảm biến nhiệt chính xác cao có đầu dò nhựa chuyên dụng cho bể cá cảnh dùng để bật tắt sưởi hoặc chiller.\n👉 Bật tắt thiết bị theo nhiệt độ\n👉 Độ chính xác cao\n👉 Đầu dò bằng nhựa\n👉 Màn hình công nghệ Panel hiển thị sắc nét\n👉 Thích hợp với mọi loại phích cắm\n👉 Sản phẩm có thể bật tắt thiết bị kết nối dựa theo nhiệt độ môi trường được cài đặt trước.\n👉 Tính năng sản phẩm\n👉 Màn hình hiển thị được trang bị mang công nghệ Panel cho chất lượng thông số hiển thì sắc nét, tính thẩm mỹ cao.\n👉 Ổ cắm cảm biến nhiệt độ AC112 có thể cài đặt thời gian trễ bật tắt thiết bị trong khoảng 0-150s giúp bạn tự cài đặt khoảng trễ bật tắt thiết bị sao cho phù hợp mục đích sử dụng\n👉 Ổ cắm cảm biến nhiệt độ AC112 trang bị lỗ cắm Universal có thể tương thích với mọi loại phích cắm.\n👉 Chuẩn phích cắm EU"},{"id":"sp-25002053163","shopeeId":"25002053163","sku":"","order":82,"name":"SUNSUN Heater GR Series | Sưởi Điện Tử SUNSUN Cho Bể Cá Cảnh | Tự Động Chỉnh Nhiệt - Chống Cháy - LED Hiển Thị Nhiệt Độ","brand":"SUNSUN","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":224000,"maxPrice":324000,"stock":0,"variants":[{"id":"235842879061","name":"50W","sku":"gr50","price":224000,"stock":0},{"id":"235842879062","name":"100W","sku":"gr100","price":258000,"stock":0},{"id":"235842879063","name":"200W","sku":"gr200","price":280000,"stock":0},{"id":"235842879064","name":"300W","sku":"gr300","price":302000,"stock":0},{"id":"235842879065","name":"500W","sku":"gr500","price":324000,"stock":0}],"image":"assets/shopee/25002053163.webp","shopeeUrl":"https://shopee.vn/product/31849504/25002053163","specs":["5 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: SUNSUN HEATER GR SERIES - Sưởi Điện Tử SUNSUN Cho Bể Cá Cảnh\n👑 MÔ TẢ SẢN PHẨM:\n✔ Thương hiệu: SUNSUN\n✔ Quy cách: 1 cây sưởi, model tuỳ chọn\n✔ Đặc điểm & Công dụng:\n👉 Sưởi thế hệ mới SUNSUN Heater GR Series sử dụng chip điều khiển điện tử, kiểm soát nhiệt độ chính xác, an toàn và hiệu quả hơn so với thanh sưởi truyền thống.\n👉 Tự động theo dõi và ổn định ở nhiệt độ mong muốn. Khi đạt đến nhiệt độ cài đặt, điều khiển điện tử sẽ tự động tắt, giúp tiết kiệm năng lượng và an toàn.\n👉 Có nhiều đầu dò nhiệt độ bên trong để ngăn ngừa thanh nhiệt quá nóng hoặc không nóng.\n👉 Thủy tinh chống nổ bằng thạch anh dày, chịu nhiệt cao và chống ăn mòn.\n👉 Dây đốt nóng bằng crom niken. Khả năng dẫn nhiệt tốt, tốc độ làm nóng nhanh và ổn định hơn, tuổi thọ lâu dài.\n👉 Màn hình LED báo & kiểm soát theo thời gian thực nhiệt độ hiện tại của bể cá.\n👉 Vỏ bảo vệ bằng nhựa ABS ngăn cá bị bỏng vảy và tránh bị hư hỏng sưởi do tác động bên ngoài.\n👉 Điều chỉnh nhiệt độ sưởi từ bên ngoài bể cá, an toàn và tiện lợi.\n👉 Khoảng nhiệt độ sưởi từ 18-34°C.\n👉 Thông số sản phẩm rõ ràng, nhiều size, nhiều lựa chọn.\n✔ Phân loại:\n.... Model ...... Công suất ..... Kích thước ... Dùng cho bể ...... Nhiệt độ sưởi\n◙ GR-50B ........ 50W ......... 30x165mm ........ ≤ 50L ................. 18-34°C\n◙ GR-100B ..... 100W ........ 30x165mm ........ ≤ 80L ................. 18-34°C\n◙ GR-200B ..... 200W ........ 30x215mm ........ ≤ 150L ............... 18-34°C\n◙ GR-300B ..... 300W ........ 30x275mm ........ ≤ 250L ............... 18-34°C\n◙ GR-500B ..... 500W ........ 30x325mm ........ ≤ 350L ............... 18-34°C\n👑 HƯỚNG DẪN CÀI ĐẶT:\n👉 Để sưởi chìm hoàn toàn trong nước, và gắn cố định vào thành hồ.\n👉 Kiểm tra lại sưởi đã ngập hoàn toàn chưa, sau đó cắm điện.\n👉 Nhấn giữ nút \"SET\" 3s, khi thấy đồng hồ điện tử trên thanh sưởi nhấp nháy ta bắt đầu bấm nút \"SET\" nhảy đến nhiệt độ mong muốn, sau đó tiếp tục nhấn \"SET\" 3s để khoá nhiệt độ đã cài đặt.\n→ Lưu ý: sưởi chỉ hoạt động khi nhiệt độ bạn cài đặt lớn hơn nhiệt độ nước trong hồ\nVD:\n1. Nhiệt độ hồ đang 25°C, bạn setup nhiệt độ sưởi 30°C, thì sưởi sẽ hoạt động và dần đạt đến 30°C sẽ tự động ngắt.\n2. Nhiệt độ hồ đang 29°C, bạn setup sưởi 26°C, thì sưởi sẽ không hoạt động. Vì mặc định cảm biến điện tử đã báo dư nhiệt.\n👉 Chú ý khi sử dụng sưởi:\n1. Để tránh xa tầm tay trẻ em.\n2. Đặt thân sưởi chìm hoàn toàn trong nước nơi có dòng chảy lưu thông.\n3. Hãy tắt nguồn và để nguội thanh sưởi ít nhất 10 phút trước khi thay nước bể cá, hay tháo lắp vệ sinh sưởi.\n4. Tuyệt đối không bật sưởi khi không có nước."},{"id":"sp-24952055088","shopeeId":"24952055088","sku":"ABCD","order":83,"name":"BỘ SẢN PHẨM 50ML TRACE COLORS ABCD CHO HỒ CÁ BIỂN REDSEA - TĂNG MÀU CHO SAN HÔ","brand":"RED SEA","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":280000,"maxPrice":617000,"stock":0,"variants":[{"id":"194813174797","name":"4 x 30ml","sku":"abcd30ml","price":280000,"stock":0},{"id":"194813174798","name":"4 x 50ml","sku":"abcd50ml","price":392000,"stock":0},{"id":"98889903240","name":"4 x 100ml","sku":"abcd100ml","price":617000,"stock":0}],"image":"assets/shopee/24952055088.webp","shopeeUrl":"https://shopee.vn/product/31849504/24952055088","specs":["3 phân loại","50ML","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: BỘ SẢN PHẨM TRACE COLORS ABCD REDSEA\n👑 MÔ TẢ SẢN PHẨM:\n👉 TRACE COLORS A | B | C | D Cung cấp 31 nguyên tố vi lượng theo nhu cầu của san hô . Gồm 4 sản phẩm ( 4 x 30ml, 4 x 50ml ) :\n👉 A - Halogens (I2, Br2, F2)\n👉 B - Kali & Boron\n👉 C - Fe & 7 kim loại bổ sung\n👉 D - 18 Nguyên tố Trace Bioactive\n👉 TRACE COLORS A | B | C | D Các chất bổ sung chứa 31 yếu tố vi lượng có trong bộ xương , mô mềm của tất cả các loài san hô.\n👉 Các yếu tố trong mỗi chất bổ sung có liên quan đến chức năng sinh học và có liên quan đến việc sản xuất các sắc tố màu đặc trưng (Hồng, Đỏ, Xanh / Vàng và Tím / Xanh) trong mô mềm của san hô.\n👑 Liều lượng sử dụng trung bình hàng ngày cho hồ 100Lit : 5 giọt/lọ"},{"id":"sp-24931965475","shopeeId":"24931965475","sku":"rongbienseaveggies","order":84,"name":"Rong biển khô cho cá cảnh biển Sea Veggies - Thức ăn cho dòng tang","brand":"TWO LITTLE FISHIES","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":67000,"maxPrice":67000,"stock":0,"variants":[{"id":"128968949708","name":"Mặc định","sku":"rongbienseaveggies","price":67000,"stock":0}],"image":"assets/shopee/24931965475.webp","shopeeUrl":"https://shopee.vn/product/31849504/24931965475","specs":["Hết tạm thời","SKU: rongbienseaveg"],"description":"👑 TÊN SẢN PHẨM: THỨC ĂN RONG KHÔ CHO CÁ BIỂN SEA VEGGIES\n👑 MÔ TẢ SẢN PHẨM:\n👉 Rong tổng hợp bổ sung tỏi chuyên dụng cho cá dòng tang.\n👉 Cung cấp đầy đủ chất dinh dưỡng, an toàn cho bể cá. Không làm tăng N,P\n👉 Là thức ăn cho cá biển có nguồn gốc thực vật, phù hợp cho các dòng cá ăn thực vật.\n👉 Rong biển chuyên dụng dành cho cá cảnh,cá biển,đầy đủ dinh dưỡng và an toàn cho cá\n👉 Miếng kích thước 5x7cm\n👉 Gói 50 miếng."},{"id":"sp-24930984181","shopeeId":"24930984181","sku":"hitkinh","order":85,"name":"Hít kính dạng cốc hút- hít kính cố định","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":17000,"maxPrice":17000,"stock":5,"variants":[{"id":"250857114384","name":"Mặc định","sku":"hitkinh","price":17000,"stock":5}],"image":"assets/shopee/24930984181.webp","shopeeUrl":"https://shopee.vn/product/31849504/24930984181","specs":["Kho: 5","SKU: hitkinh"],"description":"👑 TÊN SẢN PHẨM: Hít kính dạng cốc hút - hít kính cố định\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu nhựa trong thẩm mỹ cao\n👉 Chân hít bằng cao su non đàn hồi tốt hít kính chặt\n👉 Dễ dàng sử dụng và vệ sinh"},{"id":"sp-24925905772","shopeeId":"24925905772","sku":"","order":86,"name":"(Siêu rẻ) Ống cho cá ăn trong suốt - Ống cho cá ăn Acrylic - Ống cho cá ăn hít kính","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":43000,"maxPrice":77000,"stock":61,"variants":[{"id":"168166438106","name":"Trụ tròn nhỏ","sku":"trutronnho","price":43000,"stock":4},{"id":"168166438108","name":"Hình vuông nhỏ","sku":"ongchunhat","price":51000,"stock":12},{"id":"254155342729","name":"Tròn có đế","sku":"troncode","price":51000,"stock":9},{"id":"168166438107","name":"Trụ tròn to","sku":"trutronto","price":51000,"stock":18},{"id":"254155342730","name":"Vuông có đế","sku":"vuongcode","price":51000,"stock":9},{"id":"254155342728","name":"Hình vuông to","sku":"ongchunhato","price":77000,"stock":9}],"image":"assets/shopee/24925905772.webp","shopeeUrl":"https://shopee.vn/product/31849504/24925905772","specs":["6 phân loại","Kho: 61"],"description":"👑 TÊN SẢN PHẨM: ỐNG CHO CÁ ĂN ACRYLIC\n👑 MÔ TẢ SẢN PHẨM:\n👉 Vòng cho cá ăn với nút hít giữ vào thành bể, nổi trên mặt nước và có thể tự nâng hạ theo mực nước, giúp bạn thuận tiện hơn khi cho cá ăn;\n👉 Với vòng cho cá ăn này, bạn có thể cho cá ăn ngay mà không cần tắt máy bơm nước, thức ăn cho cá sẽ không nổi tràn khắp mặt hồ mà tập trung tại một vị trí;\n👉 Thích hợp để cho ăn các loại thức ăn nổi, không phù hợp cho thức ăn chìm. Tránh làm đục nước, giữ chất lượng nước tốt hơn trong bể.\n👉 Đặt thức ăn vào vòng tròn, sản phẩm sẽ ngăn không cho thức ăn nổi tràn xung quanh hồ.\n👑 PHÂN LOẠI\n👉 Trụ tròn Acrylic nhỏ: 6.8x6.5 cm\n👉 Trụ tròn Acrylic lớn: 6.8x8 cm\n👉 Hình vuông Acrylic: 10x3,9cm"},{"id":"sp-24923000050","shopeeId":"24923000050","sku":"","order":87,"name":"Vi sinh Bacter 7 đậm đặc chất lượng cao dùng cho bể cá biển MICROBACTER 7 – BRIGHTWELL AQUATICS","brand":"BRIGHTWELL","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":371000,"maxPrice":663000,"stock":0,"variants":[{"id":"245847556530","name":"Nguyên seal 250ml","sku":"bacter7250ml","price":371000,"stock":0},{"id":"215016750004","name":"Nguyên seal 500ml","sku":"bacter7500ml","price":663000,"stock":0}],"image":"assets/shopee/24923000050.webp","shopeeUrl":"https://shopee.vn/product/31849504/24923000050","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: VI SINH MICROBACTER 7 - BRIGHTWELL AQUATICS\n👑 MÔ TẢ SẢN PHẦM:\n👉 Vi sinh Microbacter 7 là sản phẩm của Brightwell Aquatics sử dụng cho hồ cá cảnh biển.\n👉 Sản phẩm được nhiều nhà khoa học về sinh vật biển trên thế giới tin dùng với độ đậm đặc hơn 50% so với các đối thủ cạnh tranh khác.\n👉 Sản phẩm hỗ trợ phát triển các vi khuẩn có lợi không gây bệnh cũng như enzyme tự nhiên, được thiết kế đặc biệt để thiết lập lọc sinh học trong các bể cá , giúp duy trì độ ổn định và chất lượng nước tốt nhất cho bể cá của bạn.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Lắc đều trước khi sử dụng.\n👉 Hệ thống bể dinh dưỡng vừa – cao : 5ml/100 lít nước bể sử dụng hàng ngày trong 2 tuần đầu tiên. Sau 2 tuần giảm liều để duy trì nồng độ vi sinh trong bể.\n👉 Hệ thống dinh dưỡng thấp : 5ml/200 lít nước 1-2 lần mỗi tuần. Để duy trì nồng độ ổn định trong bể không nên sử dụng quá 1 giọt/40 lít nước mỗi ngày.\n👉 Nên sử dụng sản phẩm ở nơi có luồng nước thấp."},{"id":"sp-24922831882","shopeeId":"24922831882","sku":"","order":88,"name":"Skimmer Boyu 308 - Skimmer Boyu 310 cho bể cá biển, hồ san hô - Skimmer nano","brand":"BOYU","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":448000,"maxPrice":493000,"stock":1,"variants":[{"id":"250597458998","name":"WG-308","sku":"boyuwg308","price":448000,"stock":1},{"id":"250597458999","name":"WG-310","sku":"boyuwg310","price":493000,"stock":0}],"image":"assets/shopee/24922831882.webp","shopeeUrl":"https://shopee.vn/product/31849504/24922831882","specs":["2 phân loại","Kho: 1"],"description":"👑 TÊN SẢN PHẨM: SKIMMER BOYU WG-308, WG-310\n👑 MÔ TẢ SẢN PHẨM:\n👉 Skimmer Boyu 308, 310 là dòng skimmer tiết kiệm nhất trong tất trong tất cả các loại skimmer trên thị trường hiện nay . Sản phẩm được thiết kế nhỏ gọn chuyên dành cho các bể cá nước mặn nhỏ . Ngoài body build từ nhựa mỏng và không thể xoay để tăng giảm mực nước ra thì công dụng nó mang về hoàn toàn đáng với số tiền các bạn bỏ ra. Lượng oxy hòa tan trong nước tăng cao sẽ giúp cho các sinh vật trong bể khỏe mạnh hơn khi bể không có skimmer.\n👉 Thông số kỹ thuật WG-310\nKiểu máy: WG-310\nChất liệu thân máy: Acrylic\nCông suất: 8W\nĐiện áp: 220-240V\nTần số: 50 / 60Hz\nTốc độ dòng chảy: 100-150L / giờ\nKích thước: 117x85x290 mm\n👉 Thông số kỹ thuật WG-308\nKiểu máy: WG-308\nChất liệu thân máy: Acrylic\nCông suất: 6W\nĐiện áp: 220-240V\nTần số: 50 / 60Hz\nTốc độ dòng chảy: 100-150L / giờ\nKích thước: 117x85x260 mm\n👑 ĐẶC ĐIỂM ĐẶC TRƯNG\n👉 Thiết kế ống lọc bọt thoát khí, bảo vệ cá khỏi bị tổn thương\n👉 Thiết bị bảo vệ quá nhiệt, tắt mạch để làm mát trong lúc quá trình quá tải nhiệt xảy ra\n👉 Động cơ đồng bộ nam châm vĩnh cửu, tiết kiệm năng lượng và tiêu thụ năng lượng thấp\n👉 Thiết kế có thể tháo rời, dễ lau chùi, lắp đặt đơn giản và độ trong suốt cao\n👉 Mức oxy hòa tan cao, phân tách hiệu quả các đại phân tử hữu cơ\n👉 Mô phỏng thiết kế hệ sinh thái tự nhiên đại dương, đóng vai trò rất lớn trong việc khôi phục môi trường đại dương\n👉 Tiếng ồn thấp , tạo ra một môi trường yên tĩnh."},{"id":"sp-24870984454","shopeeId":"24870984454","sku":"","order":89,"name":"( Siêu rẻ) Thức ăn cho cá cảnh biển Biozym Marine - Cám nước mặn Biozym Marine","brand":"BIOZYM","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":72000,"maxPrice":190000,"stock":3,"variants":[{"id":"250589379167","name":"Cám yeye 50g (Chiết)","sku":"yeye50g","price":72000,"stock":3},{"id":"59757327353","name":"Túi 50g (chiết)","sku":"biozymmarine50g","price":77000,"stock":0},{"id":"59757327354","name":"Hộp nguyên 215g","sku":"biozymmarine215g","price":190000,"stock":0}],"image":"assets/shopee/24870984454.webp","shopeeUrl":"https://shopee.vn/product/31849504/24870984454","specs":["3 phân loại","Kho: 3"],"description":"👑 TÊN SẢN PHẨM: CÁM CÁ BIỂN BIOZYM MARINE\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chứa chất chống oxy hóa tự nhiên, tôm, tỏa xoắn và carotenoid, v.v. để duy trì màu sắc cá biển.\n👉 Bổ sung chế phẩm sinh học độc đáo BIOZYM giúp cải thiện chức năng tiêu hóa của cá biển, nâng cao sức đề kháng, giảm xác suất ốm đau, không gây ô nhiễm nước.\n👉 Sản phẩm này phù hợp cho cá cảnh biển cỡ vừa và nhỏ.\n👉 Nó có thể giữ được màu sắc tươi sáng của cá biển, làm cho cá há miệng nhanh và thích nghi với môi trường.\n👉 Chỉ cho ăn nhiều như cá của bạn sẽ tiêu thụ trong vòng 3 đến 6 phút, 2 đến 3 lần mỗi ngày."},{"id":"sp-24809308927","shopeeId":"24809308927","sku":"baysauvastocean","order":90,"name":"Bẫy sâu Vastocean - Bẫy sâu hại cho bể nước mặn","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":156000,"maxPrice":156000,"stock":0,"variants":[{"id":"235998038519","name":"Số lượng","sku":"baysauvastocean","price":156000,"stock":0}],"image":"assets/shopee/24809308927.webp","shopeeUrl":"https://shopee.vn/product/31849504/24809308927","specs":["Hết tạm thời","SKU: baysauvastocea"],"description":"👑 TÊN SẢN PHẨM: BẪY SÂU VASTOCEAN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kích thước : 175-30-30mm\n👉 Bao gồm khoang đựng mồi và 2 đầu bẫy\n👉 Thiết kế thông minh , bắt sâu siêu hiệu quả , dễ dàng sử dụng\n👉 Ke hở bẫy nhỏ ăn toàn cho cá, tôm trong bể."},{"id":"sp-24759308766","shopeeId":"24759308766","sku":"keovastocean","order":91,"name":"KEO NHỰA DÍNH ĐA NĂNG DÁN FRAG SAN HÔ & LAYOUT LANDSCAPING GLUE – VASTOCEAN","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":67000,"maxPrice":201000,"stock":130,"variants":[{"id":"215218112885","name":"Chiết lẻ 100g","sku":"keonhuachietle","price":67000,"stock":124},{"id":"222465367439","name":"Nguyên hộp Vastocean","sku":"keonhuavastocean","price":201000,"stock":6}],"image":"assets/shopee/24759308766.webp","shopeeUrl":"https://shopee.vn/product/31849504/24759308766","specs":["2 phân loại","Kho: 130","SKU: keovastocean"],"description":"👑 TÊN SẢN PHẨM: KEO NHỰA ĐA NĂNG VASTOCEAN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Dễ tạo khuôn, thay đổi tùy loại hình dáng theo ý thích của bản thân để gắn chân hoặc tạo mô đỡ layout\n👉 Không có mùi độc hại\n👉 Bám rất chắc các mối gắn, không ảnh hưởng đến bể\n👉 Dễ dàng sử dụng, không ăn tay\n👉 Ngâm với nước nóng ở nhiệt độ 70-100 độ để sp mềm ra và tiến hành sử dụng"},{"id":"sp-24723000756","shopeeId":"24723000756","sku":"","order":92,"name":"Bio Fuel thức ăn vi sinh chất lượng cao – BRIGHTWELL AQUATICS cho bể cá biển","brand":"BRIGHTWELL","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":371000,"maxPrice":663000,"stock":0,"variants":[{"id":"166478135378","name":"Nguyên seal 250ml","sku":"Biofuel250ml","price":371000,"stock":0},{"id":"185016768355","name":"Nguyên seal 500ml","sku":"Biofuel500ml","price":663000,"stock":0}],"image":"assets/shopee/24723000756.webp","shopeeUrl":"https://shopee.vn/product/31849504/24723000756","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: THỨC ĂN VI SINH REEF BIOFUEL BRIGHTWELL AQUATICS\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thức ăn vi sinh Reef BioFuel là nguồn dinh dưỡng cho vi sinh Microbacter7, Nguồn carbon để thúc đẩy quá trình giảm phốt phát và nitrat tự nhiên nhanh chóng trong tất cả các thủy cung biển và rạn san hô\n👉 Thức ăn vi sinh Reef BioFuel giúp duy trì một bể cá biển cân bằng chất dinh dưỡng bằng cách cho phép người chơi tăng cường tốc độ phát triển và sinh sản của vi sinh vật có lợi.\n👉 Hỗ trợ việc khử phosphat và Nitơ, đặc biệt có lợi với những bể có số lượng lớn sinh vật.\n👉 Thay thế cho “phương pháp vodka” bằng một phương pháp an toàn về mặt sinh học.\n👉 Khuyến khích sinh sản của sinh vật phù du (một nguồn thức ăn quan trọng cho động vật không xương sống như san hô).\n👉 Kích thích polyp mở rộng ở tất cả các san hô.\n👉 Có thể được sử dụng để giúp đẩy nhanh quá trình lọc sinh học trong các thiết lập mới.\n👉 Các nghiên cứu hải dương học đã chỉ ra rằng có tới 90% cacbon hữu cơ hòa tan có trong nước biển có thể được vi khuẩn phiêu sinh (thực vật phù du) đồng hóa thành sinh khối mới. Sự đồng hóa chất dinh dưỡng này đồng thời loại bỏ nitơ (dưới dạng amoniac, nitrit và nitrat) và phốt pho (dưới dạng photphat) khỏi nước.\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Lắc đều trước khi sử dụng\n👉 Đối với hệ thống bể dinh dưỡng cao – trung bình : Sử dụng 5ml cho ~200 lít sử dụng hàng ngày. Theo dõi nồng độ phosphate và nitrate với các dụng cụ test chính xác. Khi các nồng độ nitrae và phosphate giảm chuyển sang liều dùng cho hệ thống bể dinh dưỡng thấp (dưới đây)\n👉 Đối với hệ thống bể dinh dưỡng thấp : Sử dụng 5ml cho ~400 lít nước bể hàng ngày. Các bạn có thể giảm liều dùng xuống 50% để duy trì nồng độ ổn định trong bể.\n👑 CẢNH BÁO: ĐỂ XA TẦM TAY TRẺ EM"},{"id":"sp-24675910306","shopeeId":"24675910306","sku":"","order":93,"name":"Mỏ vịt - Đầu out xoáy 360 độ phi 20, 25 cho bể cá biển, bể cá nước ngọt","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":43000,"maxPrice":55000,"stock":81,"variants":[{"id":"226256601462","name":"Xoáy 360 5cm,Phi 20","sku":"xoayphi20","price":43000,"stock":6},{"id":"226256601463","name":"Xoáy 360 5cm,Phi 25","sku":"xoayphi25","price":43000,"stock":34},{"id":"226256601460","name":"Mỏ vịt 12,5cm,Phi 20","sku":"movitphi20","price":55000,"stock":3},{"id":"226256601461","name":"Mỏ vịt 12,5cm,Phi 25","sku":"movitphi25","price":55000,"stock":4},{"id":"208220893651","name":"Xoáy 360 12,5cm,Phi 20","sku":"xoayphi20125","price":55000,"stock":7},{"id":"208220893652","name":"Xoáy 360 12,5cm,Phi 25","sku":"xoayphi25125","price":55000,"stock":27}],"image":"assets/shopee/24675910306.webp","shopeeUrl":"https://shopee.vn/product/31849504/24675910306","specs":["6 phân loại","Kho: 81"],"description":"👑 TÊN SẢN PHẨM: ĐẦU OUT MỎ VỊT, ĐẦU OUT XOÁY 360\n👑 MÔ TẢ SẢN PHẨM\n👉 Làm bằng nhựa chất lượng cao, sử dụng được lâu dài\n👉 Mỗi khớp có thể xoay 360 độ, bạn có thể tùy ý tạo hướng dòng nước\n👉 Sử dụng rộng rãi trong hồ cá, bể chứa và máy bơm\n👉 Đường kính đầu ra mỏ vịt có 2 kiểu để lựa chọn: 20mm / 25mm\n👉 Sử dụng với bơm tuần hoàn hoặc đường ống hồi lưu\n🔺🔺🔺THÔNG TIN CHI TIẾT\n👉 Chất liệu: Nhựa\n👉 Màu sắc: Đen\n👉 Mỏ vịt 25mm (0.98 inch): Đường kính ngoài: Khoảng 25mm / 0.98 inch; Đường kính miệng đầu ra: Khoảng 30mm / 1.18 inch; Tổng chiều dài: 125mm / 4.72 inch\n👉 Mỏ vịt 20mm (0.79 inch): Đường kính ngoài: Khoảng 20mm / 0.79 inch; Đường kính miệng đầu ra: Khoảng 30mm / 1.18 inch; Tổng chiều dài: 125mm / 4.72 inch\n👉 Đầu tròn 25mm (0.98 inch): Đường kính ngoài: Khoảng 25mm / 0.98 inch; Đường kính miệng đầu ra: Khoảng 30mm / 1.18 inch; Tổng chiều dài: 50mm / 1.96 inch\n👉 Đầu tròn 20mm (0.79 inch): Đường kính ngoài: Khoảng 20mm / 0.79 inch; Đường kính miệng đầu ra: Khoảng 30mm / 1.18 inch; Tổng chiều dài: 50mm / 1.96 inch"},{"id":"sp-24672899225","shopeeId":"24672899225","sku":"","order":94,"name":"Vật liệu khử PO4 cho bể cá nước mặn Lathan clorua Lacl3","brand":"BO AQUARIUM","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":56000,"maxPrice":258000,"stock":95,"variants":[{"id":"118638417964","name":"10g túi","sku":"lacl310g","price":56000,"stock":50},{"id":"232665801694","name":"25g túi","sku":"lacl325g","price":111000,"stock":30},{"id":"232665801695","name":"100g túi","sku":"lacl3100g","price":258000,"stock":15}],"image":"assets/shopee/24672899225.webp","shopeeUrl":"https://shopee.vn/product/31849504/24672899225","specs":["3 phân loại","Kho: 95"],"description":"👑 TÊN SẢN PHẨM: HOÁ CHẤT LANTHANUM CHLORIDE HEPTAJUDRATE LACL3.7H2O LACL3\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sử dụng 0.39g sản phẩm này sử dụng cho 100l nước bể có thể nhanh chóng giảm PO4 xuống 1ppm.\n👉 Hoà tan hoàn toàn 25gr sản phẩm này với 640ml nước tinh khiết hoặc 100gr sản phẩm này với 2560ml nước tinh khiết để tạo thành dung dịch\n👉 1ml dung dịch như trên ( 1ml tương đương khoảng 22 giọt ) có thể hạ 100l nước bể xuống 0.1 ppm\n👉 Nhỏ giọt dung dịch vào miệng skimmer để tăng hiệu quả giảm PO4. Ngoài ra bạn cũng có thể cho nhỏ giọt vào ngăn lọc.\n👉 KHUYẾN NGHỊ: việc giảm PO4 hay tất cả các thông số khác của bể bằng hoá chất phải diễn ra rất từ từ để tránh việc san hô bị sốc, shop khuyến nghị người chơi châm liều lượng thấp kết hợp với kiểm tra ( test ) chỉ số thường xuyên, định kỳ"},{"id":"sp-24670976902","shopeeId":"24670976902","sku":"","order":95,"name":"Vật liệu khử NO3, PO4 bio pellet, vật liệu cho lò đảo Biopellet hồ cá biển - phụ kiền hồ nước mặn","brand":"BO AQUARIUM","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":179000,"maxPrice":561000,"stock":13,"variants":[{"id":"250540940366","name":"NPx 50ml (chiết)","sku":"Npx50ml","price":179000,"stock":4},{"id":"250540940369","name":"MS 100ml (chiết)","sku":"Ms100ml","price":219000,"stock":2},{"id":"250540940367","name":"NPX 100ml (chiết)","sku":"Npx100ml","price":324000,"stock":3},{"id":"250540940370","name":"MS 200ml (chiết)","sku":"Ms200ml","price":354000,"stock":1},{"id":"250540940368","name":"NPx 200ml seal","sku":"Npx200ml","price":561000,"stock":3}],"image":"assets/shopee/24670976902.webp","shopeeUrl":"https://shopee.vn/product/31849504/24670976902","specs":["5 phân loại","Kho: 13"],"description":"👑 TÊN SẢN PHẨM: Marine Source BioPellet NP\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kiểm soát No3 và Po4 trong hồ cá biển là rất quan trọng.\n👉 BioPellet là các polyme phân hủy sinh học dạng viên, cung cấp nguồn thực phẩm cho vi khuẩn đồng hóa nitrate và phosphate.\n👉 Chỉ dẫn: NPX Bioplastics được lắp đặt tốt nhất trong một lò phản ứng. Sử dụng 200 ml Bioplastics trên 100 L (khoảng 25 gallon). Sau 2-4 tuần, nồng độ nitrat và phosphate sẽ giảm.\n👑 Chú ý: Duy trì đủ lưu lượng nước qua NPX Bioplastics để ngăn chặn việc sản xuất khí hydrogen sulfide. Sử dụng tuần hoàn nước mạnh, sục khí, và / hoặc tràn nước bề mặt trong bể cá để duy trì độ bão hòa oxy cao khi sử dụng sản phẩm này vì ảnh hưởng mạnh đến độ bão hòa oxy. Việc sử dụng NPX Bioplastics trong bể cá biển phải được đi kèm với việc sử dụng một protein skimmer."},{"id":"sp-24643520682","shopeeId":"24643520682","sku":"Keprongwarereef","order":96,"name":"Kẹp rong chuyên dụng cho cá biển - Kẹp rong Warereef - Kẹp rong thông minh","brand":"WAREREEF","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":320000,"maxPrice":371000,"stock":0,"variants":[{"id":"208382923861","name":"Kẹp rong Warereef","sku":"Keprongwarereef","price":320000,"stock":0},{"id":"208382923862","name":"Combo kẹp và rong","sku":"Keprongwarereef","price":371000,"stock":0}],"image":"assets/shopee/24643520682.webp","shopeeUrl":"https://shopee.vn/product/31849504/24643520682","specs":["2 phân loại","Hết tạm thời","SKU: Keprongwareree"],"description":"👑 TÊN SẢN PHẨM: KẸP RONG BIỂN WAREREEF\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kẹp rong chuyên dụng cho các dòng cá biển ăn rong\n👉 Giúp kẹp rong chắc chắn, không bị tan rã trong quá trình sử dụng\n👉 Thuận tiện cho việc ăn rong của các dòng cá tang\n👉 Không làm bẩn nước bể\n👉 Kích thước 18x7cm\n👉 Sử dụng cho kính dưới 15mm."},{"id":"sp-24605622756","shopeeId":"24605622756","sku":"","order":97,"name":"MUỐI REDSEA CORAL PRO SALT ( Muối tím ) - Muối cho hồ cá biển - Muối pha hồ nước mặn - Muối chiết lẻ","brand":"RED SEA","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":129000,"maxPrice":129000,"stock":0,"variants":[{"id":"225944696247","name":"1kg","sku":"redseatim","price":129000,"stock":0}],"image":"assets/shopee/24605622756.webp","shopeeUrl":"https://shopee.vn/product/31849504/24605622756","specs":["Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: MUỐI REDSEA CORAL PRO SALT\n👑 MÔ TẢ SẢN PHẨM:\n👉 Muối RedSea chứa độ cân bằng sinh học cao với các yếu tố nền tảng : Canxi, Magie, Cacbonat cần thiết cho sự tăng trưởng của san hô. Là sản phẩm lý tưởng cho các bể san hô LPS , SPS và các mảnh san hô mới frag.\n👉 Thành phần tự nhiên thân thiện với môi trường .\n👉 Với chỉ số các nồng độ gần như tương ứng với nước biển tự nhiên.\n👉 Bổ sung đầy đủ các nguyên tố vi lượng\n👉 Không có Nitrat hoặc Phốtphat\n👉 Không chứa kim loại nặng độc hại\n👉 Độ ẩm thấp.\n👑 Không giống như môi trường nước biển tự nhiên có chứa lên đến 70 nguyên tố vi lượng , môi trường nhân tạo trong hồ cá biển luôn bị thay đổi do quá trình sinh học , trao đổi chất của các sinh vật sống trong hồ dẫn đến thiếu hụt một số nguyên tố quan trọng. Chính vì vậy Coral Pro Satl ra đời sau quá trình nghiên cứu chuyên sâu về sự cần thiết cũng như đảm bảo sự cân bằng của các yếu tố chủ đạo Canxi , Magie , kiềm .\n👉 Khi pha muối Coral Pro Satl với nước RO sẽ tạo nên nước biển có độ PH 8,2 - 8,5 .\n👉 Liều dùng : 1kg/ 30l nước RO tạo ra độ mặn 1025.\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#skimmer #skimmerboyu #skimmer_boyu #skimmernano70 #skimmer_nano_70 #skimmermini #skimmer_mini #skimmerae301 #skimmer_ae_301 #skimmertreo #skimmer_treo #skimmernano50 #skimmer_nano50 #skimmeraquaexcel #skimmer_aqua_excel #skimmercu5 #skimmer_cu5 #skimmersq90 #skimmer_sq90\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#bút_đo_độ_mặn #butdodoman #but_do_do_man #bútđođộmặncủanước #bút_đo_độ_mặn_của_nước #butdodomancuanuoc #but_do_do_man_cua_nuoc #máytạosóngtóclớn #máy_tạo_sóng_tóc_lớn #maytaosongtoclon"},{"id":"sp-24604053596","shopeeId":"24604053596","sku":"redseaxanh","order":98,"name":"MUỐI REDSEA SALT ( Muối Redsea xanh ) - Muối cho hồ cá biển, muối pha nước mặn chiết lẻ 1kg","brand":"RED SEA","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":128000,"maxPrice":128000,"stock":0,"variants":[{"id":"137807011989","name":"1kg","sku":"redseaxanh","price":128000,"stock":0}],"image":"assets/shopee/24604053596.webp","shopeeUrl":"https://shopee.vn/product/31849504/24604053596","specs":["1kg","Hết tạm thời","SKU: redseaxanh"],"description":"👑 TÊN SẢN PHẨM: MUỐI REDSEA SALT\n👑 MÔ TẢ SẢN PHẨM:\n👉 Muối RedSea chứa độ cân bằng sinh học cao với các yếu tố nền tảng : Canxi, Magie, Cacbonat cần thiết cho sự tăng trưởng của san hô. Là sản phẩm lý tưởng cho các bể san hô LPS , SPS và các mảnh san hô mới frag.\n👉 Thành phần tự nhiên thân thiện với môi trường .\n👉 Với chỉ số các nồng độ gần như tương ứng với nước biển tự nhiên.\n👉 Bổ sung đầy đủ các nguyên tố vi lượng\n👉 Không có Nitrat hoặc Phốtphat\n👉 Không chứa kim loại nặng độc hại\n👉 Độ ẩm thấp.\n👉 Không giống như môi trường nước biển tự nhiên có chứa lên đến 70 nguyên tố vi lượng , môi trường nhân tạo trong hồ cá biển luôn bị thay đổi do quá trình sinh học , trao đổi chất của các sinh vật sống trong hồ dẫn đến thiếu hụt một số nguyên tố quan trọng. Chính vì vậy Coral Satl ra đời sau quá trình nghiên cứu chuyên sâu về sự cần thiết cũng như đảm bảo sự cân bằng của các yếu tố chủ đạo Canxi , Magie , kiềm .\n👉 Khi pha muối Coral Satl với nước RO sẽ tạo nên nước biển có độ PH 8,2-8,5.\n👉 Liều dùng : 1kg/ 30l nước RO tạo ra độ mặn 1025.\n#redsea_ab+ #redseasalt #red_sea_salt\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#skimmer #skimmerboyu #skimmer_boyu #skimmernano70 #skimmer_nano_70 #skimmermini #skimmer_mini #skimmerae301 #skimmer_ae_301 #skimmertreo #skimmer_treo #skimmernano50 #skimmer_nano50 #skimmeraquaexcel #skimmer_aqua_excel #skimmercu5 #skimmer_cu5 #skimmersq90 #skimmer_sq90\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#bút_đo_độ_mặn #butdodoman #but_do_do_man #bútđođộmặncủanước #bút_đo_độ_mặn_của_nước #butdodomancuanuoc #but_do_do_man_cua_nuoc #máytạosóngtóclớn #máy_tạo_sóng_tóc_lớn #maytaosongtoclon #may_tao_song_toc_lon #máytạosóngjebao #máy_tạo_sóng_jebao #maytaosongjebao #may_tao_song_jebao #bioptim #skimmernano70 #skimmer_nano_70 #ốngnhòmđođộmặn #ống_nhòm_đo_độ_mặn #ongnhomdodoman #ong_nhom_do_do_man #skimmermini #skimmer_mini #skimmerqq2 #skimmer_qq2 #skimmernano50 #skimmer_nano_50 #skimmeraquaexcel #skimmer_aqua_excel #bútđođộmặnph5trong1 #bút_đo_độ_mặn_ph_5_trong_1 #butdodomanph5trong1 #but_do_do_man_ph_5_trong_1 #thướcđođộmặnresun #thước_đo_độ_mặn_resun #thuocdodomanresun #t\n#máytạosónghồc"},{"id":"sp-24602301535","shopeeId":"24602301535","sku":"","order":99,"name":"VASTOCEAN - Nhíp gắp san hô thép không rỉ cho bể cá cảnh biển - Nhíp không rỉ","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":129000,"maxPrice":201000,"stock":16,"variants":[{"id":"88837750056","name":"Cong 27cm","sku":"vastoceannhipcong27","price":129000,"stock":3},{"id":"88837750055","name":"Thẳng 27cm","sku":"vastoceannhipthang27","price":129000,"stock":4},{"id":"88837750054","name":"Cong 48cm","sku":"vastoceannhipcong48","price":201000,"stock":3},{"id":"88837750053","name":"Thẳng 48cm","sku":"vastoceannhipthang48","price":201000,"stock":6}],"image":"assets/shopee/24602301535.webp","shopeeUrl":"https://shopee.vn/product/31849504/24602301535","specs":["4 phân loại","Kho: 16"],"description":"👑 TÊN SẢN PHẨM: NHÍP GẮP SAN HÔ KHÔNG RỈ VASTOCEAN (Sản phẩm mới không in chữ Vastocean lên thân kẹp)\n👑 MÔ TẢ SẢN PHẦM:\n👉 Nhíp gắp san hô thép không rỉ cho bể cá cảnh biển Vastocean ( sản phẩm mới không in chữ vastocean)\n👉 Dài 27cm và 48cm cong và thẳng\n👉 Nhíp gắp cho hồ cá cảnh biển có phần thân chất lượng cao, trọng lượng nhẹ nhưng có thể nâng được các vật nặng trong bể cá của bạn.\n👉 Nhỏ gọn, dễ dàng sử dụng"},{"id":"sp-24582435324","shopeeId":"24582435324","sku":"onghutcan","order":100,"name":"Ống Hút Đầu Bóp Chuyên Dụng Hút Cặn bể cá, size đại dài 45cm","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":65000,"maxPrice":65000,"stock":8,"variants":[{"id":"215184953232","name":"Mặc định","sku":"onghutcan","price":65000,"stock":8}],"image":"assets/shopee/24582435324.webp","shopeeUrl":"https://shopee.vn/product/31849504/24582435324","specs":["45cm","Kho: 8","SKU: onghutcan"],"description":"👑 TÊN SẢN PHẨM: Ống Hút Đầu Bóp Chuyên Dụng Hút Cặn bể cá, size đại dài 45cm\n👑 THÔNG TIN SẢN PHẨM:\n👉 Thay đổi nước, làm sạch bụi bẩn, lực hút chính xác, cao su chất lượng cao, sự hấp thụ nước lớn, cho cá và san hô ăn\n👉 Loại bỏ phân cá và thức ăn dư lắng đọng ở dưới đáy của bể cá mini.\n👉 Là một dụng cụ đổi nước cho hồ cá nhỏ, thực sự không có các công cụ khác để thay thế."},{"id":"sp-24570799058","shopeeId":"24570799058","sku":"","order":101,"name":"Kẹp gắp san hô cacbon 49cm - Kẹp gắp san hô bể cá nước mặn - Dụng cụ gắp san hô - phụ kiện thuỷ sinh","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":493000,"maxPrice":493000,"stock":11,"variants":[{"id":"245536158427","name":"Cacbon Tím","sku":"cacbontim","price":493000,"stock":0},{"id":"245536158426","name":"Cacbon Xanh (cong)","sku":"cacbonxanhcong","price":493000,"stock":8},{"id":"245536158425","name":"Cacbon Xanh (thẳng)","sku":"cacbonxanhthang","price":493000,"stock":3}],"image":"assets/shopee/24570799058.webp","shopeeUrl":"https://shopee.vn/product/31849504/24570799058","specs":["3 phân loại","49cm","Kho: 11"],"description":"👑 TÊN SẢN PHẨM: KẸP GẮP SAN HÔ CACBON\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kẹp san hô giúp người sử dụng thuận tiện trong việc di chuyển san hô trong bể\n👉 Tránh tiếp xúc trực tiếp với san hô, một số loại có thể tiết ra chất gây ảnh hưởng đến người tiếp xúc\n👉 Hạn chế được việc gãy, nhột san hô\n👉 Đảm bảo vệ sinh cho người sử dụng"},{"id":"sp-24566247933","shopeeId":"24566247933","sku":"hopkeoxanh","order":102,"name":"Keo dán rêu, dán san hô cho bể thủy sinh, bể cá biển- Ista Instant Glue ( xanh, 1 hộp 25 tuýp )","brand":"ISTA","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":342000,"maxPrice":342000,"stock":0,"variants":[{"id":"204939380236","name":"Mặc định","sku":"hopkeoxanh","price":342000,"stock":0}],"image":"assets/shopee/24566247933.webp","shopeeUrl":"https://shopee.vn/product/31849504/24566247933","specs":["Hết tạm thời","SKU: hopkeoxanh"],"description":"👑TÊN SẢN PHẨM: KEO DÁN SAN HÔ XANH\n👑 MÔ TẢ SẢN PHẨM:\n👉 Keo dán rêu Instant Glue có thể dùng để dán các loại cây thủy sinh, rêu, dương xỉ vào đá, lũa, kính mà không gây ảnh hưởng đến cây được dán và các loại cá tép trong hồ.\n👉 Ista Instant Glue có thể dán trực tiếp trong nước không cần mang ra ngoài. Keo có thể sử dụng ngay cả khi vật bị ướt.\n👉 Keo có thể dùng để dán san hô trong hồ cá biển.\n👉 Keo khô trong vài giây nên cần thao tác nhanh và chính xác.\n👉 Khi sử dụng keo dán tránh không mất thời gian để cột dây và mất thẩm mỹ, mọi việc sẽ dễ dàng hơn.\n👉 Không tan trong nước, không độc hại và gây chết cá.\n👉 An toàn tiện lợi và dễ dử dụng."},{"id":"sp-24502282034","shopeeId":"24502282034","sku":"DenQ230w","order":103,"name":"Đèn Q2 bản mới 30W có dimmer timer - Đèn led hồ cá biển - Đèn chiếu sáng bể cá nước mặn Nano","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":595000,"maxPrice":673000,"stock":0,"variants":[{"id":"245847617980","name":"Bản 10W có timer","sku":"DenQ210w","price":595000,"stock":0},{"id":"245847617981","name":"Bản 30W có timmer","sku":"DenQ230w","price":673000,"stock":0}],"image":"assets/shopee/24502282034.webp","shopeeUrl":"https://shopee.vn/product/31849504/24502282034","specs":["2 phân loại","30W","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: ĐÈN LED Q2 30W DIMMER\n👑 MÔ TẢ SẢN PHẨM:\n👉 Ánh sáng rạn san hô toàn phổ: Ánh sáng quang phổ đầy đủ đã được chứng minh (bao gồm ánh sáng tia cực tím, tím, xanh lam, đỏ, trắng và xanh lục). Ánh sáng xanh thúc đẩy sản xuất vitamin D3, giúp san hô hấp thụ canxi và khiến chúng có màu sắc sống động hơn; Ánh sáng tia cực tím có thể thúc đẩy cơ chế bảo vệ thực vật; dùng ánh sáng tím để bảo vệ sự phát triển của cá; ánh sáng trắng và ánh sáng đỏ giúp san hô của bạn phát triển nhanh hơn. Nó cung cấp ánh sáng phân bố đồng đều và quang phổ đầy đủ, tạo ra hiệu ứng ánh sáng tuyệt đẹp cho bể cá biển.\n👉 Đa chức năng: đèn nước mặn với bộ điều khiển bên ngoài\n① Điều chỉnh độ sáng 5 cấp: 100% --77% --55% --32% --10%, dễ dàng điều chỉnh độ sáng thích hợp cho các vật nuôi biển khác nhau (rạn san hô hoặc cá) chiếu sáng thúc đẩy sự phát triển của bất kỳ SPS và LPS nào theo đó;\n② 3 màu sáng: xanh dương, trắng ấm, trắng;\n③ 3 tùy chọn thời gian: bộ hẹn giờ bên trong cho phép bạn chọn đèn chạy trong 6H, 9H hoặc 12H = (6 tiếng-9tiếng-12tiếng)\n④ Công tắc: nhấn phím để bật hoặc tắt đèn, thao tác rất thuận tiện\n👉 Công suất cao: Đèn LED công suất cao 30W với thấu kính 60 độ, độ sáng cao hơn, khả năng xuyên thấu mạnh, có thể xuyên qua vùng nước sâu hơn và có thể tiết kiệm điện hơn. Đèn bể cá Nano LED siêu sáng có đường kính 3,2\", phạm vi khuếch tán của ánh sáng là 2inch x 2inch, PAR cực đại là 60 µMol ở độ sâu 24inch. Đề xuất cho bể cá 30cm x 30cm trở lên\n👉 Nhỏ gọn và thời trang: thiết kế chống gỉ đặc biệt, cánh tay kim loại mềm dẻo, chiều cao khung: 17,7 inch, bạn có thể tự do điều chỉnh hướng, xoay lên xuống, trái và phải, rất dễ lắp đặt đèn trên bể cá có khung hoặc không khung, Độ dày kính bể nhỏ hơn hoặc bằng 1 inch. Quạt im lặng hai con lăn (hoạt động cho đến khi tắt đèn), tiêu chuẩn tiếng ồn thấp hơn 44,7db(A), truyền nhiệt nhanh, tuổi thọ đèn: hơn 50.000 giờ\n👉 Thích hợp bể cá 30cm đến 50cm\n👉 Bảo hành 3 tháng."},{"id":"sp-24501886042","shopeeId":"24501886042","sku":"Keodan","order":104,"name":"Keo dán rêu, dán san hô nhanh cho bể thủy sinh, bể cá biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":16000,"maxPrice":17000,"stock":0,"variants":[{"id":"187170122670","name":"Keo xanh","sku":"Keoxanh","price":16000,"stock":0},{"id":"187170122671","name":"Keo đỏ","sku":"Keodo","price":17000,"stock":0}],"image":"assets/shopee/24501886042.webp","shopeeUrl":"https://shopee.vn/product/31849504/24501886042","specs":["2 phân loại","Hết tạm thời","SKU: Keodan"],"description":"👑 TÊN SẢN PHẨM: KEO DÁN SAN HÔ\n👑 MÔ TẢ SẢN PHẨM:\n👉 Khối lượng 5g\n👉 Keo dán rêu có thể dùng để dán các loại cây thủy sinh, rêu, dương xỉ vào đá, lũa, kính mà không gây ảnh hưởng đến cây được dán và các loại cá tép trong hồ.\n👉 Keo có thể dán trực tiếp trong nước không cần mang ra ngoài. Keo có thể sử dụng ngay cả khi vật bị ướt.\n👉 Keo có thể dùng để dán san hô trong hồ cá biển.\n👉 Keo khô trong vài giây nên cần thao tác nhanh và chính xác.\n👉 Khi sử dụng keo dán tránh không mất thời gian để cột dây và mất thẩm mỹ, mọi việc sẽ dễ dàng hơn.\n👉 Không tan trong nước, không độc hại và gây chết cá.\n👉 An toàn tiện lợi và dễ sử dụng."},{"id":"sp-24481975023","shopeeId":"24481975023","sku":"dauxoay360","order":105,"name":"Máy Tạo Oxy Cho Bể Cá Xoay 360 Độ Tiện Dụng° Tag Quay Tự Động Và Tạo Sóng Cho Bể Cá","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":89000,"maxPrice":89000,"stock":0,"variants":[{"id":"232883690680","name":"Mặc định","sku":"dauxoay360","price":89000,"stock":0}],"image":"assets/shopee/24481975023.webp","shopeeUrl":"https://shopee.vn/product/31849504/24481975023","specs":["Hết tạm thời","SKU: dauxoay360"],"description":"👑 TÊN SẢN PHẨM: Đầu xoay 360\n👑 MÔ TẢ SẢN PHẨM:\n👉 Mặt hàng này được làm bằng vật liệu cao cấp để sử dụng lâu bền và thiết thực.\n👉 Thiết kế hàng rào đảm bảo an toàn cho vật nuôi. Trình bày các bộ đầu nối khác nhau để có tính thực tế tốt.\n👉 Với kích thước nhỏ gọn, nó hoàn hảo để lắp đặt lén lút trong bể cá hoặc bể cá. 360° Tự động quay đồng đều để bảo vệ cá.\n👉 Sử dụng cánh quạt rộng 6 mảnh, áp dụng nguyên lý thủy động lực học, được điều khiển bởi dòng chính của xi lanh gốc để quay với tốc độ đồng nhất.\n👉 Sản phẩm nhỏ và tinh tế, không gian nhỏ, phạm vi sử dụng lớn.\n👑 THÔNG SỐ KỸ THUẬT:\n👉 Mới và chất lượng cao\n👉 Mô hình sản phẩm: sc-911\n👉 Tên sản phẩm: máy tạo sóng rotag tự động\n👉 Chất liệu sản phẩm: nhựa kỹ thuật ABS\n👉 Đường kính ngoài sản phẩm: 24mm\n👉 Đường kính bên trong sản phẩm: 18mm\n👉 Tốc độ dòng chảy sản phẩm: 300l / h-20000l / h\n👉 Cấu trúc sản phẩm: 1 Vỏ Cánh quạt cánh khuấy 2,6 mảnh 3 Bánh răng quay chính 4 Bánh răng tốc độ thay đổi\n👉 Gói bao gồm: 1pc (một đầu bơm + bốn thông số kỹ thuật của bộ điều hợp cao su)"},{"id":"sp-24425898505","shopeeId":"24425898505","sku":"guoelephant20g","order":106,"name":"Keo dán san hô - thủy sinh | Guo Elephant 20g","brand":"GUO ELEPHANT","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":111000,"maxPrice":111000,"stock":4,"variants":[{"id":"240692049320","name":"Mặc định","sku":"guoelephant20g","price":111000,"stock":4}],"image":"assets/shopee/24425898505.webp","shopeeUrl":"https://shopee.vn/product/31849504/24425898505","specs":["20g","Kho: 4","SKU: guoelephant20g"],"description":"👑 TÊN SẢN PHẨM: KEO DÁN GUO ELEPHANT 20G\n👑 HƯỚNG DẪN SỬ DỤNG\n👉 Sử dụng cho việc dán rêu , lũa , đá , san hô (có thể sử dụng trực tiếp dưới nước, ko tác động xấu đến sinh vật trong hồ, không gây độc hại ).\n👉 An toàn và rất dễ sử dụng.\n👉 Trọng lượng 20g."},{"id":"sp-24401952713","shopeeId":"24401952713","sku":"","order":107,"name":"Kìm cắt san hô SPS, LPS thép không rỉ Vastocean - Kìm frag san hô","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":167000,"maxPrice":212000,"stock":0,"variants":[{"id":"157122197471","name":"Trắng nhỏ","sku":"kimtrang","price":167000,"stock":0},{"id":"157122197470","name":"Đen to","sku":"kimden","price":212000,"stock":0}],"image":"assets/shopee/24401952713.webp","shopeeUrl":"https://shopee.vn/product/31849504/24401952713","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Kìm frag san hô SPS, LPS Vastocean\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sử dụng thép không gỉ 316, bạn sẽ có thể tự tin sử dụng lâu dài trong bể cá nước mặn.\n👉 . Độ cứng cao: san hô xương cứng có thể dễ dàng cắt\n👉 Chống ăn mòn: lớp chống nước biển chất lượng cao trên khắp cơ thể, có thể hoạt động trực tiếp trong nước\n👉 Màu sắc: Đen/ bạc\n👉 Thiết kế kỹ thuật: Thiết kế khuỷu tay khoa học giúp bạn dễ dàng cắt san hô trong nước"},{"id":"sp-24314463053","shopeeId":"24314463053","sku":"","order":108,"name":"Túi lọc hồ cá - Tất lọc bể cá 3D - Túi lọc bông - lọc cặn hồ cá - bể cá cảnh biển","brand":"VASTOCEAN","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":25000,"maxPrice":43000,"stock":271,"variants":[{"id":"245994600545","name":"Túi lưới 15cm","sku":"tatluoi15cm","price":25000,"stock":0},{"id":"245994600546","name":"Túi lưới 25cm","sku":"tatluoi20cm","price":32000,"stock":66},{"id":"276247876073","name":"3D 25cm k chống tràn","sku":"tatloc3dkct","price":33000,"stock":46},{"id":"276247876074","name":"Bông 25cm kct","sku":"tatlongbongminkct","price":33000,"stock":82},{"id":"109102922252","name":"Túi 3D 25cm","sku":"tatloc3d","price":33000,"stock":34},{"id":"109102922253","name":"Túi bông mịn 25cm","sku":"tatlocbongmin","price":33000,"stock":41},{"id":"109102922254","name":"Đĩa giảm thanh","sku":"chongontatloc","price":39000,"stock":2},{"id":"147292877883","name":"Túi nỉ 25cm","sku":"tatlocni","price":43000,"stock":0}],"image":"assets/shopee/24314463053.webp","shopeeUrl":"https://shopee.vn/product/31849504/24314463053","specs":["8 phân loại","Kho: 271"],"description":"👑 TÊN SẢN PHẨM: TÚI LỌC BỂ CÁ VASTOCEAN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Túi lọc nước giữ cặn hồ cá là loại vật liệu lọc thô cho bể cá hồ cá cảnh có tác dụng giữ cặn bẩn cho hồ\ncá.\n👉 Loại có miệng tròn nhựa để treo lên\n👉 Xuất Xứ: Trung Quốc\n👉 Chất liệu: lọc bông mềm, lọc lỗ tổ ong, lọc ni lông\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Khi sử dụng túi lọc giữ cặn bẩn và vệ sinh định kỳ, tuỳ tải trọng sinh học của bể mà tần suất vệ sinh túi lọc khác nhau để đảm bảo độ sạch của bể cá.\n👉 Không còn sợ chết hết vi sinh trong bông lọc nữa.\n👉 Túi lọc giữ lại cặn bẩn tối đa không còn hạt bẩn li ti và ta chỉ cần giặt túi lọc mà thôi.\n👉 Túi lọc có quai nhựa dễ dàng thao tác chỉ cần gác túi lọc vào đường ống máy bơm nước vào hộp lọc tràn trên hoặc đường ống hút đáy.\n👉 Vệ sinh túi lọc nhanh,độ bền cao.\n👉 Thông Thoáng , Hoà Tan Oxy .\n👉 Dễ Dàng Vệ Sinh , Làm Sạch.\n👉 Bạn có thể tái sử dụng hàng trăm hàng nghìn lần nên tính ra rẻ hơn bông lọc rất nhiều có thể lộn ra lộn vào tùy ý sử dụng và cách dùng thì giống như bông lọc vậy.."},{"id":"sp-24229073976","shopeeId":"24229073976","sku":"","order":109,"name":"Đế frag gắn san hô cho bể cá biển, tổng hợp các dạng frag, chất liệu gốm sứ","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":6000,"maxPrice":21000,"stock":1314,"variants":[{"id":"109158440036","name":"Frag T","sku":"FragT","price":6000,"stock":927},{"id":"109158440043","name":"Frag lục giác nhỏ","sku":"fraglucgiac23","price":6000,"stock":24},{"id":"109158440042","name":"Frag lục giác lớn","sku":"fraglucgiac35","price":7000,"stock":100},{"id":"109158440038","name":"Frag vuông 40x40","sku":"frag40x40","price":7000,"stock":37},{"id":"109158440039","name":"Frag tròn 40","sku":"fragtron40","price":8000,"stock":17},{"id":"109158440037","name":"Frag vuông 50x50","sku":"frag50x50","price":8000,"stock":121},{"id":"109158440040","name":"Frag tròn 45","sku":"fragtron45","price":10000,"stock":36},{"id":"109158440041","name":"Frag vuông 40 đen","sku":"fragsieuxop40","price":10000,"stock":26},{"id":"305913784030","name":"Frag tròn 70","sku":"fragtron70","price":21000,"stock":26}],"image":"assets/shopee/24229073976.webp","shopeeUrl":"https://shopee.vn/product/31849504/24229073976","specs":["9 phân loại","Kho: 1314"],"description":"👑 TÊN SẢN PHẨM: Đế frag san hô\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu: Gốm sứ\n👉 Kích thước: Frag chữ T 2.4x2.4x1.6 cm\nFrag vuông 5 5x5x0.4 cm\nFrag tròn 4 4x4x0.6 cm\nFrag tròn 7x7x0.5cm\nFrag vuông trắng 4 4x4x0.6 cm\nFrag vuông đen 4 4x4x0.6cm\nFrag lục giác lớn 3.5x3.5x0.6 cm\nFrag lục giác nhỏ 2.4x2.4x0.6 cm\n👉 Sản xuất bằng chất liệu sứ cao cấp, bền đẹp cho thời gian sử dụng lâu dài.\n👉 Nhỏ và nhẹ, nhưng sẽ không ảnh hưởng đến san hô giống, dễ bảo quản và xử lý.\n👉 Gốm nung ở nhiệt độ cao, chất liệu an toàn, không ảnh hưởng đến tình trạng nước và san hô.\n- Bền và thân thiện với môi trường, an toàn cho bể san hô của bạn."},{"id":"sp-24185282756","shopeeId":"24185282756","sku":"","order":110,"name":"Khăn lau kính bể cá YEE, khăn lau mặt kính bể cá cảnh không xù lông, bám lông - không xước kính","brand":"YEE","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":43000,"maxPrice":67000,"stock":8,"variants":[{"id":"246465676509","name":"Suwan 30x30","sku":"suwan30","price":43000,"stock":4},{"id":"246465676507","name":"Yee Cỡ bé 19x19cm","sku":"khanyee19","price":43000,"stock":2},{"id":"246465676508","name":"Yee Cỡ lớn 30x30cm","sku":"khanyee30","price":67000,"stock":2}],"image":"assets/shopee/24185282756.webp","shopeeUrl":"https://shopee.vn/product/31849504/24185282756","specs":["3 phân loại","Kho: 8"],"description":"👑 TÊN SẢN PHẨM: Khăn lau kính bể cá YEE\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thương hiệu : Yee\n👉 Chất liệu : PVA\n👉 2 kích thước : 19 x 19 x 0.2cm và 30 x 30 x 0.3cm\n👉 Với các loại khăn lau thông thường sẽ để lại các xơ vải trên kính khi lau chùi gây cảm giác khó chịu và giảm sự thích thú ngắm cá, bên cạnh đó bề mặt của các loại khăn lau này còn khá thô cứng nên dễ gây xước kình, nhưng khăn Yee với thiết kế chất liệu PVA với ưu điểm thấm hút nhanh, dễ dàng giặt , không có nếp nhăn, chống mài mòm mạnh thì hoàn toàn có thể khắc phục những điều trên\n👉 Siêu thấm hút, có thể lau khô các loại vật liệu\n👉 Ngoài ra còn có thể dùng để lau đồ bằng inox không rỉ, đồ sứ hoặc các đồ vật khác..."},{"id":"sp-24129082852","shopeeId":"24129082852","sku":"","order":111,"name":"Tỷ trọng kế đo độ mặn bể cá có đo nhiệt độ - chính xác cao | Up Aqua","brand":"UP AQUA","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":67000,"maxPrice":100000,"stock":51,"variants":[{"id":"168192164468","name":"Loại nhỏ 20cm","sku":"titrongkebe","price":67000,"stock":6},{"id":"168192164467","name":"Loại lớn 27cm","sku":"titrongkelon","price":100000,"stock":45}],"image":"assets/shopee/24129082852.webp","shopeeUrl":"https://shopee.vn/product/31849504/24129082852","specs":["2 phân loại","Kho: 51"],"description":"👑 TÊN SẢN PHẨM: Tỷ trọng kế nước mặn\n👑 MÔ TẢ SẢN PHẨM:\n👉 Đến từ thương hiệu Up-aqua ( Đài Loan) có nhiều năm kinh nghiệm trong sản xuất đồ thiết bị cá cảnh\n👉 Dễ dàng sử dụng\n👉 Độ chính xác cao đảm bảo cho bể cá biển\n👉 Chỉ báo màu xanh lá cây là phạm vi nhiệt độ nước và trọng lượng riêng lý tưởng cho hầu hết các bể cá nước mặn\n👉 Chất liệu thủy tinh\n👉 Thông số:\n- Tỉ trọng kế lớn: 27cm\n- Tỉ trọng kế bé: 20cm"},{"id":"sp-24114462422","shopeeId":"24114462422","sku":"chongontatloc","order":112,"name":"Đĩa giảm thanh túi lọc bể cá nước mặn, bể nước ngọt","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":40000,"maxPrice":40000,"stock":58,"variants":[{"id":"250355797982","name":"Mặc định","sku":"chongontatloc","price":40000,"stock":58}],"image":"assets/shopee/24114462422.webp","shopeeUrl":"https://shopee.vn/product/31849504/24114462422","specs":["Kho: 58","SKU: chongontatloc"],"description":"👑 TÊN SẢN PHẨM: ĐĨA GIẢM THANH TẤT LỌC\n👑 MÔ TẢ SẢN PHẨM\n👉 Bộ giảm thanh của tất lọc sẽ làm giảm tiếng ồn nhỏ do nước chảy qua tất\n👉 Được thiết kế để vừa vặn hoàn hảo bên trong vòng tất lọc tiêu chuẩn.\n👉 Được làm từ chất liệu nhựa cao cấp an toàn cho bể cá\n👉 Đường kính 9cm"},{"id":"sp-24034229664","shopeeId":"24034229664","sku":"","order":113,"name":"Lau kính FLIPPER FLOAT - Cọ rêu nam châm cao cấp dùng cho bể cá cảnh biển, bể thuỷ sinh","brand":"FLIPPER","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":865000,"maxPrice":1337000,"stock":0,"variants":[{"id":"251303120581","name":"Flipper Nano 6mm","sku":"flippernano","price":865000,"stock":0},{"id":"251303120582","name":"Flipper Float 12mm","sku":"flipperfloat","price":1337000,"stock":0}],"image":"assets/shopee/24034229664.webp","shopeeUrl":"https://shopee.vn/product/31849504/24034229664","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Lau kính FLIPPER FLOAT\n👑 THÔNG TIN SẢN PHẨM:\n👉 Lau kính Flipper được chế tạo với các nam châm hiếm thấy, có độ hút mạnh nhất hiện nay cho phép làm sạch hồ cá biển có độ dày lên đến 12mm ( bản FLIPPER FLOAT ), 6mm ( bản FLIPPER FLOAT NANO )\n👉 Lau kính Flipper được thiết kế 2 trong 1 duy nhất trên thị trường vừa có tác dụng làm sạch các mảng bẩn đơn giản vừa có tác dụng làm sạch cả các đám rêu cứng đâu .\n👉 Lau kính Flipper trở thành một dụng cụ vệ sinh đa chức năng giúp cho việc vệ sinh bể chở nên dễ dãng và nhanh chóng hơn bao giờ hết\n👉 Phần lưỡi cạo được chế tạo bằng thép không gỉ giúp việc loại bỏ các cặn bã cứng trở nên dễ dàng hơn so với các sản phẩm trước đây. Ở sản phẩm này mặt lưỡi còn có các khe hở giúp hạn chế việc mắc các hạt cát và làm giảm khả năng trầy xước kính. Vì vậy bạn chỉ nên sử dụng mặt lưỡi flipper khi làm vệ sinh gần phần đáy hồ ( gần bề mặt cát ).\n👉 Nếu để lại Flipper trong hồ cá bạn nên kiểm tra thường xuyên để loại bỏ các cặn canxi hoặc sinh vật nhỏ bám trên nó.\n👉 không đặt Flipper bên cạnh cách thiết bị điện tử hoặc điều kiện nhiệt độ trên 100 độ"},{"id":"sp-24010663987","shopeeId":"24010663987","sku":"","order":114,"name":"(FRAG SIÊU LỚN 10X10CM) Đế frag gắn san hô cho bể cá biển, hình Vuông, bẻ được, chất liệu gốm sứ","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":51000,"maxPrice":51000,"stock":39,"variants":[{"id":"255270584411","name":"Số lượng","sku":"frag10x10x7","price":51000,"stock":39}],"image":"assets/shopee/24010663987.webp","shopeeUrl":"https://shopee.vn/product/31849504/24010663987","specs":["10X10CM","Kho: 39"],"description":"👑 TÊN SẢN PHẨM: ĐẾ FRAG VUÔNG 10X10X0,7CM\n👑 MÔ TẢ SẢN PHẨM\n👉 Chất liệu: Gốm sứ\n👉 Kích thước: Khoảng 10X10X0.7cm\n👉 Thiết kế có những rãnh để chia thành 16 ô nhỏ, mỗi ô nhỏ kích thước sẽ là 2,5x3,5cm, có thể bẻ và sử dụng dễ dàng\n👉 Phù hợp với mọi loại san hô\n👉 Sản xuất bằng chất liệu sứ cao cấp, bền đẹp cho thời gian sử dụng lâu dài.\n👉 Nhỏ và nhẹ, nhưng sẽ không ảnh hưởng đến san hô giống, dễ bảo quản và xử lý.\n👉 Gốm nung ở nhiệt độ cao, chất liệu an toàn, không ảnh hưởng đến tình trạng nước và san hô.\n👉 Bền và thân thiện với môi trường, an toàn cho bể san hô của bạn."},{"id":"sp-23763991796","shopeeId":"23763991796","sku":"","order":115,"name":"Giá đỡ frag san hô Acrylic Màu Dạ Quang - Giá treo frag san hô - Giá đỡ san hô hít kính","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":29000,"maxPrice":99000,"stock":30,"variants":[{"id":"138947228343","name":"2 Hít kính thay thế","sku":"hitkinh","price":29000,"stock":5},{"id":"245397794942","name":"Giá 1 lỗ Cam","sku":"1locam","price":60000,"stock":5},{"id":"245397794944","name":"Giá 1 lỗ Vàng","sku":"1lovang","price":60000,"stock":7},{"id":"245397794941","name":"Giá 1 lỗ Xanh","sku":"1loxanh","price":60000,"stock":5},{"id":"245397794943","name":"Giá 1 lỗ Đỏ","sku":"1lodo","price":60000,"stock":4},{"id":"245397794946","name":"Giá 3 lỗ Cam","sku":"3locam","price":99000,"stock":3},{"id":"245397794948","name":"Giá 3 lỗ Vàng","sku":"3lovang","price":99000,"stock":0},{"id":"245397794945","name":"Giá 3 lỗ Xanh","sku":"3loxanh","price":99000,"stock":0},{"id":"245397794947","name":"Giá 3 lỗ Đỏ","sku":"3lodo","price":99000,"stock":1}],"image":"assets/shopee/23763991796.webp","shopeeUrl":"https://shopee.vn/product/31849504/23763991796","specs":["9 phân loại","Kho: 30"],"description":"👑 TÊN SẢN PHẨM: GIÁ ĐỠ SAN HÔ ACRYLIC PHẢN QUANG\n👑MÔ TẢ SẢN PHẨM\n👉 Kích thước loại 3 lỗ-Xấp xỉ 150x45mm\n👉 Kích thước loại 1 lỗ Xấp xỉ 60x80mm\n👉 Giá đỡ san hô Acrylic Màu Phản Quang dùng để đỡ San hô trong bể nước mặn\n👉 Được làm từ chất liệu acrylic cao cấp, bền đẹp và không độc hại.\n👉 Giá đỡ frag san hô được thiết kế Với các hít kính hút mạnh, có thể treo chặt vào thành bể.\n👉 Cấu trúc nhỏ gọn, nhẹ, dễ làm sạch và bảo trì.\n👉 Thích hợp cho san hô biển, và cũng có thể được đặt trong bể cá thủy sinh.\n👉 Các góc bo tròn của giá đỡ giúp cá không bị hại."},{"id":"sp-23684446556","shopeeId":"23684446556","sku":"Fragbe50","order":116,"name":"Đế frag gắn san hô, frag dán san hô, frag bẻ san hô cho bể nước mặn, bể cá biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":99000,"maxPrice":349000,"stock":15,"variants":[{"id":"108215994589","name":"Frag 5x5cm,Combo 12 chiếc","sku":"frag50x50sl12","price":99000,"stock":5},{"id":"108215994590","name":"Frag 5x5cm,Combo 24 chiếc","sku":"frag50x50sl24","price":179000,"stock":7},{"id":"108215994591","name":"Frag 5x5cm,Combo 48 chiếc","sku":"frag50x50sl48","price":349000,"stock":3}],"image":"assets/shopee/23684446556.webp","shopeeUrl":"https://shopee.vn/product/31849504/23684446556","specs":["3 phân loại","Kho: 15","SKU: Fragbe50"],"description":"👑 TÊN SẢN PHẨM: ĐẾ FRAG SAN HÔ XUÔNG 50X50\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu bằng gốm không xi măng, không thạch cao, cực kỳ an toàn với bể cá, đặc biệt là bể san hô. Lọc thấm nước và thoáng khí, có thể dùng làm đế frag san hô, nuôi san hô, làm vật liệu lọc bể cá.\n👉 Đế san hô dạng lưới, kích thước một tấm kích thước 50x50x5 mm hoặc 100x100x7mm, có thể cắt và bẻ, sử dụng dễ dàng\n👉 Thích hợp cho những loại san hô như Zoa, Cỏ, Monti, Sao băng..."},{"id":"sp-23487135745","shopeeId":"23487135745","sku":"ongnhomman","order":117,"name":"Bút đo độ mặn - khúc xạ kế cho hồ cá biển tự bù nhiệt ATC - Ống nhòm mặn - có dung dịch hiệu chuẩn.","brand":"BO AQUARIUM","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":268000,"maxPrice":268000,"stock":10,"variants":[{"id":"214773886432","name":"Mặc định","sku":"ongnhomman","price":268000,"stock":10}],"image":"assets/shopee/23487135745.webp","shopeeUrl":"https://shopee.vn/product/31849504/23487135745","specs":["Kho: 10","SKU: ongnhomman"],"description":"👑 TÊN SẢN PHẨM: BÚT ĐO ĐỘ MẶN\n👑 THÔNG TIN SẢN PHẨM:\nBộ sản phẩm gồm:\n👉 1 x Khúc xạ kế đo độ mặn\n👉 1 x Ống hút\n👉 1 x lọ dung dịch hiệu chuẩn\n👉 1 x Vải lau\n👉 1 x Tua vít nhỏ\n👉 1 x Hộp bảo vệ\n👉 1 x Hướng dẫn sử dụng\n👑 MÔ TẢ SẢN PHẨM\n👉 Phạm vi đo: w / w 0-10%\n👉 Đơn vị tối thiểu: w / w 1\n👉 Độ chính xác: ± 1\n👉 Chiều dài: 18CM\n👉 Chịu lực tốt (Nhôm bền) 100% hàng mới và chất lượng cao\n👉 Được sản xuất và thiết kế chuyên nghiệp để thổi khí hiệu quả, làm sạch các bộ phận và bề mặt\n👉 Làm bằng kim loại\n👉 Đi kèm với một vòi dự phòng 10cm và lọ nước cân chỉnh ống nhòm.\n👉 Khúc xạ kế này được thiết kế theo nguyên tắc đo nồng độ chất lỏng khác nhau có chỉ số khúc xạ khác nhau, với các đặc điểm nhanh và chính xác.\n👉 Tự động bù nhiệt độ, nhiệt độ của mẫu nước sẽ không ảnh hưởng đến việc đọc kết quả."},{"id":"sp-23461641831","shopeeId":"23461641831","sku":"","order":118,"name":"RED STARFISH - Chân kê skimmer điều chỉnh được độ cao - Kê skimmer bể cá biển","brand":"RED STARFISH","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":314000,"maxPrice":426000,"stock":6,"variants":[{"id":"147122264903","name":"160x160mm","sku":"chanke16","price":314000,"stock":2},{"id":"147122264904","name":"190x190mm","sku":"chanke19","price":370000,"stock":1},{"id":"147122264905","name":"230x230mm","sku":"chanke23","price":426000,"stock":3}],"image":"assets/shopee/23461641831.webp","shopeeUrl":"https://shopee.vn/product/31849504/23461641831","specs":["3 phân loại","Kho: 6"],"description":"👑 TÊN SẢN PHẨM: CHÂN KÊ SKIMMER RED STARFISH\n👑 MÔ TẢ SẢN PHẨM:\n👉 Có thể điều chỉnh độ cao phù hợp với từng bể. Độ cao điều chỉnh từ 90-150mm.\n👉 Giúp skimmer chắc chắn hơn so với kê trên vật liệu lọc\n👉 Không làm vỡ vll khi kê skim\n👉 Không gây tắc sum\n👉 Có 3 kích cỡ:\n- 160x160\n- 190x190\n- 230x230"},{"id":"sp-22887138397","shopeeId":"22887138397","sku":"thucanyeye","order":119,"name":"Thức ăn cá biển Yeye - Thức ăn dạng lá cho cá biển - Thức ăn giàu tảo và vitamin cho cá biển","brand":"YEE","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":169000,"maxPrice":169000,"stock":0,"variants":[{"id":"197172028304","name":"Mặc định","sku":"thucanyeye","price":169000,"stock":0}],"image":"assets/shopee/22887138397.webp","shopeeUrl":"https://shopee.vn/product/31849504/22887138397","specs":["Hết tạm thời","SKU: thucanyeye"],"description":"👑 TÊN SẢN PHẨM: CÁM LÁ YEYE\n👑 MÔ TẢ SẢN PHẨM:\n👉 Là thức ăn dạng lá.\n👉 Không váng dầu cũng như không gợn bẩn.\n👉 Với hàm lượng dinh dưỡng cao, vì thế cho ăn ít, đỡ tốn cám nhưng cá vẫn lớn và phát triển khoẻ mạnh.\n👑 THÀNH PHẦN DINH DƯỠNG:\n👉 Crude Protein (min) 46.5.0%\n👉 Crude Fat (min) 3.0%\n👉 Crude Fiber (max) 1,8%\n👉 Crude Ash (max) 6%\n👉 Calcium (min) 17%\n👉 Khối lượng 280ml\n👑 Bảo quản ở nơi khô ráo tránh ánh sáng trực tiếp."},{"id":"sp-22885527372","shopeeId":"22885527372","sku":"Fragvuong40","order":120,"name":"Đế frag gắn san hô, frag dán san hô, frag vuông san hô cho bể nước mặn, bể cá biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":77000,"maxPrice":145000,"stock":5,"variants":[{"id":"147093329056","name":"Frag 40x40,10 cái","sku":"frag40x40sl10","price":77000,"stock":4},{"id":"207146361528","name":"Frag 40x40,20 cái","sku":"frag40x40sl20","price":145000,"stock":1}],"image":"assets/shopee/22885527372.webp","shopeeUrl":"https://shopee.vn/product/31849504/22885527372","specs":["2 phân loại","Kho: 5","SKU: Fragvuong40"],"description":"👑 TÊN SẢN PHẨM: Đế frag san hô xuông 40x40x5mm\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu bằng sứ nung dễ thấm nước, không bị vỡ vụn.\n👉 Không gây hại cho bể và san hô.\n👉 Sử dụng được với tất cả san hô."},{"id":"sp-22863959004","shopeeId":"22863959004","sku":"kinhngamsanho","order":121,"name":"Kính ngắm san hô - kính lọc ánh sáng xanh bể cá nước mặn - Kinh vàng","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":65000,"maxPrice":65000,"stock":32,"variants":[{"id":"59748707908","name":"Mặc định","sku":"kinhngamsanho","price":65000,"stock":32}],"image":"assets/shopee/22863959004.webp","shopeeUrl":"https://shopee.vn/product/31849504/22863959004","specs":["Kho: 32","SKU: kinhngamsanho"],"description":"👑 TÊN SẢN PHẨM: KÍNH NGẮM SAN HÔ\n👑 MÔ TẢ SẢN PHẨM:\n👉 Ngắm san hô cực đẹp cực rõ nét, được làm bằng chất liệu nhựa abs và mika chất lượng cao, có thể lồng thêm kính cận để ngắm san hô, kính giúp nhìn màu sắc san hô 1 cách rõ nét nhất.\n👉 Có thể dùng thay lens chụp ảnh."},{"id":"sp-22863229835","shopeeId":"22863229835","sku":"tdsvastocean","order":122,"name":"Thiết bị đo TDS Vastocean - Thiết bị đo TDS công nghệ mới, gắn trực tiếp vào đường nước ra máy lọc RO","brand":"VASTOCEAN","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":89000,"maxPrice":268000,"stock":28,"variants":[{"id":"262511505308","name":"Bút TDS","sku":"tdsbut","price":89000,"stock":9},{"id":"262511505309","name":"Đo TDS spring","sku":"tdsspring","price":212000,"stock":2},{"id":"371177413173","name":"Đo lưu lượng","sku":"doluuluong","price":224000,"stock":9},{"id":"262511505310","name":"Đo TDS Vastocean","sku":"tdsvastocean","price":268000,"stock":8}],"image":"assets/shopee/22863229835.webp","shopeeUrl":"https://shopee.vn/product/31849504/22863229835","specs":["4 phân loại","Kho: 28","SKU: tdsvastocean"],"description":"👑 TÊN SẢN PHẨM: Thiết bị đo TDS công nghệ mới Vastocean\n👑 MÔ TẢ SẢN PHẨM:\n👉 Có 3 đèn báo mức TDS có thể cài đặt\n👉 0-50 đèn báo xanh\n👉 50-300 đèn vàng\n👉 300 trở lên đèn báo đỏ\n👉 Với thiết kế nối nhanh hai đầu vô cùng tiện lợi trong việc lắp đặt\n#redsea_ab+ #redseasalt #red_sea_salt\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#skimmer #skimmerboyu #skimmer_boyu #skimmernano70 #skimmer_nano_70 #skimmermini #skimmer_mini #skimmerae301 #skimmer_ae_301 #skimmertreo #skimmer_treo #skimmernano50 #skimmer_nano50 #skimmeraquaexcel #skimmer_aqua_excel #skimmercu5 #skimmer_cu5 #skimmersq90 #skimmer_sq90\n#muốiredsea #muối_redsea #muoiredsea #muoi_redsea #muốiredseatím #muối_red_sea_tím #muoiredseatim #muoi_red_sea_tim #muốiredseaxanh #muối_red_sea_xanh #muoiredseaxanh #muoi_red_sea_xanh\n#bút_đo_độ_mặn #butdodoman #but_do_do_man #bútđođộmặncủanước #bút_đo_độ_mặn_của_nước #butdodomancuanuoc #but_do_do_man_cua_nuoc #máytạosóngtóclớn #máy_tạo_sóng_tóc_lớn #maytaosongtoclon #may_tao_song_toc_lon #máytạosóngjebao #máy_tạo_sóng_jebao #maytaosongjebao #may_tao_song_jebao #bioptim #skimmernano70 #skimmer_nano_70 #ốngnhòmđođộmặn #ống_nhòm_đo_độ_mặn #ongnhomdodoman #ong_nhom_do_do_man #skimmermini #skimmer_mini #skimmerqq2 #skimmer_qq2 #skimmernano50 #skimmer_nano_50 #skimmeraquaexcel #skimmer_aqua_excel #bútđođộmặnph5trong1 #bút_đo_độ_mặn_ph_5_trong_1 #butdodomanph5trong1 #but_do_do_man_ph_5_trong_1 #thướcđođộmặnresun #thước_đo_độ_mặn_resun #thuocdodomanresun #t\n#máytạosónghồc"},{"id":"sp-22860034514","shopeeId":"22860034514","sku":"fraglucgiac","order":123,"name":"Đế frag dán san hô, frag gắn san hô, frag lục giác cho bể cá biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":33000,"maxPrice":145000,"stock":37,"variants":[{"id":"232231874991","name":"Frag lục giác 23mm,5 cái","sku":"fraglucgiac23sl5","price":33000,"stock":9},{"id":"232231874993","name":"Frag lục giác 35mm,5 cái","sku":"fraglucgiac35sl5","price":43000,"stock":16},{"id":"232231874992","name":"Frag lục giác 23mm,10 cái","sku":"fraglucgiac23sl10","price":61000,"stock":3},{"id":"232231874994","name":"Frag lục giác 35mm,10 cái","sku":"fraglucgiac35sl10","price":73000,"stock":3},{"id":"217146357522","name":"Frag lục giác 23mm,20 cái","sku":"fraglucgiac23sl20","price":118000,"stock":3},{"id":"217146357521","name":"Frag lục giác 35mm,20 cái","sku":"fraglucgiac35sl20","price":145000,"stock":3}],"image":"assets/shopee/22860034514.webp","shopeeUrl":"https://shopee.vn/product/31849504/22860034514","specs":["6 phân loại","Kho: 37","SKU: fraglucgiac"],"description":"👑 TÊN SẢN PHẨM: ĐẾ FRAG SAN HÔ LỤC GIÁC\n👑 MÔ TẢ SẢN PHẨM:\n👉 Đế frag san hô lục giác kích thước 23mm hoặc 35mm\n👉 Chất liệu bằng sứ nung dễ thấm nước, không bị vỡ vụn.\n👉 Không gây hại cho bể và san hô.\n👉 Sử dụng được với tất cả san hô."},{"id":"sp-22760909073","shopeeId":"22760909073","sku":"","order":124,"name":"Rong biển khô cho cá cảnh biển 50 lá - Thức ăn cho dòng tang","brand":"BO AQUARIUM","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":73000,"maxPrice":235000,"stock":27,"variants":[{"id":"232273999643","name":"50 lá","sku":"Rong","price":73000,"stock":2},{"id":"158572029017","name":"Kẹp rong nhựa","sku":"kepronggiare","price":95000,"stock":0},{"id":"184772069477","name":"Kẹp rong Vastocean","sku":"Keprongvas","price":235000,"stock":25}],"image":"assets/shopee/22760909073.webp","shopeeUrl":"https://shopee.vn/product/31849504/22760909073","specs":["3 phân loại","Kho: 27"],"description":"👑 TÊN SẢN PHẨM: THỨC ĂN RONG KHÔ CHO CÁ BIỂN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Rong tổng hợp bổ sung chuyên dụng cho cá dòng tang.\n👉 Cung cấp đầy đủ chất dinh dưỡng, an toàn cho bể cá. Không làm tăng N,P\n👉 Là thức ăn cho cá biển có nguồn gốc thực vật, phù hợp cho các dòng cá ăn thực vật.\n👉 Rong biển chuyên dụng dành cho cá cảnh,cá biển,đầy đủ dinh dưỡng và an toàn cho cá\n👉 Miếng kích thước 5x7cm\n👉 Gói 50 miếng."},{"id":"sp-22661636183","shopeeId":"22661636183","sku":"npx","order":125,"name":"NPx - VẬT LIỆU KHỬ NO3, PO4 BIO PELLET - vật liệu cho lò đảo Biopellet","brand":"BO AQUARIUM","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":179000,"maxPrice":561000,"stock":9,"variants":[{"id":"214773860497","name":"NPx 50ml (chiết)","sku":"npx50ml","price":179000,"stock":4},{"id":"240540954655","name":"MS 100ml (chiết)","sku":"ms100ml","price":219000,"stock":1},{"id":"214773860498","name":"NPX 100ml (chiết)","sku":"npx100ml","price":324000,"stock":3},{"id":"240540954656","name":"MS 200ml (chiết)","sku":"ms200ml","price":354000,"stock":0},{"id":"214773860496","name":"NPx 200ml seal","sku":"npx200ml","price":561000,"stock":1}],"image":"assets/shopee/22661636183.webp","shopeeUrl":"https://shopee.vn/product/31849504/22661636183","specs":["5 phân loại","Kho: 9","SKU: npx"],"description":"👑 TÊN SẢN PHẨM: VẬT LIỆU KHỬ NO3, PO4 BIO PELLET\n👑 MÔ TẢ SẢN PHẨM:\n👉 BioPellet là các polyme phân hủy sinh học dạng viên, cung cấp nguồn thực phẩm cho vi khuẩn đồng hóa nitrate và phosphate.\n👉 Chỉ dẫn: NPX Bioplastics được lắp đặt tốt nhất trong một lò phản ứng. Sử dụng 100 ml Bioplastics trên 100 L (khoảng 25 gallon). Sau 2-4 tuần, nồng độ nitrat và phosphate sẽ giảm.\n👉 Chú ý: Duy trì đủ lưu lượng nước qua NPX Bioplastics để ngăn chặn việc sản xuất khí hydrogen sulfide. Sử dụng tuần hoàn nước mạnh, sục khí, và / hoặc tràn nước bề mặt trong bể cá để duy trì độ bão hòa oxy cao khi sử dụng sản phẩm này vì ảnh hưởng mạnh đến độ bão hòa oxy. Việc sử dụng NPX Bioplastics trong bể cá biển phải được đi kèm với việc sử dụng một protein skimmer."},{"id":"sp-22587138350","shopeeId":"22587138350","sku":"jebaoass600","order":126,"name":"JEBAO - Auto Skimmer Security ASS 600 Jebao Cảm biến chống tràn skimmer bảo vệ hệ thống bể cá biển","brand":"JEBAO","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":785000,"maxPrice":785000,"stock":0,"variants":[{"id":"197171993598","name":"Mặc định","sku":"jebaoass600","price":785000,"stock":0}],"image":"assets/shopee/22587138350.webp","shopeeUrl":"https://shopee.vn/product/31849504/22587138350","specs":["Hết tạm thời","SKU: jebaoass600"],"description":"👑 TÊN SẢN PHẨM: Auto Skimmer Security ASS- 600 Jebao\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thiết bị cảm biến chống tràn skimmer bảo vệ hệ thống hồ cá của bạn.\n👉 Dùng được cho tất cả các loại skimmer\n👉 Cảm biến mực nước skimmer dâng lên đến điểm hít tự ngắt skim.\n👉 Điện áp đầu vào: AC 220-240V\n👉 Công suất tải tối đa: 600W\n👉 Chiều dài cáp: 3M\n👉 Độ dày tối đa: 8MM"},{"id":"sp-22585615743","shopeeId":"22585615743","sku":"phytonano","order":127,"name":"Phytoplankton - Phyto - thực vật phù du - vi tảo - thức ăn san hô","brand":"BO AQUARIUM","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":89000,"maxPrice":169000,"stock":110,"variants":[{"id":"366527154356","name":"Nano 500ml","sku":"nano500","price":89000,"stock":24},{"id":"366527154358","name":"Nano 50ml cô đặc","sku":"nanodac50","price":89000,"stock":20},{"id":"366527154360","name":"Iso 500ml","sku":"iso500","price":99000,"stock":6},{"id":"366527154362","name":"Iso50ml cô đặc","sku":"isodac50","price":99000,"stock":8},{"id":"366527154364","name":"Môi trường F2","sku":"F2","price":139000,"stock":7},{"id":"366527154357","name":"Nano 1000ml","sku":"nano1000","price":159000,"stock":11},{"id":"366527154359","name":"Nano 100ml cô đặc","sku":"nanodac100","price":160000,"stock":20},{"id":"366527154363","name":"Iso 100ml cô đặc","sku":"isodac100","price":165000,"stock":5},{"id":"366527154361","name":"Iso 1000ml","sku":"iso1000","price":169000,"stock":9}],"image":"assets/shopee/22585615743.webp","shopeeUrl":"https://shopee.vn/product/31849504/22585615743","specs":["9 phân loại","Kho: 110","SKU: phytonano"],"description":"👑 TÊN SẢN PHẨM: PHYTOPLANKTON\n👑 MÔ TẢ SẢN PHẨM:\n👉 Phytoplankton là loại thực vật phù du nước biển hay còn gọi là vi tảo. được nuôi cấy và bảo quản trong phòng lạnh tiêu chuẩn, đảm bảo chất lượng và độ khỏe của tảo\nphân loại:\n👉 Nannochloropsis ( tảo lục, màu xanh) kích thước 2-4 micromet\n👉 Tetraselmis ( tảo lục, màu xanh) kích thước 8-16 micromet\n👉 isochrysis ( tảo khuê, màu nâu) kích thước 4-5 micromet\n👉 Thalassiosira ( tảo khuê, màu nâu) kích thước 4-32micromet\nsản phẩm dùng làm thức ăn cho động vật phù du, san hô và các loài nhuyễn thể 2 mảnh vỏ như ngao sò\n👉 Kích thước tế bào tảo nanno nhỏ nhất, thứ 2 là iso, thứ 3 là tetra, và kích thước lớn nhất là thalas\n👉 Dinh dưỡng: tảo tetra có dinh dưỡng thấp nhất, thứ 2 là nanno, thứ ba là thalas và dinh dưỡng cao nhất là iso\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Tảo iso và nanno thích hợp cho tất cả các loài san hô SPS, Soft, LPS\n👉 Tảo tetra, thalas thích hợp cho các loài có polyp lớn như đa phần lps( búa, mè, diêm....)\n👉 Các bạn nên kết hợp 2 loại Nano và iso để san hô được hấp thụ đầy đủ dưỡng chất nhất.( Nano có chứa nhiều EPA, còn iso có hàm lượng DHA cao)\n👉 Cho ăn hàng ngày 10ml phytoplanton cho 100 lít nước bể nuôi để cho san hô quen dần thức ăn và tăng dần lên tùy theo mật độ san hô trong bể nhiều hay ít để chủ động cho ăn tăng lên\n👑 CHÚ Ý:\n👉 Cho ăn quá nhiều có thể dẫn đến tăng No3 và Po4 vì trong nước tảo có chứa dinh dưỡng thức ăn của chúng là 2 thành phần chính kể trên.\n👉 Vấn đề No3 và Po4 cũng ko đáng ngại nhiều với những bể đã ổn định khi chúng được hấp thụ bởi chính những tế bào tảo sống khi san hô chưa kịp ăn hết, các loài rong tảo có lợi có sẵn trong bể, lò rong và lò khử\n👑 LỜI KHUYÊN:\n👉 Với sự kết hợp của 2 loại tảo là Nano và iso là tối ưu cho tất cả các hệ sinh thái trong bể. thalas và tetra các bạn có thể bổ xung cho đa dạng.\n👑 Để đảm bảo chất lượng các bạn đặt hàng trước để bên mình chủ động ngày thu và đóng tảo nhằm đảm bảo từ khi đóng chai đến khi tới tay các bạn được rút ngắn ngày nhất có thể.\n👑 Việc gửi hàng có thể chậm trễ hơn các loại hàng khác. Mong các bạn thông cảm."},{"id":"sp-22487083183","shopeeId":"22487083183","sku":"","order":128,"name":"Kẹp rong cho hồ cá biển Vastocean loại tốt","brand":"VASTOCEAN","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":67000,"maxPrice":297000,"stock":79,"variants":[{"id":"108247681066","name":"Rong biển khô","sku":"Rongkho","price":67000,"stock":29},{"id":"108247681065","name":"Kẹp rong Vastocean","sku":"Keprongvas","price":246000,"stock":25},{"id":"108247681067","name":"Combo Kẹp và rong","sku":"combokeprongvas","price":297000,"stock":25}],"image":"assets/shopee/22487083183.webp","shopeeUrl":"https://shopee.vn/product/31849504/22487083183","specs":["3 phân loại","Kho: 79"],"description":"👑 TÊN SẢN PHẨM: KẸP RONG BIỂN VASTOCEAN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kẹp nhựa độc đáo này có một ống hút lớn giữ chắc các loại rong biển dành cho các loại cá dòng Tang\n👉 Gắn vào bể vô cùng dễ dàng và bám chắc vào kính,phù hợp cho hồ <15mm kính\n👉 Được làm bằng nhựa nổi trong nước, bạn có thể dễ dàng lấy ra nếu bị rơi.\n👉 100% là nhựa, an toàn cho hồ cá biển vì không có kim loại."},{"id":"sp-22361637324","shopeeId":"22361637324","sku":"khuco2","order":129,"name":"CO2 REMOVE gói 500g - VẬT LIỆU LỌC KHÔNG KHÍ LOẠI BỎ 95% CO2 giảm rêu tảo và tăng PH","brand":"BO AQUARIUM","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":107000,"maxPrice":212000,"stock":23,"variants":[{"id":"118248193117","name":"500g","sku":"vlkhuco2","price":107000,"stock":4},{"id":"195010561263","name":"Vỏ lọc Acrylic","sku":"volocacrylic","price":134000,"stock":9},{"id":"240270599809","name":"Kèm vỏ lọc","sku":"vlkhuco2kemvo","price":212000,"stock":10}],"image":"assets/shopee/22361637324.webp","shopeeUrl":"https://shopee.vn/product/31849504/22361637324","specs":["3 phân loại","500g","Kho: 23"],"description":"👑 TÊN SẢN PHẨM: VẬT KIỂU KHỬ CO2 - CO2 REMOVE\n👑 MÔ TẢ SẢN PHẨM:\n👉 Bộ lọc không khi, kết nối với protein skimmer như 1 bộ lọc, loại bỏ 95% CO2 và các hạt bụi mịn từ không khí\n👉 Các hạt sẽ đổi từ màu hồng đậm sang màu trắng khi hết tác dụng\n👉 Loại bỏ CO2 giúp nâng cao và duy trì nồng độ pH ổn định rất có lợi cho sức khỏe tổng thể của bể cá của bạn, cải thiện sức khỏe và sự phát triển của san hô là một biện pháp phòng ngừa hiệu quả để loại bỏ các chất ô nhiễm airbourne xâm nhập vào bể cá.\n👉 Kết nối với hệ thống hút khí skimmer protein để loại bỏ CO2 mà tảo cần để phát triển. Nếu không có CO2, tảo không thể quang hợp và theo cách này CO2 trở thành yếu tố hạn chế đối với tất cả các loài tảo (tảo lam, tảo tóc, v.v.)"},{"id":"sp-22087210899","shopeeId":"22087210899","sku":"","order":130,"name":"SƯỞI PERIHA 50W, 100W, 200W, 300W, 500W CÓ VỎ BỌC NHỰA","brand":"PERIHA","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":156000,"maxPrice":258000,"stock":0,"variants":[{"id":"232313089746","name":"50W","sku":"he50","price":156000,"stock":0},{"id":"232313089747","name":"100W","sku":"he100","price":179000,"stock":0},{"id":"232313089748","name":"200W","sku":"he200","price":201000,"stock":0},{"id":"232313089749","name":"300W","sku":"he300","price":224000,"stock":0},{"id":"232313089750","name":"500W","sku":"he500","price":258000,"stock":0}],"image":"assets/shopee/22087210899.webp","shopeeUrl":"https://shopee.vn/product/31849504/22087210899","specs":["5 phân loại","50W","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: SƯỞI PERIHA 50W, 100W, 200W, 300W, 500W CÓ VỎ BỌC NHỰA\n👑 MÔ TẢ SẢN PHẨM\n👉 Sưởi an toàn cho bể cá\n👉 Sử dụng thuỷ tinh chống vỡ nổ\n👉 Thiết kế nhỏ gọn, thẩm mỹ\n👉 Độ chính xác cao\n👉 Thích hợp cho bể nước ngọt và nước mặn\n👉 Sử dụng cho bể có thể tích < 300lit nước\n👉 Khi hoạt động sẽ có đèn báo\n👉 Ngắt điện trước khi tháo sưởi ra khỏi bể\n👉 Chiều dài sưởi:\n👉 LOẠI 50W: 25CM\n👉 LOẠI 100W: 30CM\n👉 LOẠI 200W: 35CM\n👉 LOẠI 300W: 40CM\n👉 LOẠI 500W: 46CM"},{"id":"sp-21895498497","shopeeId":"21895498497","sku":"AiptasiaControl","order":131,"name":"Aiptasia Control Maxspect - diệt quỳ chân ngỗng cho bể cá cảnh biển biển","brand":"MAXSPECT","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":381000,"maxPrice":381000,"stock":1,"variants":[{"id":"128800923489","name":"Chai 100ml","sku":"MaxspectAiptasia","price":381000,"stock":1}],"image":"assets/shopee/21895498497.webp","shopeeUrl":"https://shopee.vn/product/31849504/21895498497","specs":["Kho: 1","SKU: AiptasiaContro"],"description":"👑 TÊN SẢN PHẨM: Maxspect Aiptasia Control\n👑 MÔ TẢ SẢN PHẨM:\n👉 Loại bỏ Aiptasia một cách hiệu quả và an toàn hơn bao giờ hết!\n👉 Hiệu quả loại bỏi Aiptasia\n👉 100% an toàn cho bể nước mặn\n👉 Không làm ảnh hưởng các chỉ số trong bể\n👉 Để sử dụng trong bể cá rạn san hô\n👉 Sẽ không ảnh hưởng đến hóa học nước\n👉 Dễ sử dụng\n👉 Maxspect Aiptasia Control là một loại keo đặc, giống như keo, có thể dễ dàng tiêm vào gần hải quỳ có vấn đề mà không bị dòng nước cuốn đi. Nó được bào chế để kích thích phản ứng nạp, khuyến khích Aptasia tiêu thụ hỗn hợp sệt mà không cần rút. Sau đó, dung dịch sẽ hòa tan hải quỳ từ trong ra ngoài chỉ trong vài phút sau khi uống. Bất kỳ dung dịch còn lại nào sẽ hòa tan vào cột nước dưới dạng các ion canxi và hydroxit, hoàn toàn an toàn cho rạn san hô và thậm chí có lợi cho sự phát triển của bộ xương san hô.\n👑 BỘ SẢN PHẨM BAO GỒM:\n👉 1x 100m: / chai Aiptasia Control 3,4 fl oz\n👉 1x ống tiêm\n👉 2x đầu kim\n👉 Thể tích: 100ml"},{"id":"sp-21895086383","shopeeId":"21895086383","sku":"","order":132,"name":"Thức ăn cao cấp cho cá nước mặn OCEAN NUTRITION dạng hạt, loại màu xanh lá Chiết lẻ 20gr, 40gr","brand":"OCEAN NUTRITION","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":89000,"maxPrice":174000,"stock":28,"variants":[{"id":"138784622856","name":"20gam","sku":"oceannutrition20g","price":89000,"stock":19},{"id":"138784622857","name":"40gam","sku":"oceannutrition40g","price":174000,"stock":9}],"image":"assets/shopee/21895086383.webp","shopeeUrl":"https://shopee.vn/product/31849504/21895086383","specs":["2 phân loại","20gr","Kho: 28"],"description":"👑 TÊN SẢN PHẨM: THỨC ĂN CÁ CẢNH CAO CẤP FORMULA 2 OCEAN NUTRITION\n👑 MÔ TẢ SẢN PHẨM:\n👉 Là loại thức ăn chuyên dành cho các loại cá nhiệt đới.\n👉 Dạng hạt rất mềm và ẩm.\n👉 Hàm lượng Protein cao\n👉 Được nghiên cứu và phát triển bỏi các nhà khoa học chuyên nuôi trồng thủy sản.\n👉 Không làm đục nước.\n👉 Được đóng gói trong túi chân không để đảm bảo độ tươi.\n👉 Các hạt thức ăn mềm và xốp thích hợp cho các loại cá ăn thịt và ăn tạp, giúp tăng sự ngon miệng và kích thích tiêu hóa.\n👉 Các kích thước hạt có sẵn: hạt nhỏ và hạt vừa.\n👉 Thức ăn cho cá dạng hạt F1 thích hợp với các loại như: Cá dòng Tang, Cá dòng Thiên Thần, Cá Hề, Cá Bống, Tôm, Cua…"},{"id":"sp-21795499146","shopeeId":"21795499146","sku":"thanvastocean","order":133,"name":"VASTOCEAN - Than hoạt tính - Than khử độc bể cá nước mặn","brand":"VASTOCEAN","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":77000,"maxPrice":258000,"stock":15,"variants":[{"id":"277785086734","name":"Chiết 100ml tặng túi","sku":"thanvastocean100","price":77000,"stock":9},{"id":"277785086735","name":"Chiết 200ml tặng túi","sku":"thanvastocean200","price":134000,"stock":6},{"id":"277785086733","name":"Hộp 500ml Seal","sku":"thanvastocean","price":258000,"stock":0}],"image":"assets/shopee/21795499146.webp","shopeeUrl":"https://shopee.vn/product/31849504/21795499146","specs":["3 phân loại","Kho: 15","SKU: thanvastocean"],"description":"👑 TÊN SẢN PHẨM: Than khử độc cho bể cá Vastocean\n👑 MÔ TẢ SẢN PHẨM:\n👉 Than hoạt tính Vastocean được sử dụng để làm vật liệu khử độc, khử màu cho bể cá nước mặn.\n👉 500ml sử dụng cho 500l nước bể.\n👉 Thay than sau 1 tháng sử dụng."},{"id":"sp-21686465186","shopeeId":"21686465186","sku":"AB","order":134,"name":"THỨC ĂN SAN HÔ REEF ENERGY AB+ REDSEA - THỨC ĂN TỔNG HỢP CHO SAN HÔ - THỨC ĂN SPS - THỨC ĂN LPS","brand":"RED SEA","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":156000,"maxPrice":617000,"stock":26,"variants":[{"id":"184766008000","name":"100ml","sku":"AB100ml","price":156000,"stock":14},{"id":"184766008001","name":"250ml","sku":"AB200ml","price":336000,"stock":8},{"id":"184766008002","name":"500ml","sku":"AB500ml","price":617000,"stock":4}],"image":"assets/shopee/21686465186.webp","shopeeUrl":"https://shopee.vn/product/31849504/21686465186","specs":["3 phân loại","Kho: 26","SKU: AB"],"description":"👑 TÊN SẢN PHẨM: THỨC ĂN SAN HÔ REEF ENERGY AB+ REDSEA\n👑 MÔ TẢ SẢN PHẨM:\n👉 Là thức ăn dành chung cho tất cả các loại san hô của Hãng Red Sea. Hàng chính hãng chiết.\n👉 Một loại siêu thực phẩm cho san hô, mang tới tốc độ phát triển tốt hơn, khả năng phục hồi tốt hơn và màu sắc tươi sáng hơn.\n👉 Mang tới sự phát triển tối đa cho san hô. Nhanh hơn 15% so với bộ sản phẩm 2 thành phần trước đây\n👉 Giảm thiểu tối đa khả năng trào skimmer\n👉 Từng thành phần của AB+ được tiêu thụ và sử dụng cho quá trình trao đổi chất của san hô, không để lại chất dư thừa cho bể cá.\n👑 LIỀU LƯỢNG SỬ DỤNG HÀNG NGÀY:\n👉 Hồ SPS 8ml / 100L nước\n👉 Hồ san hô hỗn hợp 4ml / 100L nước\n👉 Hồ dinh dưỡng thấp (ULNS) 12ml / 100L nước\n👑 LƯU Ý:\n👉 Trữ lạnh sau khi mở hộp.\n👉 Có thể sử dụng lên tới 1 năm sau khi mở nắp.\n👉 Để sử dụng với máy dosing tự động: rót lượng dung dịch vừa đủ dùng trong 1 tuần, trữ lạnh phần còn lại."},{"id":"sp-21596441725","shopeeId":"21596441725","sku":"","order":135,"name":"Test vastocean KH,No3,Po4,CA, MG,PH,No2, Nh3,bộ test chất lượng nước cho bể nước mặn","brand":"VASTOCEAN","category":"testing","categoryLabel":"Bộ Test & Đo chỉ số","price":201000,"maxPrice":324000,"stock":2,"variants":[{"id":"148629589286","name":"PH","sku":"vastoceanph","price":201000,"stock":0},{"id":"250597549754","name":"KH","sku":"vastoceankh","price":224000,"stock":0},{"id":"250597549752","name":"NO3","sku":"vastoceanno3","price":246000,"stock":0},{"id":"250597549753","name":"PO4","sku":"vastoceanpo4","price":246000,"stock":0},{"id":"250597549755","name":"CA","sku":"vastoceanca","price":258000,"stock":1},{"id":"250597549756","name":"MG","sku":"vastoceanmg","price":258000,"stock":1},{"id":"250597549751","name":"CU","sku":"vastoceancu","price":324000,"stock":0}],"image":"assets/shopee/21596441725.webp","shopeeUrl":"https://shopee.vn/product/31849504/21596441725","specs":["7 phân loại","Kho: 2"],"description":"👑 TÊN SẢN PHẨM: TEST VASTOCEAN BỂ NƯỚC MẶN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Dễ dàng sử dụng , độ chính xác cao\n👉 Bộ kiểm tra cung cấp phép đo các thông số 1 cách nhanh chóng và chính xác\n👉 Chi phí rẻ so với các bộ test khác trên thị trường.\n👉 Bảo quản dễ dàng trong nhiệt độ phòng."},{"id":"sp-21586540068","shopeeId":"21586540068","sku":"","order":136,"name":"SƯỞI CHO BỂ PERIHA THẾ HỆ MỚI H6-E 300W, 500W","brand":"PERIHA","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":381000,"maxPrice":448000,"stock":0,"variants":[{"id":"232313074663","name":"H6-E200(200W)","sku":"h6e200","price":381000,"stock":0},{"id":"232313074664","name":"H6-E500(500W)","sku":"h6e500","price":448000,"stock":0}],"image":"assets/shopee/21586540068.webp","shopeeUrl":"https://shopee.vn/product/31849504/21586540068","specs":["2 phân loại","300W","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: Sưởi cho bể Periha Thế hệ mới H6-E500 và H6-E200\n👑 MÔ TẢ SẢN PHẨM\n👉 Công Suất 200W và 500W\n👉 Có vỏ bọc nhựa, hạn chế sự va chạm với cá\n👉 Có hiện thị nhiệt độ trên màn hình Led.\n👉 Dễ sử dụng và lắp đặt\n👉 Tự ngắt chính xác, làm ấm nước nhanh và hiệu quả\n👉 Dành cho bể 300-500L"},{"id":"sp-21586465471","shopeeId":"21586465471","sku":"Reefroids","order":137,"name":"Thức ăn san hô Reef-Roids Polyp Lab - Thức ăn hàng đầu cho san hô - Thức ăn SPS, LPS","brand":"POLYP LAB","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":77000,"maxPrice":235000,"stock":0,"variants":[{"id":"214766060898","name":"5g","sku":"reefroid5g","price":77000,"stock":0},{"id":"214766060899","name":"10g","sku":"reefroid10g","price":134000,"stock":0},{"id":"206152277488","name":"20g","sku":"reefroid20g","price":235000,"stock":0}],"image":"assets/shopee/21586465471.webp","shopeeUrl":"https://shopee.vn/product/31849504/21586465471","specs":["3 phân loại","Hết tạm thời","SKU: Reefroids"],"description":"👑 TÊN SẢN PHẨM: Thức ăn san hô Roids Polyp Lab\n👑 MÔ TẢ SẢN PHẨM:\n👉 Thức ăn hàng đầu cho san hô trong bể cá biển\n👉 Thức ăn cho san hô Reef-Roids Polyp Lab 75 gam là một loại thức ăn cho san hô có thành phần là hỗn hợp các loại tảo tự nhiên, sinh vật phù du.\n👑 THÀNH PHẦN DINH DƯỠNG:\n👉 Protein : 60%\n👉 Chất béo: 20%\n👉 Khoáng chất: 6%\n👉 Chất xơ: 8%\n👉 Nước: 6%\n👑 CÁCH SỬ DỤNG:\n👉 Hòa tan 1 lượng Reef Roid phù hợp vào bể và khuấy đều cho đến khi tan hết.\n👉 Khi cho san hô ăn nên tắt máy bơm và sử dụng dụng cụ cho ăn để tránh lượng thức ăn dư thừa làm bẩn nước.\n👉 Bể 400 lít nên sử dụng khoảng 1 thìa café Reef Roid.\n👉 Mỗi hộp thức ăn 60 gam có thể sử dụng trong vòng 3 tháng với cường độ cho ăn 2 lần/tuần.\n👉 Sau khi sử dụng nên gói cẩn thận và để nơi khô ráo thoáng mát, tránh nắng trực tiếp. San hô sẽ phát triển khỏe mạnh và lên màu đẹp khi duy trì cho ăn bàng thức ăn Reef Roid."},{"id":"sp-21387333624","shopeeId":"21387333624","sku":"","order":138,"name":"Kẹp ống dosing Red Starfish","brand":"RED STARFISH","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":39000,"maxPrice":123000,"stock":40,"variants":[{"id":"222553404467","name":"Ống cam 2m","sku":"ongcam2m","price":39000,"stock":10},{"id":"222553404465","name":"Ống tím 2m","sku":"ongtim2m","price":39000,"stock":10},{"id":"222553404466","name":"Ống xanh lá cây 2m","sku":"ongxanh2m","price":39000,"stock":10},{"id":"222553404464","name":"Ống đỏ 2m","sku":"ongdo2m","price":39000,"stock":10},{"id":"250270615872","name":"Kẹp dosing 4 đầu","sku":"kepred4dau","price":123000,"stock":0}],"image":"assets/shopee/21387333624.webp","shopeeUrl":"https://shopee.vn/product/31849504/21387333624","specs":["5 phân loại","Kho: 40"],"description":"👑 TÊN SẢN PHẨM: KẸP ỐNG DOSING 4 ĐẦU RED STARFISH DD-04\n👑 MÔ TẢ SẢN PHẨM\n👉 Tối đa cho kính 25mm\n👉 Sử dụng chất liệu nhựa tổng hợp an toàn cho bể cá và người sử dụng"},{"id":"sp-20886541125","shopeeId":"20886541125","sku":"skimrsn100","order":139,"name":"RED STARFISH - Máy tách bọt protein bơm DC RS-N100 PLUS Skimmer Red Starfish RS-N100PLUS","brand":"RED STARFISH","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":2011000,"maxPrice":2011000,"stock":0,"variants":[{"id":"157123695654","name":"Mặc định","sku":"skimrsn100","price":2011000,"stock":0}],"image":"assets/shopee/20886541125.webp","shopeeUrl":"https://shopee.vn/product/31849504/20886541125","specs":["Hết tạm thời","SKU: skimrsn100"],"description":"👑 TÊN SẢN PHẨM: SKIMMER RED STARFISH DC RS-N100 PLUS\n👑 MÔ TẢ SẢN PHẨM:\n👉 Skimmer protein N100 sử dụng bơm DC có công suất hoạt động khá mạnh nhưng vẫn rất êm ái.\n👉 Thân skimmer được thiết kế rất đơn giản nhưng vẫn rất tối ưu về hiệu suất xử lý chất thải , nó có thể tích tụ bong bóng một n dư thừa trong bể . 👉 Red Starfish có những cách tiếp cận sáng tạo để thiết kế skimmer làm cho nó hiệu suất cao và ổn định. Thiết kế nhỏ gọn của buồng phản ứng có nghĩa là hiệu quả tốt hơn để loại bỏ protein hòa tan và chất thải hữu cơ. Nó linh hoạt và thuận tiện để điều chỉnh van đầu ra nước một cách nhanh chóng. Và dễ dàng để làm sạch với cơ thể tháo gỡ hoàn toàn .\n👑 TÍNH NĂNG SẢN PHẨM:\n👉 Thiết kế đặc biệt cho loại mini, thích hợp cho bể cá nhỏ.\n👉 Xoay thân skimmer kiểm soát mực nước.\n👉 Kích thước nhỏ gọn, hiệu suất tuyệt vời.\n👉 Thân máy tháo rời, dễ dàng vệ sinh.\n👑 Thông số kỹ thuật skimmer RS-N100PLUS:\nModel bơm : bơm DC HP-1000\nCông suất bơm : 7w\nKích thước : 110x140x450mm\nPhù hợp với bể : dưới 200L\nLưu lượng khí: 300L/h"},{"id":"sp-20386549194","shopeeId":"20386549194","sku":"Rowa","order":140,"name":"ROWAPHOS – VẬT LIỆU KHỬ PO4 VÀ SiO2 TRIỆT ĐỂ CHO BỂ CÁ BIỂN","brand":"ROWAPHOS","category":"water-care","categoryLabel":"Xử lý nước & Muối","price":246000,"maxPrice":482000,"stock":58,"variants":[{"id":"225838862339","name":"100g","sku":"Rowa100","price":246000,"stock":42},{"id":"225838862340","name":"200g","sku":"Rowa200","price":482000,"stock":16}],"image":"assets/shopee/20386549194.webp","shopeeUrl":"https://shopee.vn/product/31849504/20386549194","specs":["2 phân loại","Kho: 58","SKU: Rowa"],"description":"👑 TÊN SẢN PHẨM: VẬT LIỆU KHỬ PO4 ROWAPHOS\n👑 Là một giải pháp loại bỏ PO4 và SiO2 trong bể cá dùng được cho cả bể nước ngọt và nước mặn. Nồng độ PO4 cao có thể dẫn đến hệ lụy nguy hiểm như\n👉 Bùng nổ rêu, tảo có hại\n👉 Làm ảnh hưởng đến sự phát triển của các loại cây thủy sinh, cá cảnh…\n👉 Đối với bể san hô, PO4 làm giảm độ vôi hóa xương san hô lên đến 50%\n👉 Ức chế sự tich tụ của Stronti dẫn đến hiện tưỡng gãy cành, mất màu ở san hô cứng.\n👉 RowaPhos là vật liệu khử PO4 có cấu trúc dạng hạt mịn, nhỏ và ẩm. RowaPhos thường được sử dụng cùng với các loại lò khử giúp loại bỏ PO4 triệt để mà không thấm trở lại môi trường nước.\n👉 Trong một loạt thí nghiệm độc lập được tiến hành bởi Đại học kỹ thuật Berlin, nồng độ PO4 trong nước được khuyến nghị nên dưới 0.008mg/l. Đối với bể nước mặn, nồng độ PO4 nên được duy trì ở mức dưới 0.015mg/l. Với bể nước ngọt không nên để PO4 vượt quá 0.03mg/l. Để đạt hiệu quả tối đa nên sử dụng bộ khử PO4 ngay khi mới bắt đầu chạy bể mới.\n👑 Đặc điểm chính RowaPhos vật liệu khử PO4 cho bể cá biển\n👉 Là vật liệu lọc loại bỏ PO4 hiệu quả.\n👉 Các hạt vật liệu nhỏ và mịn.\n👉 Sử dụng dễ dàng.\n👉 Loại bỏ SiO2 và các kim loại nặng trong nước.\n👉 Không thẩm thấu trở lại môi trường nước.\n👑 Hướng dẫn sử dụng RowaPhos vật liệu khử PO4 cho bể cá biển\n👉 Sử dụng kết hợp với lò khử để đạt hiệu quả tốt nhất.\n👉 500 gam Rowaphos dùng cho 2000 lít nước mặn, và 4000 lít nước ngọt để đảm bảo loại bỏ 3mg/lít PO4.\n👑 Quy cách sản phẩm: được đóng gói vào hộp đựng 100 gam và 200 gam"},{"id":"sp-19686579545","shopeeId":"19686579545","sku":"phaobunuoc","order":141,"name":"Phao bù nước phao RO cao cấp có thể nâng hạ chiều cao phù hợp với hệ thống bể cá","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":224000,"maxPrice":224000,"stock":0,"variants":[{"id":"222313105602","name":"Mặc định","sku":"phaobunuoc","price":224000,"stock":0}],"image":"assets/shopee/19686579545.webp","shopeeUrl":"https://shopee.vn/product/31849504/19686579545","specs":["Hết tạm thời","SKU: phaobunuoc"],"description":"👑 TÊN SẢN PHẨM: Phao bù nước phao RO cao cấp có thể nâng hạ chiều cao phù hợp với hệ thống bể cá\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sản phẩm được thế kế chắc chắn. LẮP GHÉP ( HÌNH ẢNH CHỈ MINH HOẠ)\n👉 Thanh treo 1 bên\n👉 Có thanh điều chỉnh độ cao thấp tuỳ thích treo thành bể, tiện lợi, đẹp mắt.van phao bù nước bay hơi cho bể cá cảnh.\ncó thể căn chỉnh cao thấp được\n👉 Chất liệu mica dày dặn chắc chắn, vít bằng nhựa."},{"id":"sp-19594502288","shopeeId":"19594502288","sku":"FragT24","order":142,"name":"Đế frag dán san hô, frag gắn san hô, frag chữ T cho bể cá biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":67000,"maxPrice":324000,"stock":1142,"variants":[{"id":"167925966704","name":"Số lượng,10 cái","sku":"fragTsl10","price":67000,"stock":7},{"id":"69384736492","name":"Số lượng,20 Chân sứ cắm frag","sku":"chancamfragT","price":100000,"stock":1122},{"id":"167925966705","name":"Số lượng,20 cái","sku":"fragTsl20","price":129000,"stock":5},{"id":"167925966706","name":"Số lượng,50 cái","sku":"fragTsl50","price":324000,"stock":8}],"image":"assets/shopee/19594502288.webp","shopeeUrl":"https://shopee.vn/product/31849504/19594502288","specs":["4 phân loại","Kho: 1142","SKU: FragT24"],"description":"👑 TÊN SẢN PHẨM: Đế frag san hô chữ T\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu bằng sứ nung dễ thấm nước, không bị vỡ vụn.\n👉 Không gây hại cho bể và san hô.\n👉 Sử dụng được với tất cả san hô."},{"id":"sp-19386856165","shopeeId":"19386856165","sku":"","order":143,"name":"( SUPPER SALE) Combo 3 chai đa lượng giá ưu đãi - Đa lượng BOAquarium (bổ sung Ca,Mg,KH) cho bể cá biển","brand":"BO AQUARIUM","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":100000,"maxPrice":448000,"stock":39,"variants":[{"id":"176292628949","name":"CA,250ml","sku":"ca250","price":100000,"stock":9},{"id":"168020286913","name":"KH,250ml","sku":"kh250","price":100000,"stock":4},{"id":"168020286912","name":"MG,250ml","sku":"mg250","price":100000,"stock":4},{"id":"168020286915","name":"CA,500ml","sku":"ca500","price":167000,"stock":9},{"id":"168020286914","name":"KH,500ml","sku":"kh500","price":167000,"stock":3},{"id":"176292628950","name":"MG,500ml","sku":"mg500","price":167000,"stock":5},{"id":"176292628951","name":"Combo 3 chai,250ml","sku":"combo250","price":224000,"stock":1},{"id":"176292628948","name":"Combo 3 chai,500ml","sku":"combo500","price":448000,"stock":4}],"image":"assets/shopee/19386856165.webp","shopeeUrl":"https://shopee.vn/product/31849504/19386856165","specs":["8 phân loại","Kho: 39"],"description":"👑 TÊN SẢN PHẨM: BỔ SUNG ĐA LƯỢNG BO AQUARIUM\n👑 MÔ TẢ SẢN PHẨM:\n👑 BO Aquarium ra mắt bộ ba sản phẩm bổ sung Mg, Ca, KH\n👉 Mg, Ca, KH là những thông số đa lượng quan trọng trong hồ cá biển. Hàng ngày các sinh vật sẽ hấp thụ chúng để có thể hoạt động và phát triển. Vì vậy để giữ cho các thông số này ở mức ổn định, người chơi sẽ cần bổ sung thêm vào bể của mình hàng ngày. Bộ 3 sản phẩm của BOAquarium chính là chìa khóa giúp bạn giải quyết vấn đề này.\n👑 Liều lượng sử dụng:\n👉 KH: Châm 1ml KH cho 100 lit nước bể sẽ làm tăng 0,1dKH\n👉 CA: Châm 1ml CA cho 100 lit nước bể sẽ làm tăng 2ppm CA\n👉 MG: Châm 1ml MG cho 100 lit nước bể sẽ làm tăng 1ppm MG\n👑 Để đảm bảo thông số và tính chính xác khi châm các chất đa lượng, BO Aquarium khuyến cáo người chơi nên mua bộ test Salifer các chất KH, CA, MG để đo lường một cách hiệu quả nhất."},{"id":"sp-19295507489","shopeeId":"19295507489","sku":"","order":144,"name":"REDSTARFISH - Bình châm nước tự động, bù nước tự động cho bể cá 2L 4L","brand":"RED STARFISH","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":448000,"maxPrice":538000,"stock":7,"variants":[{"id":"204773916742","name":"2L","sku":"bunuoc2l","price":448000,"stock":3},{"id":"204773916743","name":"4L","sku":"bunuoc4l","price":538000,"stock":4}],"image":"assets/shopee/19295507489.webp","shopeeUrl":"https://shopee.vn/product/31849504/19295507489","specs":["2 phân loại","2L","Kho: 7"],"description":"👑 TÊN SẢN PHẨM: BÌNH BÙ NƯỚC TỰ ĐỘNG RED STARFISH\n👑 MÔ TẢ SẢN PHẨM:\nBình châm nước tự động hồ cá red starfish Tiện lợi cho việc đi công tác xa nước bay hơi. . .sợ bị bọt khí ngăn bơm thì đây là giải pháp phù hợp để bù lượng nước đã bị bốc hơi Bạn lo lắng cho hồ san hô của mình bị thiếu hụt nước thì bình châm nước tự động hồ cá red starfish có dung tích 2L, 4L\n👉 Mẫu: MT-02\nSức chứa: 2 Lít\nKích thước: 11,5 x 21,0 cm\nThích hợp cho độ dày kính 10mm\n👉 Mẫu: MT-04\nSức chứa: 4 Lít\nKích thước: 15,5 x 26,0 cm\nThích hợp cho độ dày kính 12mm\n👑 CÁCH LẮP ĐẶT SỬ DỤNG:\n👉 MỞ NẶP BÊN DƯỚI BÌNH, LẮP CÁC LINH KIỆN LẠI NHƯ ẢNH, ĐỔ ĐẦY NƯỚC VÀO BÌNH CHỨA, ĐẬY NẮP LẠI\n👉 CẮT ĐOẠN ỐNG SILICON ĐI KÈM THÀNH 2 ĐOẠN DÂY.\n👉 ĐOẠN NGẮN LÀ MỰC NƯỚC HỒ CỦA BẠN, CẮT CHÉO GÓC 45 ĐỘ ĐỂ HOẠT ĐỘNG HIỆU QUẢ\n👉 ĐOẠN DÀI LÀ VÒI CHÂM NƯỚC\n👉 KHI NƯỚC CẠN THẤY HƠN ĐOẠN NGẮN THÌ KHÔNG KHÍ SẼ THEO ĐOẠN NGẮN VÀO BÌNH ĐẨY NƯỚC XÃ RA THEO ĐOẠN DÀI, NƯỚC 👉 👉 DÂN LÊN TỚI ĐOẠN NGẮN SẼ BỊT LẠI VÀ NƯỚC SẼ DỪNG CHÂM THÊM VÀO HỒ"},{"id":"sp-19186472858","shopeeId":"19186472858","sku":"Camyee","order":145,"name":"SIÊU RẺ - Thức ăn cá biển Yee - Cám giàu tảo và vitamin cho cá biển hộp 50g - Cám cả biển","brand":"YEE","category":"nutrition","categoryLabel":"Dinh dưỡng & Thức ăn","price":72000,"maxPrice":179000,"stock":2,"variants":[{"id":"232660246971","name":"Cám Biozym 50g","sku":"biozymmarine50g","price":72000,"stock":0},{"id":"232660246970","name":"Cám yeye 50g","sku":"yeye50g","price":72000,"stock":2},{"id":"232660246972","name":"Cám Biozym 215g","sku":"biozymmarine215g","price":179000,"stock":0}],"image":"assets/shopee/19186472858.webp","shopeeUrl":"https://shopee.vn/product/31849504/19186472858","specs":["3 phân loại","50g","Kho: 2"],"description":"👑 TÊN SẢN PHẨM: CÁM SIÊU RẺ YEE CHO CÁ BIỂN\n👑 MÔ TẢ SẢN PHẨM:\n👉 Là loại cám chìm chậm khi thả vào nước cám sẽ tự chìm xuống.\n👉 Size hạt bé phù hợp với tất cả các loại cá từ nemo đến tang...\n👉 Không váng dầu cũng như không gợn bẩn.\n👉 Với hàm lượng dinh dưỡng cao, vì thế cho ăn ít, đỡ tốn cám nhưng cá vẫn lớn và phát triển khoẻ mạnh.\n👑 THÀNH PHẦN DINH DƯỠNG:\n👉 Crude Protein (min) 46.5.0%\n👉 Crude Fat (min) 3.0%\n👉 Crude Fiber (max) 1,8%\n👉 Crude Ash (max) 6%\n👉 Calcium (min) 17%\n👉 Bảo quản ở nơi khô ráo tránh ánh sáng trực tiếp."},{"id":"sp-18595481855","shopeeId":"18595481855","sku":"","order":146,"name":"Lens chụp san hô - Lens chụp bể cá biển - Lens khử màu xanh","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":370000,"maxPrice":437000,"stock":0,"variants":[{"id":"177962763166","name":"4in1","sku":"lens4in1","price":370000,"stock":0},{"id":"177962763165","name":"6in1","sku":"lens6in1","price":437000,"stock":0}],"image":"assets/shopee/18595481855.webp","shopeeUrl":"https://shopee.vn/product/31849504/18595481855","specs":["2 phân loại","Hết tạm thời"],"description":"👑 TÊN SẢN PHẨM: BỘ LENS CHỤP ẢNH SAN HÔ\n👑 MÔ TẢ SẢN PHẨM:\n👉 Bộ len bao gồm:\n- Kẹp len\n- len macro\n- len góc rộng\n- len màu vàng\n- len màu nâu\n- len màu cam (bản pro)\n👉 Chúng ta có thể chồng kết hợp 1-2-3 len lên cùng 1 lúc dễ ràng với ren xoáy.\n👉 Hai bộ lọc lũy tiến có thể được xoay và kết hợp với nhau để tạo thành các cường độ bộ lọc khác nhau.\nBạn muốn quan sát san hô phát triển tốt hơn không?\nBạn muốn chia sẻ san hô tuyệt đẹp xuất hiện trên nền tảng?\nNó có thể giúp bạn!!!\n👑 LƯU Ý: Không lắp ống kính macro trong khi chụp bình thường! Nên sử dụng ống kính macro trong phạm vi 5cm."},{"id":"sp-18494930684","shopeeId":"18494930684","sku":"Fragxop40","order":147,"name":"Đế frag dán san hô, frag gắn san hô, frag siêu xốp cho bể cá biển, bể nước mặn","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":100000,"maxPrice":179000,"stock":4,"variants":[{"id":"214719649117","name":"Frag siêu xốp 40x40,10 cái","sku":"fragsieuxop40sl10","price":100000,"stock":2},{"id":"184748529106","name":"Frag siêu xốp 40x40,20 cái","sku":"fragsieuxop40sl20","price":179000,"stock":2}],"image":"assets/shopee/18494930684.webp","shopeeUrl":"https://shopee.vn/product/31849504/18494930684","specs":["2 phân loại","Kho: 4","SKU: Fragxop40"],"description":"👑 TÊN SẢN PHẨM: FRAG SIÊU XỐP 40X40\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu bằng gốm siêu rỗng không xi măng, không thạch cao, cực kỳ an toàn với bể cá, đặc biệt là bể san hô. Lọc thấm nước và thoáng khí, có thể dùng làm đế frag san hô, nuôi san hô, làm vật liệu lọc bể cá.\n👉 Đế san hô dạng lưới, kích thước một tấm dài 40 mm, rộng 40 mm và dày 6 mm.\n👉 Không gây hại cho bể và san hô.\n👉 Sử dụng được với tất cả san hô."},{"id":"sp-18486006611","shopeeId":"18486006611","sku":"Fragtron40","order":148,"name":"Đế frag dán san hô, frag gắn san hô, frag tròn cho bể cá biển","brand":"BO AQUARIUM","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":77000,"maxPrice":167000,"stock":38,"variants":[{"id":"184721345826","name":"Frag tròn 40mm,10 cái","sku":"fragtron40sl10","price":77000,"stock":5},{"id":"166250269777","name":"Frag tròn 45mm,10 cái","sku":"fragtron45sl10","price":89000,"stock":16},{"id":"39722879154","name":"Frag tròn 40mm,20 cái","sku":"fragtron40sl20","price":145000,"stock":9},{"id":"166250269778","name":"Frag tròn 45mm,20 cái","sku":"fragtron45sl20","price":167000,"stock":8}],"image":"assets/shopee/18486006611.webp","shopeeUrl":"https://shopee.vn/product/31849504/18486006611","specs":["4 phân loại","Kho: 38","SKU: Fragtron40"],"description":"👑 TÊN SẢN PHẨM: Đế frag san hô tròn 40mm và 45mm.\n👑 MÔ TẢ SẢN PHẨM:\n👉 Chất liệu bằng sứ nung dễ thấm nước, không bị vỡ vụn.\n👉 Không gây hại cho bể và san hô.\n👉 Sử dụng được với tất cả san hô."},{"id":"sp-18395536057","shopeeId":"18395536057","sku":"maychoantudong","order":149,"name":"Máy cho ăn tự động các loại cám hạt nhỏ vỏ màu xanh hoặc vàng ngẫu nhiên - Máy cho cá biển ăn tự động","brand":"BO AQUARIUM","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":145000,"maxPrice":145000,"stock":0,"variants":[{"id":"235842920717","name":"Mặc định","sku":"maychoantudong","price":145000,"stock":0}],"image":"assets/shopee/18395536057.webp","shopeeUrl":"https://shopee.vn/product/31849504/18395536057","specs":["Hết tạm thời","SKU: maychoantudong"],"description":"👑 TÊN SẢN PHẨM: MÁY CHO CÁ ĂN TỰ ĐỘNG\n👑 MÔ TẢ SẢN PHẨM:\n👉 Sản phẩm chưa bao gồm vòng cho cá ăn ạ\n👉 Màu sắc: Màu xanh dương và màu vàng ( Ngẫu nhiên)\n👉 Chất liệu: Nhựa\n👉 Nguồn điện: 2 Pin AAA (không bao gồm theo máy)\n👉 Cho cá ăn mỗi 12h hoặc 24h hằng ngày\n👉 Dễ dàng làm sạch\n👉 Lập trình khối lượng thực phẩm và thời gian cho ăn\n👉 Thức ăn phù hợp với mảnh hoặc bột viên, đồ khô\n👉 Đường kính hộp thức ăn: đường kính 5 × dày 3 cm\n👑 HƯỚNG DẪN SỬ DỤNG:\n👉 Mở nắp đựng pin và cho 2 cục pin tiểu AA – 1.5V vào.\n👉 Lập chương trình cho cá ăn:\n👉 Đặt thời gian bằng cách lưa chọn nút 12h hoặc 24h. Nếu chọn 12h, tức là 1 ngày cứ sau 12h cá sẽ được cho ăn. Nếu chọn 24h, tức là trong vòng 1 ngày, cá được ăn 1 lần.\n👉 Thời gian sẽ được tính từ lúc chèn pin hoặc nhấn vào nút Sử dụng"},{"id":"sp-18395508638","shopeeId":"18395508638","sku":"kinhlup","order":150,"name":"MAXSPECT - Kính lúp cho bể san hô - Kính ngắm san hô","brand":"MAXSPECT","category":"frag-tools","categoryLabel":"Đế Frag & Dụng cụ","price":1123000,"maxPrice":2113000,"stock":5,"variants":[{"id":"69725908285","name":"Bé 94mm","sku":"kinhlupbe","price":1123000,"stock":2},{"id":"69725908284","name":"To 118mm","sku":"kinhlupto","price":1449000,"stock":1},{"id":"197902549117","name":"Bé 94mm + 2 lens","sku":"kinhlupbe","price":1742000,"stock":1},{"id":"197902549116","name":"To 118mm + 2 lens","sku":"kinhlupto","price":2113000,"stock":1}],"image":"assets/shopee/18395508638.webp","shopeeUrl":"https://shopee.vn/product/31849504/18395508638","specs":["4 phân loại","Kho: 5","SKU: kinhlup"],"description":"👑 TÊN SẢN PHẨM: KÍNH NGẮM SAN HÔ MAXSPECT\n👑 MÔ TẢ SẢN PHẨM:\n👉 Kính lúp cho bể san hô Maxspect dùng cho bể kính hoặc acrylic có độ dày lên đến 16mm với bản 94mm và 25mm với bản 118mm.\n👉 Kính lúp cho bể san hô Maxspect với ống kính phóng đại 3X quang học hoàn hảo để chụp ảnh hồ cá.\n👉 Phạm vi tiêu cực của thấu kính từ 3- 8inch (7,62cm- 20,32cm) với bản 94mm và 6-10inch (15-25cm) với bản 118mm.\n👉 Kết cấu gồm 2 phần: kính lúp và đế giữ. Đế giữ được làm từ nam châm hiếm có độ hít mạnh dễ dàng định vị ở bất cứ đâu trển bể san hô.\n👉 Kèm led trợ sáng blue bật tắt dễ dàng."},{"id":"sp-17096801349","shopeeId":"17096801349","sku":"","order":151,"name":"RED STARFISH - Máy tách bọt protein skimmer SQ50, SQ 70, SQ 90 Red Starfish SQ70 SQ90","brand":"RED STARFISH","category":"equipment","categoryLabel":"Lọc, Đèn & Thiết bị","price":989000,"maxPrice":1674000,"stock":6,"variants":[{"id":"118249091113","name":"SQ50","sku":"sq50","price":989000,"stock":0},{"id":"340193204922","name":"SQ50-Plus","sku":"sq50dc","price":1044000,"stock":2},{"id":"118249091109","name":"SQ70","sku":"sq70","price":1112000,"stock":0},{"id":"118249091110","name":"SQ90","sku":"sq90","price":1337000,"stock":1},{"id":"118249091111","name":"SQ70-Plus","sku":"sq70dc","price":1449000,"stock":2},{"id":"118249091112","name":"SQ90-Plus","sku":"sq90dc","price":1674000,"stock":1}],"image":"assets/shopee/17096801349.webp","shopeeUrl":"https://shopee.vn/product/31849504/17096801349","specs":["6 phân loại","Kho: 6"],"description":"👑 TÊN SẢN PHẨM: SKIMMER RED STARFISH CHO BỂ NƯỚC MẶN SQ50 SQ70 SQ70DC SQ90 SQ90DC\n👑 MÔ TẢ SẢN PHẨM:\n👉 Có 2 phiên bản sử dụng bơm AC và DC. Phiên bản bơm DC là phiên bản mới có trên 2 model SQ70 và SQ90\n👉 Thông số kỹ thuật skimmer SQ 90 :\nModel bơm : PH-1100\nCông suất bơm : 15w\nKích thước : 130 * 100 * 400mm\nĐường kính thân : 75mm\nPhù hợp với bể : 150L\nLuồng khí tối đa : 220L / H\n👉 Thông số kỹ thuật skimmer SQ 70 :\nModel bơm : PH-500s\nCông suất bơm : 8w\nKích thước : 110 * 80 * 360mm\nPhù hợp với bể : 70L-150L\nLuồng khí tối đa : 180L / H\n👉 Thông số kỹ thuật skimmer SQ 50 :\nModel bơm : PH-400\nCông suất bơm : 8w\nKích thước : 90 * 70 * 350mm\nĐường kính thân : 50mm\nPhù hợp với bể : 50L\nLuồng khí tối đa : 140L / H"}];

const PRODUCT_MAP = new Map();
const SHOPEE_ID_MAP = new Map();
PRODUCTS.forEach((p) => {
  PRODUCT_MAP.set(p.id, p);
  SHOPEE_ID_MAP.set(p.shopeeId, p);
  p._search = normalizeVi(
    [
      p.name,
      p.brand,
      p.categoryLabel,
      p.shopeeId,
      p.sku,
      p.variants.map((v) => v.name).join(' '),
      p.description
    ].join(' ')
  );
});

const PLANNER_BUNDLES = {
  color: {
    label: 'Bộ Dinh Dưỡng & Kích Màu San Hô',
    params: ['BO Amino Mix', 'Phytoplankton sống', 'Vi lượng Vastocean', 'Test Vastocean'],
    items: ['sp-43801251670', 'sp-22585615743', 'sp-25505623459', 'sp-21596441725']
  },
  algae: {
    label: 'Bộ Xử Lý Cyano, Hạ PO4 & Tăng pH',
    params: ['CHEMI CLEAN 2GR', 'Khử PO4 LaCl3', 'CO2 REMOVE 1000g', 'NPx Bio Pellet'],
    items: ['sp-28397072620', 'sp-24672899225', 'sp-29717182713', 'sp-22661636183']
  },
  nano: {
    label: 'Bộ Lọc Sump Êm & Ươm Frag Chuyên Dụng',
    params: ['Skimmer Boyu Nano', 'Tất lọc 3D + Giảm thanh', 'Đế Frag SPS + Nhíp 49cm'],
    items: ['sp-24922831882', 'sp-24314463053', 'sp-24114462422', 'sp-24570799058', 'sp-26735911066', 'sp-24185282756']
  }
};

const TANK_MULTIPLIERS = {
  'nano-60': { label: 'Bể Nano 40–90L', extraItems: ['sp-25679084812', 'sp-43051619242'] },
  'reef-200': { label: 'Bể Tiêu Chuẩn 120–250L', extraItems: ['sp-24229073976', 'sp-25679084812'] },
  'pro-400': { label: 'Bể Lớn > 300L', extraItems: ['sp-24229073976', 'sp-26735911066', 'sp-43051619242'] }
};

const PAGE_SIZE = 24;

function loadJsonStorage(key, fallback) {
  try {
    const raw = window.localStorage && window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return fallback;
}

function saveJsonStorage(key, val) {
  try {
    if (window.localStorage) window.localStorage.setItem(key, JSON.stringify(val));
  } catch (_) {}
}

function getMerchantConfig() {
  const def = window.BO_PAYMENT_DEFAULT || {
    bankBin: '970422',
    bankShortName: 'MBBank',
    accountNo: '',
    accountName: '',
    zaloPhone: '',
    shopeeStoreUrl: 'https://shopee.vn/quocbaohvtc',
    webhookApiUrl: '',
    webhookProvider: 'sepay'
  };
  const saved = loadJsonStorage(MERCHANT_CFG_STORAGE_KEY, null);
  return saved ? { ...def, ...saved } : { ...def };
}

const state = {
  spectrum: 'daylight',
  category: 'all',
  brand: 'all',
  filterMode: 'all',
  search: '',
  sort: 'featured',
  visibleCount: PAGE_SIZE,
  plannerTank: 'reef-200',
  plannerGoal: 'color',
  payMethod: 'vietqr',
  orderCode: 'BO' + String(Math.floor(100000 + Math.random() * 900000)),
  orderPaid: false,
  merchant: getMerchantConfig(),
  customer: loadJsonStorage(CUSTOMER_STORAGE_KEY, { name: '', phone: '', address: '', note: '' }),
  cart: loadJsonStorage(CART_STORAGE_KEY, [
    { productId: 'sp-43801251670', variantId: null, qty: 1 },
    { productId: 'sp-22585615743', variantId: null, qty: 1 }
  ])
};

let webhookPollTimer = null;

function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN').format(amount) + '₫';
}

function getProductById(id) {
  return PRODUCT_MAP.get(id);
}

function getDefaultVariant(product) {
  if (!product || !product.variants || product.variants.length === 0) return null;
  return product.variants.find((v) => v.stock > 0) || product.variants[0];
}

function getVariant(product, variantId) {
  if (!product || !product.variants || product.variants.length === 0) return null;
  if (variantId) {
    const found = product.variants.find((v) => v.id === variantId);
    if (found) return found;
  }
  return getDefaultVariant(product);
}

function getDetailedCart() {
  return state.cart
    .map((entry) => {
      const product = getProductById(entry.productId);
      if (!product) return null;
      const variant = getVariant(product, entry.variantId);
      return {
        ...entry,
        variantId: variant ? variant.id : '',
        variantName: variant && variant.name !== 'Mặc định' ? variant.name : '',
        unitPrice: variant ? variant.price : product.price || 0,
        product
      };
    })
    .filter(Boolean);
}

function copyText(text, msg = 'Đã sao chép vào bộ nhớ tạm!') {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
  showToast(msg);
}

// 1. Spectrum Switcher
function setSpectrum(mode) {
  state.spectrum = mode;
  document.body.setAttribute('data-spectrum', mode);
  document.querySelectorAll('.spectrum-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
    btn.setAttribute('aria-pressed', btn.dataset.mode === mode ? 'true' : 'false');
  });

  const captionSpec = document.getElementById('hero-spectrum-readout');
  if (captionSpec) {
    captionSpec.textContent =
      mode === 'actinic'
        ? 'Quang phổ: Royal Blue Actinic 20.000K · Ảnh nền minh họa (sẵn sàng thay bằng ảnh bể BO)'
        : 'Quang phổ: Daylight 14.000K · Ảnh nền minh họa (sẵn sàng thay bằng ảnh bể BO)';
  }
}

function initBrandSelect() {
  const sel = document.getElementById('catalog-brand');
  if (!sel) return;
  const counts = {};
  PRODUCTS.forEach((p) => {
    counts[p.brand] = (counts[p.brand] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  sel.innerHTML =
    `<option value="all">Tất cả hãng (${sorted.length})</option>` +
    sorted.map(([b, c]) => `<option value="${escapeHtml(b)}">${escapeHtml(b)} (${c})</option>`).join('');
}

// 2. Filter, Sort & Render 152-Product Catalog
function getFilteredProducts() {
  const q = normalizeVi(state.search.trim());
  const tokens = q ? q.split(/\s+/) : [];

  let list = PRODUCTS.filter((item) => {
    if (state.category !== 'all' && item.category !== state.category) return false;
    if (state.brand !== 'all' && item.brand !== state.brand) return false;
    if (state.filterMode === 'in-stock' && item.stock <= 0) return false;
    if (state.filterMode === 'multi-variant' && item.variants.length <= 1) return false;
    if (state.filterMode === 'under-100k' && (item.price === null || item.price >= 100000)) return false;

    if (tokens.length > 0 && !tokens.every((t) => item._search.includes(t))) return false;
    return true;
  });

  if (state.sort === 'featured') {
    list = [...list].sort((a, b) => {
      const aStock = a.stock > 0 ? 1 : 0;
      const bStock = b.stock > 0 ? 1 : 0;
      if (bStock !== aStock) return bStock - aStock;
      return a.order - b.order;
    });
  } else if (state.sort === 'price-asc') {
    list = [...list].sort((a, b) => (a.price || 0) - (b.price || 0));
  } else if (state.sort === 'price-desc') {
    list = [...list].sort((a, b) => (b.price || 0) - (a.price || 0));
  } else if (state.sort === 'name-asc') {
    list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  return list;
}

function resetAllFilters() {
  state.category = 'all';
  state.brand = 'all';
  state.filterMode = 'all';
  state.search = '';
  state.sort = 'featured';
  state.visibleCount = PAGE_SIZE;
  document.getElementById('catalog-search').value = '';
  document.getElementById('catalog-brand').value = 'all';
  document.getElementById('catalog-sort').value = 'featured';
  const clr = document.getElementById('btn-clear-search');
  if (clr) clr.classList.remove('visible');
  syncFilterButtons();
  renderCatalog();
}

function renderCatalog() {
  const grid = document.getElementById('product-grid');
  const countEl = document.getElementById('catalog-result-count');
  const pagEl = document.getElementById('catalog-pagination');
  if (!grid) return;

  const filtered = getFilteredProducts();
  const visible = filtered.slice(0, state.visibleCount);
  const inStockCount = filtered.filter((p) => p.stock > 0).length;

  if (countEl) {
    countEl.textContent = `Tìm thấy ${filtered.length} / ${PRODUCTS.length} sản phẩm (${inStockCount} mã còn hàng · đang hiển thị ${visible.length})`;
  }

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p style="font-weight: 600; margin-bottom: 0.4rem;">Không tìm thấy sản phẩm khớp từ khóa hoặc bộ lọc</p>
        <p style="font-size: 0.85rem; margin-bottom: 1rem;">Hãy thử đặt lại bộ lọc để xem toàn bộ ${PRODUCTS.length} sản phẩm BO Aquarium.</p>
        <button type="button" class="btn-secondary" id="btn-reset-filters">Xem tất cả ${PRODUCTS.length} sản phẩm</button>
      </div>
    `;
    if (pagEl) pagEl.innerHTML = '';
    document.getElementById('btn-reset-filters').addEventListener('click', resetAllFilters);
    return;
  }

  grid.innerHTML = visible
    .map((p) => {
      const isOos = p.stock <= 0;
      const leftBadge = !isOos
        ? `<span class="badge badge-stock">Còn hàng (${p.stock})</span>`
        : `<span class="badge badge-oos">Tạm hết hàng</span>`;

      const rightBadge = `<span class="badge badge-brand">${escapeHtml(p.brand)}</span>`;

      const priceDisplay =
        p.price !== null
          ? p.maxPrice && p.maxPrice > p.price
            ? `${formatVND(p.price)} – ${formatVND(p.maxPrice)}`
            : formatVND(p.price)
          : 'Xem Shopee';

      const subUnit =
        p.variants.length > 1
          ? `${p.variants.length} phân loại · Bấm chọn loại`
          : p.variants.length === 1 && p.variants[0].name !== 'Mặc định'
            ? p.variants[0].name
            : `Mã SP: #${p.shopeeId}`;

      const actionBtn = isOos
        ? `<a href="${p.shopeeUrl}" target="_blank" rel="noopener noreferrer" class="btn-add-cart" style="font-size: 0.76rem;">Xem Shopee ↗</a>`
        : `<button type="button" class="btn-add-cart" data-action="${p.variants.length > 1 ? 'quick-view' : 'add-cart'}" data-id="${p.id}">
             ${p.variants.length > 1 ? 'Chọn loại' : '+ Giỏ'}
           </button>`;

      return `
        <article class="product-card ${isOos ? 'product-card--oos' : ''}" data-product-id="${p.id}">
          <div class="card-media" data-action="quick-view" data-id="${p.id}">
            <img src="${resolveImg(p.image)}" alt="${escapeHtml(p.name)}" class="hardware-photo" loading="lazy" decoding="async" />
            <div class="card-badges">
              ${leftBadge}
              ${rightBadge}
            </div>
          </div>
          <div class="card-body">
            <span class="card-category">${escapeHtml(p.categoryLabel)}</span>
            <h3 class="card-title" data-action="quick-view" data-id="${p.id}" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</h3>
            <div class="spec-strip">
              ${p.specs.map((s) => `<span class="spec-pill">${escapeHtml(s)}</span>`).join('')}
            </div>
            <div class="card-footer">
              <div>
                <div class="price-row">
                  <span class="price-current" style="font-size: ${p.maxPrice && p.maxPrice > p.price ? '0.94rem' : '1.05rem'};">${priceDisplay}</span>
                </div>
                <span class="price-unit">${escapeHtml(subUnit)}</span>
              </div>
              <div class="card-actions">
                ${
                  !isOos
                    ? `<a
                        href="${p.shopeeUrl}"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="btn-icon-ghost"
                        title="Mở trang sản phẩm trên Shopee BO Aquarium"
                        aria-label="Mở trên Shopee"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                          <polyline points="15 3 21 3 21 9" />
                          <line x1="10" y1="14" x2="21" y2="3" />
                        </svg>
                      </a>`
                    : ''
                }
                ${actionBtn}
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  if (pagEl) {
    const remaining = filtered.length - visible.length;
    if (remaining > 0) {
      const nextStep = Math.min(PAGE_SIZE, remaining);
      pagEl.innerHTML = `
        <p class="pagination-status">Đang hiển thị ${visible.length} / ${filtered.length} sản phẩm</p>
        <button type="button" class="btn-primary" id="btn-load-more">Xem thêm ${nextStep} sản phẩm</button>
        <button type="button" class="btn-secondary" id="btn-load-all">Hiện tất cả (${filtered.length})</button>
      `;
      document.getElementById('btn-load-more').addEventListener('click', () => {
        state.visibleCount += PAGE_SIZE;
        renderCatalog();
      });
      document.getElementById('btn-load-all').addEventListener('click', () => {
        state.visibleCount = filtered.length;
        renderCatalog();
      });
    } else if (filtered.length > PAGE_SIZE) {
      pagEl.innerHTML = `<p class="pagination-status">Đã hiển thị đầy đủ ${filtered.length} / ${filtered.length} sản phẩm</p>`;
    } else {
      pagEl.innerHTML = '';
    }
  }
}

function syncFilterButtons() {
  document.querySelectorAll('.cat-tab').forEach((btn) =>
    btn.classList.toggle('active', btn.dataset.cat === state.category)
  );
  document.querySelectorAll('.care-chip').forEach((btn) =>
    btn.classList.toggle('active', btn.dataset.mode === state.filterMode)
  );
}

// 3. BO Aquarium Combo Planner
function renderPlanner() {
  const tankCfg = TANK_MULTIPLIERS[state.plannerTank];
  const goalCfg = PLANNER_BUNDLES[state.plannerGoal];
  if (!tankCfg || !goalCfg) return;

  const uniqueIds = Array.from(new Set([...goalCfg.items, ...tankCfg.extraItems]));
  const items = uniqueIds.map(getProductById).filter(Boolean);
  const total = items.reduce((sum, item) => sum + (item.price || 0), 0);

  document.getElementById('planner-config-title').textContent = `${goalCfg.label} · ${tankCfg.label}`;
  document.getElementById('planner-target-params').innerHTML = goalCfg.params
    .map((p) => `<span class="param-tag">${escapeHtml(p)}</span>`)
    .join('');

  document.getElementById('planner-bundle-list').innerHTML = items
    .map(
      (item) => `
      <li class="bundle-item">
        <div>
          <strong>${escapeHtml(item.name)}</strong>
          <span class="bundle-role">${escapeHtml(item.categoryLabel)} · ${item.variants.length > 1 ? `Giá từ thấp nhất (${item.variants.length} phân loại)` : `Kho: ${item.stock}`}</span>
        </div>
        <span class="bundle-price">${item.price !== null ? formatVND(item.price) : 'Xem Shopee'}</span>
      </li>
    `
    )
    .join('');

  document.getElementById('planner-combo-total').textContent = formatVND(total);
  document.getElementById('planner-combo-saving').textContent =
    'Tổng theo giá niêm yết Shopee (thanh toán nhanh qua VietQR 0% phí hoặc Shopee)';

  document.getElementById('btn-add-bundle').onclick = () => {
    items.forEach((item) => addToCart(item.id, null, false));
    renderCart();
    openCheckoutModal();
    showToast(`Đã thêm bộ ${items.length} sản phẩm & mở thanh toán`);
  };
}

// 4. Quick-View Modal with Deep-Link Sharing (?sp=<shopeeId>), "Mua ngay", and Related Items
function formatDescriptionHtml(rawDesc) {
  const lines = String(rawDesc || '').split('\n').filter((l) => l.trim());
  return lines
    .map((line) => {
      const trimmed = line.trim();
      const isHeading =
        trimmed.startsWith('👑') ||
        /^(TÊN SẢN PHẨM|MÔ TẢ SẢN PHẨM|HƯỚNG DẪN SỬ DỤNG|ĐẶC ĐIỂM|CÔNG DỤNG|LƯU Ý|THÔNG SỐ)/i.test(
          trimmed.replace(/^[^\p{L}\p{N}]+/u, '')
        );
      if (isHeading) {
        return `<p class="modal-desc-heading">${escapeHtml(trimmed)}</p>`;
      }
      return `<p>${escapeHtml(trimmed)}</p>`;
    })
    .join('');
}

function getRelatedProducts(product) {
  return PRODUCTS.filter((item) => item.id !== product.id && item.category === product.category && item.stock > 0).slice(0, 3);
}

function updateUrlProductParam(shopeeId) {
  try {
    if (!window.history || !window.history.replaceState || window.location.protocol === 'file:') return;
    const url = new URL(window.location.href);
    if (shopeeId) url.searchParams.set('sp', shopeeId);
    else url.searchParams.delete('sp');
    window.history.replaceState({}, '', url.toString());
  } catch (_) {}
}

function openProductModal(productId) {
  const p = getProductById(productId);
  if (!p) return;

  updateUrlProductParam(p.shopeeId);

  let selectedVariant = getDefaultVariant(p);
  const hasVariants = p.variants && p.variants.length > 1;
  const related = getRelatedProducts(p);

  const variantPickerHtml = hasVariants
    ? `
      <div class="variant-section">
        <span class="variant-label">Chọn phân loại (${p.variants.length})</span>
        <div class="variant-picker" id="modal-variant-picker">
          ${p.variants
            .map(
              (v) => `
            <button
              type="button"
              class="variant-chip ${selectedVariant && v.id === selectedVariant.id ? 'active' : ''} ${v.stock <= 0 ? 'oos' : ''}"
              data-variant-id="${v.id}"
            >
              ${escapeHtml(v.name)}
            </button>
          `
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  const relatedHtml = related.length
    ? `
      <div class="modal-related">
        <p class="modal-related-heading">Sản phẩm cùng nhóm đang còn hàng</p>
        <div class="modal-related-grid">
          ${related
            .map(
              (r) => `
            <button type="button" class="related-card" data-open-related="${r.id}">
              <img src="${resolveImg(r.image)}" alt="${escapeHtml(r.name)}" loading="lazy" />
              <div>
                <span class="related-card-title">${escapeHtml(r.name)}</span>
                <span class="related-card-price">${formatVND(r.price)}</span>
              </div>
            </button>
          `
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  document.getElementById('modal-body-container').innerHTML = `
    <div class="modal-grid">
      <div class="modal-media">
        <img src="${resolveImg(p.image)}" alt="${escapeHtml(p.name)}" />
      </div>
      <div class="modal-content">
        <div>
          <span class="eyebrow-label" style="margin-bottom: 0.3rem;">${escapeHtml(p.categoryLabel)} · ${escapeHtml(p.brand)}</span>
          <h3 style="font-size: 1.08rem; font-weight: 700; line-height: 1.35;">${escapeHtml(p.name)}</h3>
        </div>
        <div class="modal-meta-row" id="modal-meta-row"></div>
        ${variantPickerHtml}
        <div class="modal-desc-scroll">
          ${formatDescriptionHtml(p.description)}
        </div>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.7rem; margin-top: auto; padding-top: 0.7rem; border-top: 1px solid var(--border-subtle); flex-wrap: wrap;">
          <div id="modal-price-area"></div>
          <div style="display: flex; gap: 0.45rem; flex-wrap: wrap;">
            <a href="${p.shopeeUrl}" target="_blank" rel="noopener noreferrer" class="btn-shopee" style="padding: 0.62rem 0.88rem; font-size: 0.8rem;">
              Shopee ↗
            </a>
            <button type="button" class="btn-secondary" id="modal-add-btn" style="padding: 0.62rem 0.9rem; font-size: 0.8rem;">
              + Thêm giỏ
            </button>
            <button type="button" class="btn-primary" id="modal-buy-now-btn" style="padding: 0.62rem 0.95rem; font-size: 0.82rem;">
              Mua ngay (QR/COD)
            </button>
          </div>
        </div>
      </div>
    </div>
    ${relatedHtml}
  `;

  const addBtn = document.getElementById('modal-add-btn');
  const buyNowBtn = document.getElementById('modal-buy-now-btn');

  function updateModalVariantUI() {
    const v = selectedVariant;
    const price = v ? v.price : p.price;
    const stock = v ? v.stock : p.stock;
    const sku = (v && v.sku) || p.sku;

    document.getElementById('modal-meta-row').innerHTML = `
      <span class="modal-meta-pill">Mã SP: #${p.shopeeId}</span>
      ${sku ? `<span class="modal-meta-pill">SKU: ${escapeHtml(sku)}</span>` : ''}
      <span class="modal-meta-pill" style="color: ${stock > 0 ? 'var(--status-emerald)' : 'hsl(4,88%,74%)'};">
        ${stock > 0 ? `Còn ${stock} sản phẩm` : 'Tạm hết hàng'}
      </span>
      <button type="button" class="btn-copy-mini" id="modal-share-link-btn" title="Sao chép link trực tiếp tới sản phẩm này">Copy link SP</button>
    `;

    const shareBtn = document.getElementById('modal-share-link-btn');
    if (shareBtn) {
      shareBtn.onclick = () => {
        const base = window.location.protocol === 'file:' ? 'https://quocbaoaa-oss.github.io/bo-aquarium/' : window.location.origin + window.location.pathname;
        copyText(`${base}?sp=${p.shopeeId}`, 'Đã sao chép link sản phẩm để gửi Zalo/Facebook!');
      };
    }

    document.getElementById('modal-price-area').innerHTML = `
      <span class="price-current" style="font-size: 1.22rem;">${price !== null ? formatVND(price) : 'Xem Shopee'}</span>
      <span class="price-unit">${v && v.name !== 'Mặc định' ? `Phân loại: ${escapeHtml(v.name)}` : 'Giá niêm yết BO Aquarium'}</span>
    `;

    const disabled = stock <= 0;
    addBtn.disabled = disabled;
    buyNowBtn.disabled = disabled;
    addBtn.textContent = disabled ? 'Hết loại này' : '+ Thêm giỏ';

    document.querySelectorAll('#modal-variant-picker .variant-chip').forEach((btn) => {
      btn.classList.toggle('active', v && btn.dataset.variantId === v.id);
    });
  }

  updateModalVariantUI();

  const picker = document.getElementById('modal-variant-picker');
  if (picker) {
    picker.addEventListener('click', (e) => {
      const chip = e.target.closest('.variant-chip');
      if (!chip) return;
      const found = p.variants.find((v) => v.id === chip.dataset.variantId);
      if (found) {
        selectedVariant = found;
        updateModalVariantUI();
      }
    });
  }

  addBtn.addEventListener('click', () => {
    if (addBtn.disabled) return;
    addToCart(p.id, selectedVariant ? selectedVariant.id : null, true);
    closeOverlays();
  });

  buyNowBtn.addEventListener('click', () => {
    if (buyNowBtn.disabled) return;
    addToCart(p.id, selectedVariant ? selectedVariant.id : null, false);
    openCheckoutModal();
  });

  document.querySelectorAll('[data-open-related]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openProductModal(btn.dataset.openRelated);
      document.getElementById('product-modal').scrollTop = 0;
    });
  });

  const modalEl = document.getElementById('product-modal');
  modalEl.scrollTop = 0;
  modalEl.classList.add('open');
  document.getElementById('shared-backdrop').classList.add('open');
}

// 5. Cart Management
function addToCart(productId, variantId = null, notify = true) {
  const product = getProductById(productId);
  if (!product) return;
  const variant = getVariant(product, variantId);
  const resolvedVid = variant ? variant.id : null;

  const existing = state.cart.find((c) => c.productId === productId && c.variantId === resolvedVid);
  if (existing) {
    existing.qty += 1;
  } else {
    state.cart.push({ productId, variantId: resolvedVid, qty: 1 });
  }
  saveJsonStorage(CART_STORAGE_KEY, state.cart);
  renderCart();
  if (notify) {
    const label = variant && variant.name !== 'Mặc định' ? ` (${variant.name})` : '';
    showToast(`Đã thêm "${product.name.slice(0, 36)}..."${label} vào giỏ`);
  }
}

function updateCartQty(productId, variantId, delta) {
  const idx = state.cart.findIndex((c) => c.productId === productId && (c.variantId || '') === (variantId || ''));
  if (idx === -1) return;
  state.cart[idx].qty += delta;
  if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
  saveJsonStorage(CART_STORAGE_KEY, state.cart);
  renderCart();
}

function renderCart() {
  const detailed = getDetailedCart();
  document.getElementById('header-cart-count').textContent = state.cart.reduce((s, i) => s + i.qty, 0);

  const itemsContainer = document.getElementById('cart-items-list');
  if (detailed.length === 0) {
    itemsContainer.innerHTML = `
      <div style="text-align: center; padding: 2rem 1rem; color: var(--text-muted);">
        <p style="margin-bottom: 0.35rem; color: var(--text-secondary); font-weight: 600;">Giỏ hàng BO Aquarium đang trống</p>
        <p style="font-size: 0.8rem;">Chọn thêm sản phẩm trên kệ hoặc bấm mở thẳng từng link Shopee nhé.</p>
      </div>
    `;
    document.getElementById('cart-subtotal').textContent = '0₫';
    return;
  }

  itemsContainer.innerHTML = detailed
    .map(
      ({ product, variantId, variantName, unitPrice, qty }) => `
      <div class="cart-item">
        <img src="${resolveImg(product.image)}" alt="${escapeHtml(product.name)}" />
        <div>
          <p class="cart-item-title">${escapeHtml(product.name)}</p>
          ${variantName ? `<p class="cart-item-meta" style="color: var(--accent-cyan);">Loại: ${escapeHtml(variantName)}</p>` : ''}
          <p class="cart-item-meta">${formatVND(unitPrice)} × ${qty}</p>
          <a href="${product.shopeeUrl}" target="_blank" rel="noopener noreferrer" class="cart-item-link">Mở link Shopee ↗</a>
        </div>
        <div class="qty-controls">
          <button type="button" class="qty-btn" data-cart-delta="-1" data-id="${product.id}" data-vid="${variantId}">−</button>
          <span style="font-family: var(--font-mono); font-size: 0.8rem; min-width: 18px; text-align: center;">${qty}</span>
          <button type="button" class="qty-btn" data-cart-delta="1" data-id="${product.id}" data-vid="${variantId}">+</button>
        </div>
      </div>
    `
    )
    .join('');

  const subtotal = detailed.reduce((sum, e) => sum + e.unitPrice * e.qty, 0);
  document.getElementById('cart-subtotal').textContent = formatVND(subtotal);
}

// 6. MULTI-CHANNEL FREE PAYMENT HUB (VietQR Offline + COD + SePay/PayOS Webhook + Shopee)
function buildOrderReceiptText(paymentLabel) {
  const detailed = getDetailedCart();
  const total = detailed.reduce((s, e) => s + e.unitPrice * e.qty, 0);
  const c = state.customer;
  const lines = [
    `=== ĐƠN HÀNG BO AQUARIUM #${state.orderCode} ===`,
    `• Hình thức TT: ${paymentLabel}`,
    `• Khách hàng: ${c.name || '(Chưa nhập)'} — SĐT: ${c.phone || '(Chưa nhập)'}`,
    `• Địa chỉ nhận: ${c.address || '(Chưa nhập)'}`,
    c.note ? `• Ghi chú: ${c.note}` : '',
    `--- Sản phẩm (${detailed.reduce((s, e) => s + e.qty, 0)} món) ---`,
    ...detailed.map(
      (e, i) =>
        `${i + 1}. ${e.product.name}${e.variantName ? ` [${e.variantName}]` : ''} — ${formatVND(e.unitPrice)} × ${e.qty}`
    ),
    `---------------------------`,
    `TỔNG TẠM TÍNH: ${formatVND(total)} (chưa gồm ship thực tế)`
  ].filter(Boolean);
  return lines.join('\n');
}

function syncCustomerInputsFromState() {
  document.getElementById('cust-name').value = state.customer.name || '';
  document.getElementById('cust-phone').value = state.customer.phone || '';
  document.getElementById('cust-address').value = state.customer.address || '';
  document.getElementById('cust-note').value = state.customer.note || '';
}

function readCustomerInputsToState() {
  state.customer = {
    name: document.getElementById('cust-name').value.trim(),
    phone: document.getElementById('cust-phone').value.trim(),
    address: document.getElementById('cust-address').value.trim(),
    note: document.getElementById('cust-note').value.trim()
  };
  saveJsonStorage(CUSTOMER_STORAGE_KEY, state.customer);
}

function validateCustomerInfo() {
  readCustomerInputsToState();
  if (!state.customer.name || !state.customer.phone || !state.customer.address) {
    showToast('Vui lòng điền Họ tên, Số điện thoại và Địa chỉ nhận hàng!');
    if (!state.customer.name) document.getElementById('cust-name').focus();
    else if (!state.customer.phone) document.getElementById('cust-phone').focus();
    else document.getElementById('cust-address').focus();
    return false;
  }
  return true;
}

function stopWebhookPolling() {
  if (webhookPollTimer) {
    clearInterval(webhookPollTimer);
    webhookPollTimer = null;
  }
}

function startWebhookPolling() {
  stopWebhookPolling();
  const baseUrl = (state.merchant.webhookApiUrl || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return;

  webhookPollTimer = setInterval(async () => {
    try {
      const res = await fetch(`${baseUrl}/order-status?code=${encodeURIComponent(state.orderCode)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.paid) {
        state.orderPaid = true;
        stopWebhookPolling();
        renderCheckoutModalContent();
        showToast(`Đã xác nhận thanh toán tự động đơn #${state.orderCode}!`);
      }
    } catch (_) {}
  }, 4000);
}

function renderVietQrBox(total, isWebhookTab) {
  const m = state.merchant;
  const hasBank = Boolean(m.accountNo && m.bankBin);

  if (!hasBank) {
    return `
      <div class="setup-alert">
        <strong>Chưa gắn Số tài khoản nhận tiền của BO Aquarium:</strong><br />
        Khung tạo mã <strong>VietQR NAPAS 247 (offline 100%, 0% phí)</strong> đã sẵn sàng. Chủ shop bấm nút bên dưới để điền Ngân hàng &amp; Số tài khoản nhận tiền thật.
        <div style="margin-top: 0.65rem;">
          <button type="button" class="btn-primary" id="btn-inline-open-merchant" style="font-size: 0.78rem; padding: 0.5rem 0.9rem;">
            ⚙ Điền Số tài khoản nhận tiền ngay
          </button>
        </div>
      </div>
    `;
  }

  const bankObj = VIETQR_BANKS.find((b) => b.bin === m.bankBin) || { shortName: m.bankShortName || 'Bank', name: m.bankShortName || 'Ngân hàng' };
  const memo = `${state.orderCode} ${stripAsciiClean(state.customer.phone || 'BO').slice(-6)}`.trim().slice(0, 25);
  const payload = buildVietQrPayload({
    bankBin: m.bankBin,
    accountNo: m.accountNo,
    amount: total,
    addInfo: memo
  });
  const qrSvg = renderQrSvg(payload);

  const statusHtml = isWebhookTab
    ? m.webhookApiUrl
      ? state.orderPaid
        ? `<div class="webhook-status-pill paid"><span class="pulse-dot"></span> Đã nhận đủ ${formatVND(total)} qua Webhook!</div>`
        : `<div class="webhook-status-pill"><span class="pulse-dot"></span> Đang chờ ngân hàng báo tiền về tự động (${escapeHtml(m.webhookProvider.toUpperCase())})...</div>`
      : `<div class="setup-alert" style="margin-bottom: 0.35rem;">
           Chưa điền URL Cloudflare Worker (SePay / PayOS). Khách vẫn quét được mã VietQR bên dưới; để màn hình tự nhảy trạng thái <em>“Đã thanh toán”</em>, xem hướng dẫn trong thư mục <code>cloudflare-worker/README.md</code>.
         </div>`
    : `<span style="font-size: 0.76rem; color: var(--status-emerald); font-weight: 600;">✓ Chuẩn EMVCo NAPAS 247 · Mở App Ngân hàng / MoMo / ZaloPay bất kỳ để quét</span>`;

  return `
    <div class="vietqr-box">
      ${statusHtml}
      <div class="vietqr-frame">${qrSvg}</div>
      <div class="vietqr-details">
        <div class="vietqr-row">
          <span>Ngân hàng</span>
          <strong>${escapeHtml(bankObj.name)}</strong>
        </div>
        <div class="vietqr-row">
          <span>Số tài khoản</span>
          <div>
            <strong>${escapeHtml(m.accountNo)}</strong>
            <button type="button" class="btn-copy-mini" data-copy-val="${escapeHtml(m.accountNo)}">Copy</button>
          </div>
        </div>
        ${
          m.accountName
            ? `<div class="vietqr-row">
                <span>Chủ tài khoản</span>
                <strong>${escapeHtml(stripAsciiClean(m.accountName).toUpperCase())}</strong>
              </div>`
            : ''
        }
        <div class="vietqr-row">
          <span>Số tiền tự điền</span>
          <strong style="color: var(--accent-cyan);">${formatVND(total)}</strong>
        </div>
        <div class="vietqr-row">
          <span>Nội dung CK</span>
          <div>
            <strong>${escapeHtml(memo)}</strong>
            <button type="button" class="btn-copy-mini" data-copy-val="${escapeHtml(memo)}">Copy</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCheckoutModalContent() {
  const detailed = getDetailedCart();
  const total = detailed.reduce((s, e) => s + e.unitPrice * e.qty, 0);
  const count = detailed.reduce((s, e) => s + e.qty, 0);

  document.getElementById('checkout-order-code').textContent = `Mã đơn: #${state.orderCode}`;
  document.getElementById('checkout-item-count').textContent = `${count} sản phẩm`;
  document.getElementById('checkout-grand-total').textContent = formatVND(total);

  document.getElementById('checkout-summary-list').innerHTML = detailed
    .map(
      (e) => `
      <div class="checkout-summary-item">
        <span>${escapeHtml(e.product.name.slice(0, 44))}${e.variantName ? ` <em>(${escapeHtml(e.variantName)})</em>` : ''} × ${e.qty}</span>
        <strong style="font-family: var(--font-mono); color: var(--text-primary); white-space: nowrap;">${formatVND(e.unitPrice * e.qty)}</strong>
      </div>
    `
    )
    .join('');

  document.querySelectorAll('#pay-method-tabs .pay-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.payMethod === state.payMethod);
  });

  const custSection = document.getElementById('checkout-customer-section');
  custSection.style.display = state.payMethod === 'shopee' ? 'none' : 'block';

  const panel = document.getElementById('checkout-method-panel');
  const actions = document.getElementById('checkout-action-buttons');
  const zaloClean = String(state.merchant.zaloPhone || '').replace(/\D/g, '');
  const zaloHref = zaloClean ? `https://zalo.me/${zaloClean}` : state.merchant.shopeeStoreUrl || 'https://shopee.vn/quocbaohvtc';
  const contactLabel = zaloClean ? `Gửi đơn qua Zalo (${zaloClean}) ↗` : 'Gửi phiếu đơn qua Chat Shopee ↗';

  stopWebhookPolling();

  if (state.payMethod === 'vietqr') {
    panel.innerHTML = renderVietQrBox(total, false);
    actions.innerHTML = `
      <button type="button" class="btn-zalo" id="btn-submit-order-zalo">
        Tôi đã chuyển khoản · ${contactLabel}
      </button>
      <button type="button" class="btn-secondary" id="btn-copy-order-slip" style="width: 100%; font-size: 0.8rem;">
        Sao chép phiếu đơn hàng #${state.orderCode}
      </button>
    `;
  } else if (state.payMethod === 'cod') {
    panel.innerHTML = `
      <div class="vietqr-box" style="align-items: flex-start; text-align: left;">
        <strong style="color: var(--status-emerald); font-size: 0.86rem;">✓ Thanh toán tiền mặt khi nhận hàng (COD toàn quốc)</strong>
        <p style="font-size: 0.81rem; color: var(--text-secondary); line-height: 1.5;">
          Đơn gửi trực tiếp từ <strong>BO Aquarium (Anland Lakeview, Dương Nội, Hà Nội)</strong>. Bạn kiểm tra đúng sản phẩm, phân loại rồi mới thanh toán cho bưu tá.
        </p>
      </div>
    `;
    actions.innerHTML = `
      <button type="button" class="btn-primary" id="btn-submit-order-zalo" style="width: 100%;">
        Xác nhận đặt COD · ${contactLabel}
      </button>
      <button type="button" class="btn-secondary" id="btn-copy-order-slip" style="width: 100%; font-size: 0.8rem;">
        Sao chép phiếu đơn COD #${state.orderCode}
      </button>
    `;
  } else if (state.payMethod === 'webhook') {
    panel.innerHTML = renderVietQrBox(total, true);
    if (state.merchant.webhookApiUrl && !state.orderPaid) startWebhookPolling();
    const isPayos = state.merchant.webhookProvider === 'payos' && state.merchant.webhookApiUrl;
    actions.innerHTML = `
      ${
        isPayos
          ? `<button type="button" class="btn-primary" id="btn-open-payos-gateway" style="width: 100%;">
               Mở trang thanh toán PayOS tự động ↗
             </button>`
          : ''
      }
      <button type="button" class="btn-zalo" id="btn-submit-order-zalo">
        Hoàn tất &amp; ${contactLabel}
      </button>
    `;
  } else if (state.payMethod === 'shopee') {
    panel.innerHTML = `
      <div class="vietqr-box" style="align-items: flex-start; text-align: left;">
        <strong style="color: var(--accent-coral); font-size: 0.86rem;">Đặt qua gian hàng Shopee chính thức (Áp mã Freeship / Voucher)</strong>
        <p style="font-size: 0.81rem; color: var(--text-secondary); line-height: 1.5;">
          Bấm vào từng sản phẩm bên dưới để mở đúng link trên Shopee <strong>quocbaohvtc</strong> và thêm vào giỏ Shopee của bạn:
        </p>
        <div style="width: 100%; display: flex; flex-direction: column; gap: 0.4rem;">
          ${detailed
            .map(
              (e) => `
            <a href="${e.product.shopeeUrl}" target="_blank" rel="noopener noreferrer" class="vietqr-row" style="color: var(--accent-cyan);">
              <span style="color: var(--text-primary);">${escapeHtml(e.product.name.slice(0, 48))}</span>
              <strong>Mở Shopee ↗</strong>
            </a>
          `
            )
            .join('')}
        </div>
      </div>
    `;
    actions.innerHTML = `
      <a href="https://shopee.vn/quocbaohvtc" target="_blank" rel="noopener noreferrer" class="btn-shopee" style="width: 100%; text-align: center;">
        Mở gian hàng Shopee BO Aquarium ↗
      </a>
    `;
  }

  // Bind inline buttons inside checkout panel
  const inlineMerchantBtn = document.getElementById('btn-inline-open-merchant');
  if (inlineMerchantBtn) inlineMerchantBtn.onclick = openMerchantModal;

  panel.querySelectorAll('[data-copy-val]').forEach((btn) => {
    btn.onclick = () => copyText(btn.dataset.copyVal, `Đã sao chép: ${btn.dataset.copyVal}`);
  });

  const payLabels = {
    vietqr: 'Chuyển khoản VietQR 0% phí',
    cod: 'Thanh toán khi nhận hàng (COD)',
    webhook: `Chuyển khoản tự động (${state.merchant.webhookProvider.toUpperCase()})`,
    shopee: 'Đặt qua Shopee'
  };

  const copySlipBtn = document.getElementById('btn-copy-order-slip');
  if (copySlipBtn) {
    copySlipBtn.onclick = () => {
      readCustomerInputsToState();
      copyText(buildOrderReceiptText(payLabels[state.payMethod]), `Đã sao chép phiếu đơn #${state.orderCode}!`);
    };
  }

  const submitZaloBtn = document.getElementById('btn-submit-order-zalo');
  if (submitZaloBtn) {
    submitZaloBtn.onclick = () => {
      if (!validateCustomerInfo()) return;
      const slip = buildOrderReceiptText(payLabels[state.payMethod]);
      copyText(slip, `Đã chép phiếu đơn #${state.orderCode}! Hãy dán (Ctrl+V) vào khung chat vừa mở.`);
      window.open(zaloHref, '_blank', 'noopener,noreferrer');
    };
  }

  const payosBtn = document.getElementById('btn-open-payos-gateway');
  if (payosBtn) {
    payosBtn.onclick = async () => {
      if (!validateCustomerInfo()) return;
      payosBtn.disabled = true;
      payosBtn.textContent = 'Đang tạo link PayOS...';
      try {
        const baseUrl = state.merchant.webhookApiUrl.trim().replace(/\/+$/, '');
        const res = await fetch(`${baseUrl}/create-payos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderCode: state.orderCode,
            amount: total,
            returnUrl: window.location.href
          })
        });
        const data = await res.json();
        const checkoutUrl = data && data.data && data.data.checkoutUrl;
        if (checkoutUrl) {
          window.open(checkoutUrl, '_blank', 'noopener,noreferrer');
        } else {
          showToast('Không tạo được link PayOS — vui lòng kiểm tra khóa trên Cloudflare Worker');
        }
      } catch (_) {
        showToast('Không kết nối được Worker PayOS — khách vẫn có thể quét mã VietQR bên cạnh');
      } finally {
        payosBtn.disabled = false;
        payosBtn.textContent = 'Mở trang thanh toán PayOS tự động ↗';
      }
    };
  }
}

function openCheckoutModal() {
  if (state.cart.length === 0) return showToast('Giỏ hàng đang trống — hãy chọn ít nhất 1 sản phẩm!');
  document.getElementById('cart-drawer').classList.remove('open');
  document.getElementById('product-modal').classList.remove('open');
  updateUrlProductParam(null);
  syncCustomerInputsFromState();
  renderCheckoutModalContent();
  document.getElementById('checkout-modal').classList.add('open');
  document.getElementById('shared-backdrop').classList.add('open');
}

// 7. Merchant Payment Configuration Modal
function initMerchantBankSelect() {
  const sel = document.getElementById('cfg-bank');
  if (!sel) return;
  sel.innerHTML = VIETQR_BANKS.map(
    (b) => `<option value="${b.bin}" data-short="${escapeHtml(b.shortName)}">${escapeHtml(b.name)} (${b.bin})</option>`
  ).join('');
}

function openMerchantModal() {
  const m = state.merchant;
  document.getElementById('cfg-bank').value = m.bankBin || '970422';
  document.getElementById('cfg-account-no').value = m.accountNo || '';
  document.getElementById('cfg-account-name').value = m.accountName || '';
  document.getElementById('cfg-zalo').value = m.zaloPhone || '';
  document.getElementById('cfg-provider').value = m.webhookProvider || 'sepay';
  document.getElementById('cfg-webhook-url').value = m.webhookUrl || m.webhookApiUrl || '';

  document.getElementById('merchant-modal').classList.add('open');
  document.getElementById('shared-backdrop').classList.add('open');
}

function readMerchantModalForm() {
  const bankSel = document.getElementById('cfg-bank');
  const selectedOpt = bankSel.options[bankSel.selectedIndex];
  return {
    bankBin: bankSel.value,
    bankShortName: selectedOpt ? selectedOpt.dataset.short : 'MBBank',
    accountNo: document.getElementById('cfg-account-no').value.trim().replace(/\s+/g, ''),
    accountName: stripAsciiClean(document.getElementById('cfg-account-name').value).toUpperCase(),
    zaloPhone: document.getElementById('cfg-zalo').value.trim().replace(/\s+/g, ''),
    shopeeStoreUrl: 'https://shopee.vn/quocbaohvtc',
    webhookProvider: document.getElementById('cfg-provider').value,
    webhookApiUrl: document.getElementById('cfg-webhook-url').value.trim()
  };
}

function exportPaymentConfigFile(cfg) {
  const content = `/* Cấu hình thanh toán chính thức BO Aquarium */
window.BO_PAYMENT_DEFAULT = ${JSON.stringify(cfg, null, 2)};
`;
  const blob = new Blob([content], { type: 'application/javascript;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'payment-config.js';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function openCart() {
  document.getElementById('cart-drawer').classList.add('open');
  document.getElementById('shared-backdrop').classList.add('open');
}

function closeOverlays() {
  stopWebhookPolling();
  document.getElementById('cart-drawer').classList.remove('open');
  document.getElementById('product-modal').classList.remove('open');
  document.getElementById('checkout-modal').classList.remove('open');
  document.getElementById('merchant-modal').classList.remove('open');
  document.getElementById('shared-backdrop').classList.remove('open');
  updateUrlProductParam(null);
}

let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById('site-toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function jumpToCategory(cat) {
  state.category = cat;
  state.visibleCount = PAGE_SIZE;
  syncFilterButtons();
  renderCatalog();
  document.getElementById('catalog').scrollIntoView({ behavior: 'smooth' });
}

document.addEventListener('DOMContentLoaded', () => {
  const heroImg = document.getElementById('hero-main-img');
  if (heroImg && !heroImg.getAttribute('src')) heroImg.src = resolveImg('assets/hero-reef.webp');
  const brandImg = document.getElementById('brand-whale-logo');
  if (brandImg && !brandImg.getAttribute('src')) brandImg.src = resolveImg('assets/bo-logo-whale.webp');

  state.cart.forEach((entry) => {
    const p = getProductById(entry.productId);
    const v = getDefaultVariant(p);
    if (v && !entry.variantId) entry.variantId = v.id;
  });

  initBrandSelect();
  initMerchantBankSelect();
  renderCatalog();
  renderPlanner();
  renderCart();

  // Auto-open product if shared via deep link ?sp=<shopeeId>
  try {
    const spParam = new URLSearchParams(window.location.search).get('sp');
    if (spParam && SHOPEE_ID_MAP.has(spParam)) {
      openProductModal(SHOPEE_ID_MAP.get(spParam).id);
    }
  } catch (_) {}

  document.querySelectorAll('.spectrum-btn').forEach((btn) =>
    btn.addEventListener('click', () => setSpectrum(btn.dataset.mode))
  );

  document.querySelectorAll('.pillar-card').forEach((card) =>
    card.addEventListener('click', () => jumpToCategory(card.dataset.targetCat))
  );

  document.querySelectorAll('[data-footer-cat]').forEach((link) =>
    link.addEventListener('click', (e) => {
      e.preventDefault();
      jumpToCategory(link.dataset.footerCat);
    })
  );

  document.querySelectorAll('.cat-tab').forEach((tab) =>
    tab.addEventListener('click', () => {
      state.category = tab.dataset.cat;
      state.visibleCount = PAGE_SIZE;
      syncFilterButtons();
      renderCatalog();
    })
  );

  document.querySelectorAll('.care-chip').forEach((chip) =>
    chip.addEventListener('click', () => {
      state.filterMode = chip.dataset.mode;
      state.visibleCount = PAGE_SIZE;
      syncFilterButtons();
      renderCatalog();
    })
  );

  const searchInput = document.getElementById('catalog-search');
  const clearSearchBtn = document.getElementById('btn-clear-search');
  let searchTimer = null;

  searchInput.addEventListener('input', (e) => {
    const val = e.target.value;
    if (clearSearchBtn) clearSearchBtn.classList.toggle('visible', Boolean(val));
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = val;
      state.visibleCount = PAGE_SIZE;
      renderCatalog();
    }, 110);
  });

  if (clearSearchBtn) {
    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearSearchBtn.classList.remove('visible');
      state.search = '';
      state.visibleCount = PAGE_SIZE;
      renderCatalog();
      searchInput.focus();
    });
  }

  document.getElementById('catalog-brand').addEventListener('change', (e) => {
    state.brand = e.target.value;
    state.visibleCount = PAGE_SIZE;
    renderCatalog();
  });

  document.getElementById('catalog-sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderCatalog();
  });

  document.getElementById('product-grid').addEventListener('click', (e) => {
    const qv = e.target.closest('[data-action="quick-view"]');
    if (qv) return openProductModal(qv.dataset.id);
    const add = e.target.closest('[data-action="add-cart"]');
    if (add) addToCart(add.dataset.id, null, true);
  });

  document.querySelectorAll('[data-planner-tank]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.plannerTank = btn.dataset.plannerTank;
      document.querySelectorAll('[data-planner-tank]').forEach((b) => b.classList.toggle('active', b === btn));
      renderPlanner();
    })
  );

  document.querySelectorAll('[data-planner-goal]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.plannerGoal = btn.dataset.plannerGoal;
      document.querySelectorAll('[data-planner-goal]').forEach((b) => b.classList.toggle('active', b === btn));
      renderPlanner();
    })
  );

  document.getElementById('btn-open-cart').addEventListener('click', openCart);
  document.getElementById('btn-close-cart').addEventListener('click', closeOverlays);
  document.getElementById('btn-close-modal').addEventListener('click', closeOverlays);
  document.getElementById('btn-close-checkout').addEventListener('click', closeOverlays);
  document.getElementById('btn-close-merchant').addEventListener('click', () => {
    document.getElementById('merchant-modal').classList.remove('open');
    if (!document.getElementById('checkout-modal').classList.contains('open')) {
      document.getElementById('shared-backdrop').classList.remove('open');
    }
  });
  document.getElementById('shared-backdrop').addEventListener('click', closeOverlays);

  document.getElementById('cart-items-list').addEventListener('click', (e) => {
    const qtyBtn = e.target.closest('[data-cart-delta]');
    if (qtyBtn) updateCartQty(qtyBtn.dataset.id, qtyBtn.dataset.vid || '', Number(qtyBtn.dataset.cartDelta));
  });

  // Checkout Modal Triggers & Payment Method Switcher
  document.getElementById('btn-checkout').addEventListener('click', openCheckoutModal);

  document.getElementById('pay-method-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-pay-method]');
    if (!tab) return;
    readCustomerInputsToState();
    state.payMethod = tab.dataset.payMethod;
    renderCheckoutModalContent();
  });

  // Re-generate VietQR memo dynamically when customer edits phone
  document.getElementById('cust-phone').addEventListener('input', () => {
    readCustomerInputsToState();
    if (state.payMethod === 'vietqr' || state.payMethod === 'webhook') {
      renderCheckoutModalContent();
    }
  });

  // Merchant Payment Settings Triggers
  document.getElementById('btn-open-merchant-settings').addEventListener('click', openMerchantModal);

  document.getElementById('btn-save-merchant-cfg').addEventListener('click', () => {
    state.merchant = readMerchantModalForm();
    saveJsonStorage(MERCHANT_CFG_STORAGE_KEY, state.merchant);
    document.getElementById('merchant-modal').classList.remove('open');
    if (document.getElementById('checkout-modal').classList.contains('open')) {
      renderCheckoutModalContent();
    } else {
      document.getElementById('shared-backdrop').classList.remove('open');
    }
    showToast('Đã lưu cấu hình nhận tiền VietQR & Zalo! Mở giỏ hàng để xem mã QR.');
  });

  document.getElementById('btn-export-payment-cfg').addEventListener('click', () => {
    const cfg = readMerchantModalForm();
    state.merchant = cfg;
    saveJsonStorage(MERCHANT_CFG_STORAGE_KEY, cfg);
    exportPaymentConfigFile(cfg);
    showToast('Đã tải file payment-config.js!');
  });

  const backBtn = document.getElementById('btn-back-to-top');
  if (backBtn) {
    window.addEventListener(
      'scroll',
      () => backBtn.classList.toggle('visible', window.scrollY > 520),
      { passive: true }
    );
    backBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  // Global keyboard shortcuts: Escape closes modals, "/" focuses search
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return closeOverlays();
    if (
      e.key === '/' &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement && document.activeElement.tagName) || '')
    ) {
      e.preventDefault();
      searchInput.focus();
      searchInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
});
