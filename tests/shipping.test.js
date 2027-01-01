const {
  calculateShipping,
  sumCartSubtotal,
  SHIPPING_METHODS,
  FEES,
} = require('../src/utils/shipping');

describe('Shipping 模組（單元測試）', () => {
  describe('宅配基本運費', () => {
    it('宅配基本運費為 120 元', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 500,
      });
      expect(result.baseFee).toBe(120);
      expect(result.baseFeeWaived).toBe(false);
      expect(result.shippingFee).toBe(FEES.HOME_BASE_FEE);
    });

    it('未指定 method 時預設為宅配', () => {
      const result = calculateShipping({ subtotal: 500 });
      expect(result.method).toBe('home');
      expect(result.shippingFee).toBe(120);
    });
  });

  describe('超商取貨費用', () => {
    it('超商取貨費用為 60 元', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.CVS,
        subtotal: 500,
      });
      expect(result.shippingFee).toBe(FEES.CVS_FEE);
    });

    it('超商取貨的 60 元非基本運費，不適用滿額免運', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.CVS,
        subtotal: 1500,
      });
      expect(result.baseFeeWaived).toBe(false);
      expect(result.shippingFee).toBe(60);
    });
  });

  describe('滿額免基本運費（門檻 1,500 元）', () => {
    it('商品小計 1,499 元：未達門檻，宅配仍需 120 元運費', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 1499,
      });
      expect(result.baseFeeWaived).toBe(false);
      expect(result.shippingFee).toBe(120);
    });

    it('商品小計 1,500 元：達門檻，宅配免基本運費', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 1500,
      });
      expect(result.baseFee).toBe(0);
      expect(result.baseFeeWaived).toBe(true);
      expect(result.shippingFee).toBe(0);
    });
  });

  describe('附加費', () => {
    it('偏遠地區加收 200 元', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 500,
        isRemote: true,
      });
      expect(result.remoteSurcharge).toBe(FEES.REMOTE_SURCHARGE);
      expect(result.shippingFee).toBe(120 + 200);
    });

    it('當日急件加收 250 元', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 500,
        isExpress: true,
      });
      expect(result.expressSurcharge).toBe(FEES.EXPRESS_SURCHARGE);
      expect(result.shippingFee).toBe(120 + 250);
    });

    it('多項附加費同時成立：偏遠 + 急件加收 450 元', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 500,
        isRemote: true,
        isExpress: true,
      });
      expect(result.remoteSurcharge).toBe(200);
      expect(result.expressSurcharge).toBe(250);
      expect(result.shippingFee).toBe(120 + 200 + 250);
    });

    it('滿額免運與附加費同時成立：小計 1,500 元 + 偏遠 + 急件，僅收附加費 450 元', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 1500,
        isRemote: true,
        isExpress: true,
      });
      expect(result.baseFee).toBe(0);
      expect(result.baseFeeWaived).toBe(true);
      expect(result.shippingFee).toBe(200 + 250);
    });

    it('附加費不受滿額免運影響（超商取貨 + 偏遠 + 急件）', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.CVS,
        subtotal: 2000,
        isRemote: true,
        isExpress: true,
      });
      expect(result.shippingFee).toBe(60 + 200 + 250);
    });
  });

  describe('輸入驗證', () => {
    it('不合法的配送方式應拋錯', () => {
      expect(() => calculateShipping({ method: 'drone', subtotal: 100 })).toThrow();
    });

    it('小計非非負整數應拋錯', () => {
      expect(() => calculateShipping({ method: 'home', subtotal: -1 })).toThrow();
      expect(() => calculateShipping({ method: 'home', subtotal: 'abc' })).toThrow();
    });
  });

  describe('sumCartSubtotal', () => {
    it('計算商品小計 Σ(單價 × 數量)', () => {
      const items = [
        { product_price: 980, quantity: 1 },
        { product_price: 580, quantity: 2 },
      ];
      expect(sumCartSubtotal(items)).toBe(980 + 580 * 2);
    });

    it('空陣列小計為 0', () => {
      expect(sumCartSubtotal([])).toBe(0);
    });
  });
});

// ---------------------------------------------------------------------------
// API 整合測試：驗證建立訂單時回传的運費與訂單總額正確
// ---------------------------------------------------------------------------
const { app, request, registerUser } = require('./setup');

describe('Orders API — 運費整合', () => {
  let productIdA;
  let productIdB;

  beforeAll(async () => {
    const prodRes = await request(app).get('/api/products?limit=100');
    const products = prodRes.body.data.products;
    // 取兩個最低價商品（種子資料：580 + 750 = 1,330，未達 1,500 免運門檻）
    const sorted = [...products].sort((a, b) => a.price - b.price);
    productIdA = sorted[0].id;
    productIdB = sorted[1].id;
  });

  async function createOrderWithCart(body) {
    const { token } = await registerUser();
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: productIdA, quantity: 1 });
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: productIdB, quantity: 1 });
    return request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
        ...body,
      });
  }

  it('預設宅配：總額 = 小計 + 120，未滿額時收基本運費', async () => {
    const res = await createOrderWithCart({});
    expect(res.status).toBe(201);
    expect(res.body.data).toHaveProperty('shipping_fee', 120);
    expect(res.body.data).toHaveProperty('shipping_method', 'home');
  });

  it('超商取貨：運費為 60 元', async () => {
    const res = await createOrderWithCart({ shippingMethod: 'cvs' });
    expect(res.status).toBe(201);
    expect(res.body.data.shipping_fee).toBe(60);
    expect(res.body.data.shipping_method).toBe('cvs');
  });

  it('不合法的配送方式回 400', async () => {
    const res = await createOrderWithCart({ shippingMethod: 'drone' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('VALIDATION_ERROR');
  });

  it('偏遠地區 + 當日急件：宅配運費 = 120 + 200 + 250 = 570', async () => {
    const res = await createOrderWithCart({ isRemoteArea: true, isExpress: true });
    expect(res.status).toBe(201);
    expect(res.body.data.shipping_fee).toBe(570);
  });

  it('總額恆等於商品小計 + 運費', async () => {
    const res = await createOrderWithCart({ shippingMethod: 'cvs', isRemoteArea: true });
    expect(res.status).toBe(201);
    const { total_amount, shipping_fee, items } = res.body.data;
    const subtotal = items.reduce((sum, i) => sum + i.product_price * i.quantity, 0);
    expect(shipping_fee).toBe(60 + 200);
    expect(total_amount).toBe(subtotal + shipping_fee);
  });
});