/**
 * Integration Test 環境設定
 *
 * 使用獨立的測試 SQLite（位於 OS 暫存目錄），
 * 絕不修改專案原有的 database.sqlite。
 * 每個測試程序建立自己的資料庫，測試資料由測試自行建立與清除。
 */
const os = require('os');
const path = require('path');
const fs = require('fs');

// 必須在 require app 之前設定，讓 src/database.js 使用獨立資料庫
const testDbPath = path.join(os.tmpdir(), `hw3-integration-${process.pid}-${Date.now()}.sqlite`);
process.env.DB_PATH = testDbPath;

const request = require('supertest');
const app = require('../../app');
const db = require('../../src/database');

/**
 * 註冊新測試使用者並回傳 { token, user }。
 */
async function registerUser(overrides = {}) {
  const email = overrides.email || `int-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      email,
      password: overrides.password || 'password123',
      name: overrides.name || '整合測試使用者',
    });
  return { token: res.body.data.token, user: res.body.data.user };
}

/**
 * 以種子管理員帳號登入並回傳 JWT token。
 */
async function getAdminToken() {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@hexschool.com', password: '12345678' });
  return res.body.data.token;
}

/**
 * 清除所有測試資料（保留 admin 使用者與種子商品）。
 */
function clearTestData() {
  db.prepare('DELETE FROM order_items').run();
  db.prepare('DELETE FROM orders').run();
  db.prepare('DELETE FROM cart_items').run();
  db.prepare("DELETE FROM users WHERE role = 'user'").run();
}

module.exports = { app, request, db, testDbPath, registerUser, getAdminToken, clearTestData };