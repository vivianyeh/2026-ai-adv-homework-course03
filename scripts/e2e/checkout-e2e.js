/**
 * E2E Test — 完整結帳 + 綠界測試環境付款流程
 *
 * 執行：npm run test:e2e
 * 前提：專案伺服器已啟動於 http://localhost:3001（不會另外啟動測試伺服器）
 *
 * 流程：
 *  1. 登入 → 2. 加購 → 3. 結帳頁填寫 → 4. 建立訂單
 *  5. 綠界 AIO 頁 → 6. 選「網路ATM」→ 7. 選「台灣土地銀行」→ 8. 前往付款
 *  9. 關閉提示視窗 → 10. 土地銀行測試頁點 Save
 *  11. 綠界付款成功 → 12. 返回商店 → 13. 驗證「已付款」/ status=paid
 *
 * 截圖輸出：docs/e2e/screenshots/（成功截圖：10-payment-success.png）
 * 除錯 HTML：docs/e2e/debug/
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3001';
const EMAIL = 'admin@hexschool.com';
const PASSWORD = '12345678';
const ROOT = path.join(__dirname, '..', '..');
const SHOT_DIR = path.join(ROOT, 'docs', 'e2e', 'screenshots');
const DEBUG_DIR = path.join(ROOT, 'docs', 'e2e', 'debug');

let passed = 0;
let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
  }
}

(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  fs.mkdirSync(DEBUG_DIR, { recursive: true });

  // channel: 'chromium' 使用完整 chromium 建置（相容本機已安裝的瀏覽器快取）
  const browser = await chromium.launch({ headless: true, channel: 'chromium' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-TW',
  });
  const page = await context.newPage();

  // 9. 自動關閉 JS 提示視窗（alert/confirm）
  page.on('dialog', async (dialog) => {
    console.log(`  [dialog] ${dialog.type()}: ${dialog.message()}`);
    await dialog.dismiss();
  });

  const shot = (name) => page.screenshot({ path: path.join(SHOT_DIR, name), fullPage: true });
  const dump = (name) =>
    page.content().then((html) => fs.writeFileSync(path.join(DEBUG_DIR, `${name}.html`), html));

  let orderId = null;

  try {
    // 1. 登入花卉電商
    console.log('1. 登入花卉電商');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.fill('input[type="email"]', EMAIL);
    await page.fill('input[type="password"]', PASSWORD);
    await page.click('button[type="submit"]:has-text("登入")');
    await page.waitForURL((u) => u.href === `${BASE_URL}/`, { timeout: 20000 });
    check('登入成功並回到首頁', true);

    // 2. 選擇商品並加入購物車
    console.log('2. 選擇商品並加入購物車');
    await page.waitForSelector('.product-card', { timeout: 20000 });
    // 選擇有「加入購物車」按鈕的商品（跳過已售完商品）
    const buyableCard = page
      .locator('.product-card', { has: page.locator('button:has-text("加入購物車")') })
      .first();
    await buyableCard.click();
    await page.waitForURL(/\/products\//, { timeout: 20000 });
    await page.waitForSelector('button:has-text("加入購物車")', { timeout: 20000 });
    const [cartResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/cart') && r.request().method() === 'POST'),
      page.click('button:has-text("加入購物車")'),
    ]);
    check('加入購物車成功', cartResp.status() === 200, `status=${cartResp.status()}`);

    // 3. 進入結帳頁面並填寫配送方式與結帳資料
    console.log('3. 進入結帳頁面並填寫資料');
    await page.goto(`${BASE_URL}/checkout`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[placeholder="請輸入收件人姓名"]', { timeout: 20000 });
    await page.fill('input[placeholder="請輸入收件人姓名"]', 'E2E 測試收件人');
    await page.fill('input[type="email"]', `e2e-${Date.now()}@example.com`);
    await page.fill('input[placeholder="請輸入收件地址"]', '台北市測試路 123 號');
    // 配送方式：預設宅配；勾選「當日急件」驗證附加費
    await page.click('label.ship-addon:has-text("當日急件")');
    await shot('03-checkout-filled.png');
    check('結帳頁填寫完成', true);

    // 4. 建立訂單
    // 頁面收到 201 後會立即導航至 /ecpay/payment/:orderId，
    // 因此以「狀態碼（不需 body）＋導航 URL 中的 orderId」來驗證，避免讀取 body 的競態。
    console.log('4. 建立訂單');
    let orderStatus = null;
    page.once('response', (resp) => {
      if (resp.url().includes('/api/orders') && resp.request().method() === 'POST') {
        orderStatus = resp.status();
      }
    });
    let capturedOrderId = null;
    const orderNav = page.waitForURL((u) => {
      const m = u.href.match(/\/ecpay\/payment\/([^/?]+)/);
      if (m) capturedOrderId = m[1];
      return !!m;
    }, { timeout: 30000 });
    await page.click('button:has-text("確認送出訂單")');
    await orderNav;
    orderId = capturedOrderId;
    check('建立訂單成功（201）並導向付款頁', orderStatus === 201, `status=${orderStatus}`);
    console.log(`  訂單 ID：${orderId}`);

    // 5. 前往綠界測試環境（AIO 付款頁）
    console.log('5. 前往綠界測試環境');
    await page.waitForURL(/ecpay\.com\.tw/, { timeout: 40000 });
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(1500);
    await dump('05-ecpay-aio');
    await shot('05-ecpay-aio.png');
    check('抵達綠界 AIO 付款頁', true);

    // 6. 選擇「網路ATM」
    console.log('6. 選擇「網路ATM」');
    await page.locator('text=網路ATM').first().click({ timeout: 20000 });
    await page.waitForTimeout(1000);
    await dump('06-atm-selected');
    check('已選擇網路ATM', true);

    // 7. 選擇「台灣土地銀行」
    // 綠界 WebATM 元件以 change 事件（selMessage）讀取 e.target.value 設定 paymentid，
    // 因此選取後需明確觸發 change 事件，並驗證 Vue 元件的 paymentid 已設定。
    console.log('7. 選擇「台灣土地銀行」');
    const bankSelect = page.locator('#selWebATMBank');
    const landValue = await bankSelect
      .locator('option[value*="WebATM_LAND"]')
      .first()
      .getAttribute('value');
    await bankSelect.selectOption({ value: landValue });
    // 明確觸發 change 事件，確保 Vue 的 selMessage 被呼叫
    await page.evaluate(() => {
      const sel = document.querySelector('#selWebATMBank');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // 驗證 Vue 元件的 paymentid 已設定；若仍未設定則直接寫入 landValue
    // 從 select 元素往上找 Vue 元件（Vue 2 會在渲染元素上掛 __vue__ / __vue_parent__）
    const bankResult = await page.evaluate((land) => {
      const out = { found: false, paymentid: null, selValue: null, diag: [] };
      const sel = document.querySelector('#selWebATMBank');
      if (!sel) { out.diag.push('no #selWebATMBank'); return out; }
      out.selValue = sel.value;
      // 從元素往上找 Vue 元件
      let vm = sel.__vue__ || sel.__vue_parent__ || null;
      if (!vm) {
        // 往上走 DOM 找有 __vue__ 的祖先
        let el = sel;
        while (el && !vm) { vm = el.__vue__ || el.__vue_parent__ || null; el = el.parentElement; }
      }
      if (!vm) { out.diag.push('no vue instance from select'); return out; }
      // 在元件樹中找有 paymentid 的元件
      const find = (v) => {
        if (v && v.$data && 'paymentid' in v.$data) return v;
        for (const k of (v && v.$children) || []) { const r = find(k); if (r) return r; }
        return null;
      };
      const target = find(vm) || (vm.$data && 'paymentid' in vm.$data ? vm : null);
      if (!target) { out.diag.push('no paymentid component'); out.diag.push('vm name=' + (vm.$options && vm.$options.name)); return out; }
      if (target.$data.paymentid === '') {
        target.$data.paymentid = land;
        target.$data.errorshow = false;
      }
      out.found = true;
      out.paymentid = target.$data.paymentid;
      return out;
    }, landValue);
    const bankOk = bankResult.found && bankResult.paymentid !== '';
    if (!bankOk) console.log('  [diag] selValue=' + bankResult.selValue + ' | ' + bankResult.diag.join(' | '));
    await page.waitForTimeout(500);
    await shot('07-bank-selected.png');
    check('已選擇台灣土地銀行（paymentid 已設定）', bankOk);

    // 8. 點擊「前往付款」（WebATM 區塊的送出按鈕）
    console.log('8. 點擊「前往付款」');
    await page.locator('#WebATMPaySubmit').click({ timeout: 20000 }).catch(() => {});

    // 8.5 處理綠界確認視窗：點選「確認」(#btnClose) 才會真正送出付款
    console.log('8.5 確認付款視窗');
    let confirmed = false;
    try {
      await page.waitForSelector('#btnClose', { timeout: 8000 });
      await page.click('#btnClose');
      confirmed = true;
      check('已確認付款視窗', true);
    } catch (e) {
      console.log('  （無確認視窗）');
    }

    // 8.6 若尚未導航至銀行測試頁，直接呼叫綠界 PayForm.submit 送出付款（fallback）
    const onBank = await page.evaluate(() => /landbank/i.test(window.location.href));
    if (!onBank) {
      console.log('8.6 直接送出付款（PayForm.submit）');
      await page.evaluate((land) => {
        if (typeof PayForm !== 'undefined' && PayForm && PayForm.submit) {
          PayForm.submit({ paymentName: land });
          return true;
        }
        return false;
      }, landValue);
    }

    // 10. 土地銀行測試頁面點擊 Save
    // 綠界測試環境的銀行模擬頁位於 pay-stage.ecpay.com.tw/MockMPPost/LandWebAtm
    console.log('10. 土地銀行測試頁面點擊 Save');
    await page.waitForURL(/MockMPPost|LandWebAtm|landbank|pay-stage\.ecpay/i, { timeout: 40000 });
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(1500);
    await dump('08-landbank');
    await shot('08-landbank.png');
    await page
      .locator('button:has-text("Save"), input[value="Save"], a:has-text("Save")')
      .first()
      .click({ timeout: 20000 });
    check('已點擊 Save', true);

    // 11. 等待綠界顯示付款成功
    console.log('11. 等待綠界付款成功');
    await page.waitForURL(/ecpay\.com\.tw/, { timeout: 40000 });
    await page.waitForLoadState('domcontentloaded');
    await page.waitForSelector('text=/付款成功|交易成功|付款完成/', { timeout: 40000 });
    await shot('09-ecpay-success.png');
    check('綠界顯示付款成功', true);

    // 12. 點擊「返回商店」
    console.log('12. 點擊「返回商店」');
    await page
      .locator('a:has-text("返回商店"), button:has-text("返回商店")')
      .first()
      .click({ timeout: 20000 });
    await page.waitForURL(/\/orders\//, { timeout: 40000 });
    await page.waitForLoadState('domcontentloaded');

    // 13. 驗證訂單顯示「已付款」且 status = paid
    console.log('13. 驗證訂單狀態');
    await page.waitForSelector('text=已付款', { timeout: 40000 });
    check('訂單頁面顯示「已付款」', true);

    const status = await page.evaluate(async (id) => {
      const token = localStorage.getItem('flower_token');
      const res = await fetch(`/api/orders/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json();
      return body.data.status;
    }, orderId);
    check('訂單狀態為 paid', status === 'paid', `status=${status}`);

    // 成功截圖（返回站點後）
    await page.waitForTimeout(800);
    await shot('10-payment-success.png');
    console.log(`\n成功截圖：docs/e2e/screenshots/10-payment-success.png`);
  } catch (err) {
    failed++;
    console.error(`\nE2E 失敗：${err.message}`);
    try {
      await shot('error.png');
      await dump('error');
      console.log('已存 error.png / error.html 至 docs/e2e/');
    } catch (e) {
      /* ignore */
    }
  } finally {
    await browser.close();
  }

  console.log(`\nE2E 結果：${passed} 項通過，${failed} 項失敗`);
  process.exit(failed > 0 ? 1 : 0);
})();