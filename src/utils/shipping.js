
/**
 * Shipping 模組 — 配送費用計算
 *
 * 將配送方式、偏遠地區及當日急件等條件集中於此模組處理，
 * 不依賴 Express 或資料庫，可獨立進行單元測試。
 *
 * 配送條件及費用：
 * - 宅配基本運費：120 元（method = 'home'）
 * - 超商取貨：60 元（method = 'cvs'；此為獨立費用，非「基本運費」，
 *   因此不適用滿額免基本運費規則）
 * - 商品小計滿 1,500 元：免收宅配基本運費
 * - 偏遠地區：加收 200 元（附加費，適用所有配送方式）
 * - 當日急件：加收 250 元（附加費，適用所有配送方式）
 */

/** 配送方式 */
const SHIPPING_METHODS = {
  HOME: 'home', // 宅配
  CVS: 'cvs',   // 超商取貨
};

/** 費用規則（集中管理，其他模組請引用此處，避免重複設定） */
const FEES = {
  HOME_BASE_FEE: 120,             // 宅配基本運費
  CVS_FEE: 60,                    // 超商取貨費用（非基本運費）
  FREE_SHIPPING_THRESHOLD: 1500,  // 滿額免基本運費門檻（商品小計 >= 此值）
  REMOTE_SURCHARGE: 200,          // 偏遠地區附加費
  EXPRESS_SURCHARGE: 250,         // 當日急件附加費
};

/** 配送錯誤類別 */
class ShippingError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ShippingError';
    this.code = 'INVALID_SHIPPING_OPTIONS';
  }
}

/**
 * 檢查配送方式是否有效。
 *
 * @param {string} method 配送方式
 * @returns {boolean} 是否為有效的配送方式
 */
function isValidMethod(method) {
  return method === SHIPPING_METHODS.HOME ||
         method === SHIPPING_METHODS.CVS;
}

/**
 * 計算購物車商品小計：Σ（商品單價 × 購買數量）
 *
 * @param {Array<{product_price: number, quantity: number}>} items 商品清單
 * @returns {number} 商品總金額
 */
function sumCartSubtotal(items) {
  if (!Array.isArray(items)) {
    throw new ShippingError('商品清單 items 必須為陣列');
  }

  return items.reduce(
    (sum, item) => sum + item.product_price * item.quantity,
    0
  );
}

/**
 * 計算配送費用。
 *
 * @param {Object} options 配送選項
 * @param {'home'|'cvs'} [options.method='home'] 配送方式
 * @param {number} options.subtotal 商品小計（元）
 * @param {boolean} [options.isRemote=false] 是否為偏遠地區
 * @param {boolean} [options.isExpress=false] 是否為當日急件
 *
 * @returns {{
 *   method: string,
 *   subtotal: number,
 *   baseFee: number,          // 配送方式本身的費用（免運後為 0）
 *   baseFeeWaived: boolean,   // 是否符合滿額免基本運費條件
 *   remoteSurcharge: number,  // 偏遠地區附加費
 *   expressSurcharge: number, // 當日急件附加費
 *   shippingFee: number       // 總配送費用
 * }}
 */
function calculateShipping(options = {}) {
  const method = options.method === undefined
    ? SHIPPING_METHODS.HOME
    : options.method;

  const { subtotal } = options;
  const isRemote = Boolean(options.isRemote);
  const isExpress = Boolean(options.isExpress);

  // 驗證配送方式
  if (!isValidMethod(method)) {
    throw new ShippingError(
      `不合法的配送方式：${method}（僅支援 home / cvs）`
    );
  }

  // 驗證商品小計
  if (
    typeof subtotal !== 'number' ||
    !Number.isInteger(subtotal) ||
    subtotal < 0
  ) {
    throw new ShippingError('商品小計必須為非負整數');
  }

  let baseFee;
  let baseFeeWaived = false;

  // 計算配送方式的基本費用
  if (method === SHIPPING_METHODS.HOME) {
    baseFee = FEES.HOME_BASE_FEE;

    // 滿額免基本運費僅適用於宅配，不適用於超商取貨
    if (subtotal >= FEES.FREE_SHIPPING_THRESHOLD) {
      baseFee = 0;
      baseFeeWaived = true;
    }
  } else {
    // 超商取貨：固定收取 60 元，不適用滿額免基本運費
    baseFee = FEES.CVS_FEE;
  }

  // 計算附加費用
  const remoteSurcharge = isRemote
    ? FEES.REMOTE_SURCHARGE
    : 0;

  const expressSurcharge = isExpress
    ? FEES.EXPRESS_SURCHARGE
    : 0;

  // 計算總配送費用
  const shippingFee =
    baseFee + remoteSurcharge + expressSurcharge;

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
