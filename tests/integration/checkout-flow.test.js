/**
 * Integration Test — 完整結帳流程
 *
 * 使用獨立測試資料庫（tests/integration/setup.js），不修改專案 database.sqlite。
 * 流程：註冊會員 → 取得商品 → 加入購物車 → 建立訂單（含配送）→ 驗證結果
 */
const {
  app,
  request,
  db,
  registerUser,
  getAdminToken,
} = require('./setup');

const RECIPIENT = {
  recipientName: '整合測試收件人',
  recipientEmail: 'recipient@example.com',
  recipientAddress: '台北市測試路 123 號',
};

describe('結帳整合流程（獨立測試資料庫）', () => {
  let userToken;
  let cheapProduct; // 低價商品
  let expensiveProduct; // 高價商品（≥ 1,500）
  let cheapStockBefore;
  let expensiveStockBefore;

  beforeAll(async () => {
    // 1. 建立測試會員
    const { token } = await registerUser();
    userToken = token;

    // 2. 取得商品資料
    const prodRes = await request(app).get('/api/products?limit=100');
    expect(prodRes.status).toBe(200);
    const products = prodRes.body.data.products;
    const sorted = [...products].sort((a, b) => a.price - b.price);
    cheapProduct = sorted[0];
    expensiveProduct = sorted[sorted.length - 1];
    cheapStockBefore = cheapProduct.stock;
    expensiveStockBefore = expensiveProduct.stock;
  });

  describe('步驟 1-3：會員、商品、購物車', () => {
    it('註冊會員成功並回傳 JWT', async () => {
      const { token, user } = await registerUser();
      expect(token).toBeTruthy();
      expect(user).toHaveProperty('email');
      expect(user).toHaveProperty('role', 'user');
    });

    it('取得商品列表成功', async () => {
      const res = await request(app).get('/api/products');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('data');
      expect(res.body).toHaveProperty('error', null);
      expect(Array.isArray(res.body.data.products)).toBe(true);
      expect(res.body.data.products.length).toBeGreaterThan(0);
    });

    it('商品加入購物車成功', async () => {
      const res = await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ productId: cheapProduct.id, quantity: 1 });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('error', null);

      const cartRes = await request(app)
        .get('/api/cart')
        .set('Authorization', `Bearer ${userToken}`);
      expect(cartRes.status).toBe(200);
      expect(cartRes.body.data.items.length).toBe(1);
      expect(cartRes.body.data.items[0].product_id).toBe(cheapProduct.id);
    });
  });

  describe('步驟 4-5：建立訂單（宅配 + 偏遠 + 急件）並驗證', () => {
    let order;

    it('建立訂單成功：HTTP 201 與回應格式正確', async () => {
      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          ...RECIPIENT,
          shippingMethod: 'home',
          isRemoteArea: true,
          isExpress: true,
        });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('data');
      expect(res.body).toHaveProperty('error', null);
      expect(res.body).toHaveProperty('message');
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data).toHaveProperty('order_no');
      expect(res.body.data).toHaveProperty('status', 'pending');

      order = res.body.data;
    });

    it('配送費用正確：宅配 120 + 偏遠 200 + 急件 250 = 570', () => {
      expect(order.shipping_method).toBe('home');
      expect(order.shipping_fee).toBe(570);
    });

    it('訂單總額正確：商品小計 + 運費', () => {
      const subtotal = cheapProduct.price * 1;
      expect(order.total_amount).toBe(subtotal + 570);
    });

    it('訂單正確寫入資料庫', () => {
      const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
      expect(row).toBeTruthy();
      expect(row.order_no).toBe(order.order_no);
      expect(row.recipient_name).toBe(RECIPIENT.recipientName);
      expect(row.recipient_email).toBe(RECIPIENT.recipientEmail);
      expect(row.recipient_address).toBe(RECIPIENT.recipientAddress);
      expect(row.total_amount).toBe(order.total_amount);
      expect(row.shipping_fee).toBe(570);
      expect(row.shipping_method).toBe('home');
      expect(row.status).toBe('pending');
    });

    it('訂單品項正確寫入資料庫', () => {
      const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
      expect(items.length).toBe(1);
      expect(items[0].product_id).toBe(cheapProduct.id);
      expect(items[0].product_name).toBe(cheapProduct.name);
      expect(items[0].product_price).toBe(cheapProduct.price);
      expect(items[0].quantity).toBe(1);
    });

    it('商品庫存正確扣除', async () => {
      const prodRes = await request(app).get(`/api/products/${cheapProduct.id}`);
      expect(prodRes.status).toBe(200);
      expect(prodRes.body.data.stock).toBe(cheapStockBefore - 1);

      const row = db.prepare('SELECT stock FROM products WHERE id = ?').get(cheapProduct.id);
      expect(row.stock).toBe(cheapStockBefore - 1);
    });

    it('建立訂單後購物車已清空', async () => {
      const cartRes = await request(app)
        .get('/api/cart')
        .set('Authorization', `Bearer ${userToken}`);
      expect(cartRes.status).toBe(200);
      expect(cartRes.body.data.items.length).toBe(0);
    });
  });

  describe('滿額免運情境', () => {
    it('小計 ≥ 1,500 元：宅配免基本運費，總額 = 小計', async () => {
      const { token } = await registerUser();
      await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${token}`)
        .send({ productId: expensiveProduct.id, quantity: 1 });

      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...RECIPIENT, shippingMethod: 'home' });

      expect(res.status).toBe(201);
      expect(res.body.data.shipping_fee).toBe(0);
      expect(res.body.data.total_amount).toBe(expensiveProduct.price);
    });
  });

  describe('超商取貨情境', () => {
    it('超商取貨運費 60 元，總額 = 小計 + 60', async () => {
      const { token } = await registerUser();
      await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${token}`)
        .send({ productId: cheapProduct.id, quantity: 1 });

      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...RECIPIENT, shippingMethod: 'cvs' });

      expect(res.status).toBe(201);
      expect(res.body.data.shipping_method).toBe('cvs');
      expect(res.body.data.shipping_fee).toBe(60);
      expect(res.body.data.total_amount).toBe(cheapProduct.price + 60);
    });
  });

  describe('建立訂單失敗：不留下不完整訂單、不錯誤扣除庫存', () => {
    let adminToken;
    let failUserToken;
    let orderCountBefore;
    let itemCountBefore;
    let stockBefore;

    beforeAll(async () => {
      adminToken = await getAdminToken();
      const { token } = await registerUser();
      failUserToken = token;

      // 購物車加入 1 件商品
      await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${failUserToken}`)
        .send({ productId: cheapProduct.id, quantity: 1 });

      // 用管理員把庫存降為 0，使下單時觸發 STOCK_INSUFFICIENT
      const updRes = await request(app)
        .put(`/api/admin/products/${cheapProduct.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stock: 0 });
      expect(updRes.status).toBe(200);

      // 在失敗嘗試前記錄基準值
      orderCountBefore = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
      itemCountBefore = db.prepare('SELECT COUNT(*) AS c FROM order_items').get().c;
      stockBefore = db.prepare('SELECT stock FROM products WHERE id = ?').get(cheapProduct.id).stock;
    });

    it('庫存不足時建立訂單回 400 STOCK_INSUFFICIENT', async () => {
      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${failUserToken}`)
        .send({ ...RECIPIENT, shippingMethod: 'home' });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('data', null);
      expect(res.body).toHaveProperty('error', 'STOCK_INSUFFICIENT');
    });

    it('失敗後不留下任何新訂單', () => {
      const orderCountAfter = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
      expect(orderCountAfter).toBe(orderCountBefore);
      const itemCountAfter = db.prepare('SELECT COUNT(*) AS c FROM order_items').get().c;
      expect(itemCountAfter).toBe(itemCountBefore);
    });

    it('失敗後庫存未被扣除', () => {
      const row = db.prepare('SELECT stock FROM products WHERE id = ?').get(cheapProduct.id);
      expect(row.stock).toBe(stockBefore);
    });

    it('失敗後購物車品項保留（未被清空）', async () => {
      const cartRes = await request(app)
        .get('/api/cart')
        .set('Authorization', `Bearer ${failUserToken}`);
      expect(cartRes.status).toBe(200);
      expect(cartRes.body.data.items.length).toBe(1);
    });

    it('不合法配送方式回 400，且不產生訂單、不扣庫存', async () => {
      const orderCountBefore2 = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
      const stockBefore2 = db.prepare('SELECT stock FROM products WHERE id = ?').get(cheapProduct.id).stock;

      // 恢復庫存使流程能走到配送驗證（此處驗證 400 發生在寫入前）
      await request(app)
        .put(`/api/admin/products/${cheapProduct.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stock: stockBefore2 + 10 });

      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${failUserToken}`)
        .send({ ...RECIPIENT, shippingMethod: 'drone' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('VALIDATION_ERROR');

      const orderCountAfter2 = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
      expect(orderCountAfter2).toBe(orderCountBefore2);
      const stockAfter2 = db.prepare('SELECT stock FROM products WHERE id = ?').get(cheapProduct.id).stock;
      expect(stockAfter2).toBe(stockBefore2 + 10);
    });
  });
});