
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

    it('未指定配送方式時，預設使用宅配', () => {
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

    it('超商取貨費用不屬於基本運費，不適用滿額免運', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.CVS,
        subtotal: 1500,
      });
      expect(result.baseFeeWaived).toBe(false);
      expect(result.shippingFee).toBe(60);
    });
  });

  describe('滿額免基本運費（門檻 1,500 元）', () => {
    it('商品小計 1,499 元：未達免運門檻，宅配仍收取 120 元運費', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 1499,
      });
      expect(result.baseFeeWaived).toBe(false);
      expect(result.shippingFee).toBe(120);
    });

    it('商品小計 1,500 元：達到免運門檻，宅配免收基本運費', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.HOME,
        subtotal: 1500,
      });
      expect(result.baseFee).toBe(0);
      expect(result.baseFeeWaived).toBe(true);
      expect(result.shippingFee).toBe(0);
    });
  });

  describe('配送附加費', () => {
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

    it('同時符合多項附加費條件：偏遠地區 + 當日急件，共加收 450 元', () => {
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

    it('滿額免運與附加費同時成立：商品小計 1,500 元，偏遠地區 + 當日急件，僅收取 450 元附加費', () => {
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

    it('附加費不受滿額免運影響：超商取貨 + 偏遠地區 + 當日急件', () => {
      const result = calculateShipping({
        method: SHIPPING_METHODS.CVS,
        subtotal: 2000,
        isRemote: true,
        isExpress: true,
      });
      expect(result.shippingFee).toBe(60 + 200 + 250);
    });
  });

  describe('輸入資料驗證', () => {
    it('使用不合法的配送方式時，應拋出錯誤', () => {
      expect(() => calculateShipping({
        method: 'drone',
        subtotal: 100,
      })).toThrow();
    });

    it('商品小計不是非負整數時，應拋出錯誤', () => {
      expect(() => calculateShipping({
        method: 'home',
        subtotal: -1,
      })).toThrow();

      expect(() => calculateShipping({
        method: 'home',
        subtotal: 'abc',
      })).toThrow();
    });
  });

  describe('sumCartSubtotal（購物車商品小計計算）', () => {
    it('正確計算商品小計：Σ（商品單價 × 購買數量）', () => {
      const items = [
        { product_price: 980, quantity: 1 },
        { product_price: 580, quantity: 2 },
      ];
      expect(sumCartSubtotal(items)).toBe(980 + 580 * 2);
    });

    it('購物車為空陣列時，商品小計應為 0', () => {
      expect(sumCartSubtotal([])).toBe(0);
    });
  });
});

// ---------------------------------------------------------------------------
// API 整合測試：驗證建立訂單時回傳的運費及訂單總額是否正確
// ---------------------------------------------------------------------------
const { app, request, registerUser } = require('./setup');

describe('Orders API — 配送費用整合測試', () => {
  let productIdA;
  let productIdB;

  beforeAll(async () => {
    const prodRes = await request(app).get('/api/products?limit=100');
    const products = prodRes.body.data.products;

    // 取得價格最低的兩項商品
    // 種子資料：580 + 750 = 1,330，未達 1,500 元免運門檻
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

  it('預設使用宅配：商品小計未達免運門檻，總額 = 商品小計 + 120 元運費', async () => {
    const res = await createOrderWithCart({});

    expect(res.status).toBe(201);
    expect(res.body.data).toHaveProperty('shipping_fee', 120);
    expect(res.body.data).toHaveProperty('shipping_method', 'home');
  });

  it('選擇超商取貨：運費為 60 元', async () => {
    const res = await createOrderWithCart({
      shippingMethod: 'cvs',
    });

    expect(res.status).toBe(201);
    expect(res.body.data.shipping_fee).toBe(60);
    expect(res.body.data.shipping_method).toBe('cvs');
  });

  it('使用不合法的配送方式時，應回傳 HTTP 400', async () => {
    const res = await createOrderWithCart({
      shippingMethod: 'drone',
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('VALIDATION_ERROR');
  });

  it('偏遠地區 + 當日急件：宅配運費 = 120 + 200 + 250 = 570 元', async () => {
    const res = await createOrderWithCart({
      isRemoteArea: true,
      isExpress: true,
    });

    expect(res.status).toBe(201);
    expect(res.body.data.shipping_fee).toBe(570);
  });

  it('訂單總額應等於商品小計 + 配送費用', async () => {
    const res = await createOrderWithCart({
      shippingMethod: 'cvs',
      isRemoteArea: true,
    });

    expect(res.status).toBe(201);

    const { total_amount, shipping_fee, items } = res.body.data;

    const subtotal = items.reduce(
      (sum, i) => sum + i.product_price * i.quantity,
      0
    );

    expect(shipping_fee).toBe(60 + 200);
    expect(total_amount).toBe(subtotal + shipping_fee);
  });
});
