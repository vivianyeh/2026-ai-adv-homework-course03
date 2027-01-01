/**
 * 將 openapi.json 轉換為 Postman Collection v2.1
 *
 * - 使用 {{baseUrl}} 作為 API 網址（預設 http://localhost:3001）
 * - 包含 baseUrl / token / sessionId 變數
 * - 登入（login / register）成功後自動將 JWT 存入 token 變數
 * - 需要登入的 API 自動附加 Bearer Token
 *
 * 輸出：postman/flower-shop-collection.json
 */
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const specPath = path.join(__dirname, '..', 'openapi.json');
if (!fs.existsSync(specPath)) {
  console.error('找不到 openapi.json，請先執行 npm run openapi');
  process.exit(1);
}
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));

const BASE_URL = 'http://localhost:3001';

// 路徑參數的範例值
const PATH_PARAM_SAMPLES = {
  id: 'sample-order-id',
  itemId: 'sample-cart-item-id',
};

function sampleValue(schema = {}) {
  if (schema.enum) return schema.enum[0];
  switch (schema.type) {
    case 'string':
      if (schema.format === 'email') return 'user@example.com';
      return 'string';
    case 'integer':
    case 'number':
      return 1;
    case 'boolean':
      return true;
    case 'array':
      return [sampleValue(schema.items || {})];
    case 'object':
    default: {
      const out = {};
      const props = schema.properties || {};
      const required = schema.required || [];
      for (const key of [...required, ...Object.keys(props).filter((k) => !required.includes(k))]) {
        out[key] = sampleValue(props[key] || {});
      }
      return out;
    }
  }
}

function buildUrl(pathStr, params = []) {
  const url = {
    raw: `{{baseUrl}}${pathStr}`,
    host: ['{{baseUrl}}'],
    path: [],
  };
  // 拆解路徑並替換 :param
  const segments = pathStr.split('/').filter(Boolean);
  const paramNames = new Map(params.map((p) => [p.name, p]));
  for (const seg of segments) {
    if (seg.startsWith(':')) {
      const name = seg.slice(1);
      url.path.push(`{{${name}}}`);
    } else {
      url.path.push(seg);
    }
  }
  return { url, paramNames };
}

function buildRequest(method, pathStr, op) {
  const { url, paramNames } = buildUrl(pathStr, op.parameters || []);

  const headers = [];
  const hasBody = Boolean(op.requestBody);
  if (hasBody) headers.push({ key: 'Content-Type', value: 'application/json' });

  // 路徑參數變數
  const variables = [];
  for (const [name] of paramNames) {
    variables.push({ key: name, value: PATH_PARAM_SAMPLES[name] || 'sample-id' });
  }

  const request = {
    method,
    header: headers,
    url,
    description: op.description || op.summary || '',
  };

  // 認證：bearerAuth → Bearer token；sessionId → X-Session-Id
  const security = op.security || [];
  const needsBearer = security.some((s) => s.bearerAuth);
  const needsSession = security.some((s) => s.sessionId);
  if (needsBearer) {
    request.auth = {
      type: 'bearer',
      bearer: [{ key: 'token', value: '{{token}}', type: 'string' }],
    };
  } else if (needsSession) {
    headers.push({ key: 'X-Session-Id', value: '{{sessionId}}' });
  }

  // 請求體（依 schema 產生範例）
  if (hasBody) {
    const content = op.requestBody.content || {};
    const jsonSchema = (content['application/json'] || {}).schema || {};
    request.body = {
      mode: 'raw',
      raw: JSON.stringify(sampleValue(jsonSchema), null, 2),
      options: { raw: { language: 'json' } },
    };
  }

  return { request, variables };
}

function buildTestScript(method, pathStr) {
  // 登入 / 註冊成功後自動儲存 JWT 至 token 變數
  if (method === 'post' && (pathStr === '/api/auth/login' || pathStr === '/api/auth/register')) {
    return [
      {
        listen: 'test',
        script: {
          exec: [
            'pm.test("狀態碼為 200", function () {',
            '  pm.response.to.have.status(200);',
            '});',
            '',
            'var json = null;',
            'try { json = pm.response.json(); } catch (e) {}',
            'if (json && json.data && json.data.token) {',
            '  pm.collectionVariables.set("token", json.data.token);',
            '  console.log("JWT 已儲存至 token 變數");',
            '}',
          ],
          type: 'text/javascript',
        },
      },
    ];
  }
  return [];
}

// 依 tag 分組
const folders = new Map();
for (const [pathStr, ops] of Object.entries(spec.paths || {})) {
  for (const [method, op] of Object.entries(ops)) {
    if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
    const tag = (op.tags && op.tags[0]) || 'Other';
    if (!folders.has(tag)) folders.set(tag, []);
    const { request, variables } = buildRequest(method.toUpperCase(), pathStr, op);
    folders.get(tag).push({
      name: `${method.toUpperCase()} ${pathStr} — ${op.summary || ''}`.trim(),
      request,
      response: [],
      event: buildTestScript(method, pathStr),
      variable: variables,
    });
  }
}

const collection = {
  info: {
    name: '花卉電商 API',
    description: '花卉電商網站 API（由 openapi.json 自動產生）。先執行「登入」以儲存 JWT token。',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth: { type: 'inherit' },
  variable: [
    { key: 'baseUrl', value: BASE_URL, type: 'string' },
    { key: 'token', value: '', type: 'string' },
    { key: 'sessionId', value: uuidv4(), type: 'string' },
  ],
  item: [...folders.entries()].map(([tag, items]) => ({
    name: tag,
    item: items,
  })),
};

const outDir = path.join(__dirname, '..', 'postman');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'flower-shop-collection.json');
fs.writeFileSync(outPath, JSON.stringify(collection, null, 2));
console.log(`Postman Collection 已產生：${path.relative(process.cwd(), outPath)}`);
console.log(`共 ${collection.item.reduce((n, f) => n + f.item.length, 0)} 個 API 請求`);