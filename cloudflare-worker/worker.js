/**
 * BO AQUARIUM — Free Cloudflare Worker for SePay & PayOS Auto-Confirmation
 * Miễn phí 100.000 request/ngày trên Cloudflare Workers + KV Storage.
 *
 * Chức năng:
 * 1. POST /webhook/sepay  — Nhận biến động số dư realtime từ SePay (https://my.sepay.vn)
 * 2. POST /create-payos   — Tạo link thanh toán PayOS chính hãng (https://my.payos.vn)
 * 3. POST /webhook/payos  — Nhận thông báo thanh toán thành công từ PayOS
 * 4. GET  /order-status?code=BOxxxxxx — Website tự động kiểm tra đơn đã thanh toán chưa (mỗi 4 giây)
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS }
  });
}

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // 1. Frontend kiểm tra trạng thái đơn hàng tự động
    if (request.method === 'GET' && url.pathname === '/order-status') {
      const code = (url.searchParams.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!code) return jsonResponse({ paid: false, error: 'Missing order code' }, 400);

      const record = env.ORDERS_KV ? await env.ORDERS_KV.get(`ORDER_${code}`, 'json') : null;
      return jsonResponse({
        code,
        paid: Boolean(record && record.paid),
        amount: record ? record.amount : 0,
        paidAt: record ? record.paidAt : null,
        provider: record ? record.provider : null
      });
    }

    // 2. Webhook từ SePay (https://sepay.vn — bắn ngay khi khách quét mã VietQR thành công)
    if (request.method === 'POST' && url.pathname === '/webhook/sepay') {
      if (env.SEPAY_API_KEY) {
        const auth = request.headers.get('Authorization') || '';
        if (auth !== `Apikey ${env.SEPAY_API_KEY}`) {
          return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
        }
      }

      const body = await request.json();
      const content = String(body.content || body.description || '').toUpperCase();
      const transferAmount = Number(body.transferAmount || 0);

      // Tìm mã đơn dạng BO + 6 ký tự (VD: BO839201) trong nội dung chuyển khoản
      const match = content.match(/\b(BO[A-Z0-9]{4,10})\b/);
      if (match && transferAmount > 0 && env.ORDERS_KV) {
        const orderCode = match[1];
        await env.ORDERS_KV.put(
          `ORDER_${orderCode}`,
          JSON.stringify({
            paid: true,
            amount: transferAmount,
            paidAt: new Date().toISOString(),
            provider: 'sepay',
            referenceCode: body.referenceCode || ''
          }),
          { expirationTtl: 60 * 60 * 24 * 7 } // Lưu 7 ngày
        );
      }

      return jsonResponse({ success: true });
    }

    // 3. Tạo Link thanh toán PayOS (nếu dùng PayOS thay vì VietQR trực tiếp)
    if (request.method === 'POST' && url.pathname === '/create-payos') {
      if (!env.PAYOS_CLIENT_ID || !env.PAYOS_API_KEY || !env.PAYOS_CHECKSUM_KEY) {
        return jsonResponse({ error: 'Chưa cấu hình khóa PayOS trên Worker' }, 500);
      }

      const reqData = await request.json();
      const orderCodeNum = Number(String(Date.now()).slice(-9));
      const amount = Math.round(Number(reqData.amount || 0));
      const description = String(reqData.orderCode || `BO${orderCodeNum}`).slice(0, 25);
      const returnUrl = String(reqData.returnUrl || 'https://quocbaoaa-oss.github.io/bo-aquarium/');
      const cancelUrl = returnUrl;

      const signRaw = `amount=${amount}&cancelUrl=${cancelUrl}&description=${description}&orderCode=${orderCodeNum}&returnUrl=${returnUrl}`;
      const signature = await hmacSha256Hex(env.PAYOS_CHECKSUM_KEY, signRaw);

      const res = await fetch('https://api-merchant.payos.vn/v2/payment-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-id': env.PAYOS_CLIENT_ID,
          'x-api-key': env.PAYOS_API_KEY
        },
        body: JSON.stringify({
          orderCode: orderCodeNum,
          amount,
          description,
          cancelUrl,
          returnUrl,
          signature
        })
      });

      const payosJson = await res.json();
      return jsonResponse(payosJson);
    }

    // 4. Webhook từ PayOS
    if (request.method === 'POST' && url.pathname === '/webhook/payos') {
      const body = await request.json();
      if (body && body.code === '00' && body.data && env.ORDERS_KV) {
        const desc = String(body.data.description || '').toUpperCase();
        const match = desc.match(/\b(BO[A-Z0-9]{4,10})\b/);
        const key = match ? match[1] : String(body.data.orderCode);
        await env.ORDERS_KV.put(
          `ORDER_${key}`,
          JSON.stringify({
            paid: true,
            amount: Number(body.data.amount || 0),
            paidAt: new Date().toISOString(),
            provider: 'payos'
          }),
          { expirationTtl: 60 * 60 * 24 * 7 }
        );
      }
      return jsonResponse({ success: true });
    }

    return jsonResponse({ service: 'BO Aquarium Payment Worker', status: 'ok' });
  }
};
