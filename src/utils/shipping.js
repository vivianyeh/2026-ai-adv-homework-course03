/**
 * Shipping 模組 — 配送費用計算
 *
 * 将配送方式、偏远地区与当日急件等条件集中于此模块处理，
 * 不依赖 Express / 数据库，可独立进行单元测试。
 *
 * 配送条件及费用：
 * - 宅配基本运费：120 元（method = 'home'）
 * - 超商取货：60 元（method = 'cvs'；此为独立费用，非「基本运费」，
 *   因此不适用满额免基本运费规则）
 * - 商品小计满 1,500 元：免宅配基本运费
 * - 偏远地区：加收 200 元（附加费，任何配送方式皆适用）
 * - 当日急件：加收 250 元（附加费，任何配送方式皆适用）
 */

/** 配送方式 */
const SHIPPING_METHODS = {
  HOME: 'home', // 宅配
  CVS: 'cvs',   // 超商取貨
};

/** 費用規則（集中管理，其他模組請引用此處而非硬編碼） */
const FEES = {
  HOME_BASE_FEE: 120,           // 宅配基本運費
  CVS_FEE: 60,                 // 超商取貨費用（非基本運費）
  FREE_SHIPPING_THRESHOLD: 1500, // 滿額免基本運費門檻（商品小計 >= 此值）
  REMOTE_SURCHARGE: 200,       // 偏遠地區附加費
  EXPRESS_SURCHARGE: 250,       // 當日急件附加費
};

class ShippingError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ShippingError';
    this.code = 'INVALID_SHIPPING_OPTIONS';
  }
}

function isValidMethod(method) {
  return method === SHIPPING_METHODS.HOME || method === SHIPPING_METHODS.CVS;
}

/**
 * 計算商品小計：Σ(單價 × 數量)
 * @param {Array<{product_price: number, quantity: number}>} items
 * @returns {number}
 */
function sumCartSubtotal(items) {
  if (!Array.isArray(items)) {
    throw new ShippingError('items 必須為陣列');
  }
  return items.reduce((sum, item) => sum + item.product_price * item.quantity, 0);
}

/**
 * 計算運費。
 *
 * @param {Object} options
 * @param {'home'|'cvs'} [options.method='home'] 配送方式
 * @param {number} options.subtotal 商品小計（元）
 * @param {boolean} [options.isRemote=false] 偏遠地區（加收 200）
 * @param {boolean} [options.isExpress=false] 當日急件（加收 250）
 * @returns {{
 *   method: string,
 *   subtotal: number,
 *   baseFee: number,        // 配送方式本身的費用（免運後為 0）
 *   baseFeeWaived: boolean, // 是否適用滿額免基本運費
 *   remoteSurcharge: number,
 *   expressSurcharge: number,
 *   shippingFee: number      // 總運費 = baseFee + remoteSurcharge + expressSurcharge
 * }}
 */
function calculateShipping(options = {}) {
  const method = options.method === undefined ? SHIPPING_METHODS.HOME : options.method;
  const { subtotal } = options;
  const isRemote = Boolean(options.isRemote);
  const isExpress = Boolean(options.isExpress);

  if (!isValidMethod(method)) {
    throw new ShippingError(`不合法的配送方式：${method}（僅支援 home / cvs）`);
  }
  if (typeof subtotal !== 'number' || !Number.isInteger(subtotal) || subtotal < 0) {
    throw new ShippingError('商品小計必須為非負整數');
  }

  let baseFee;
  let baseFeeWaived = false;

  if (method === SHIPPING_METHODS.HOME) {
    baseFee = FEES.HOME_BASE_FEE;
    // 滿額免「基本運費」僅適用於宅配基本運費（超商取貨的 60 元非基本運費）
    if (subtotal >= FEES.FREE_SHIPPING_THRESHOLD) {
      baseFee = 0;
      baseFeeWaived = true;
    }
  } else {
    // 超商取貨：固定 60 元，不適用滿額免基本運費
    baseFee = FEES.CVS_FEE;
  }

  const remoteSurcharge = isRemote ? FEES.REMOTE_SURCHARGE : 0;
  const expressSurcharge = isExpress ? FEES.EXPRESS_SURCHARGE : 0;
  const shippingFee = baseFee + remoteSurcharge + expressSurcharge;

  return {
    method,
    subtotal,
    baseFee,
    baseFeeWaived,
    remoteSurcharge,
    expressSurcharge,
    shippingFee,
  };
}

module.exports = {
  SHIPPING_METHODS,
  FEES,
  ShippingError,
  calculateShipping,
  sumCartSubtotal,
};