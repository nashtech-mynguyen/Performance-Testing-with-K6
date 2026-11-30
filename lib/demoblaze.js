import http from 'k6/http';
import { check } from 'k6';
import encoding from 'k6/encoding';
import { guid } from './common.js';

export const WEB_URL = 'https://www.demoblaze.com';
export const API_URL = 'https://api.demoblaze.com';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
};

export function registerAccount(username, password) {
  const payload = JSON.stringify({
    username,
    password: encoding.b64encode(password),
  });

  const res = http.post(`${API_URL}/signup`, payload, {
    headers: JSON_HEADERS,
    tags: { name: 'DemoBlaze_SignUp' },
  });

  const ok = check(res, {
    'signup status is 200': (r) => r.status === 200,
    'signup has no errorMessage': (r) => {
      try {
        const body = r.json();
        return !body || !body.errorMessage;
      } catch (e) {
        return true;
      }
    },
  });

  return { res, ok };
}

export function loginAccount(username, password) {
  const payload = JSON.stringify({
    username,
    password: encoding.b64encode(password),
  });

  const res = http.post(`${API_URL}/login`, payload, {
    headers: JSON_HEADERS,
    tags: { name: 'DemoBlaze_Login' },
  });

  const ok = check(res, {
    'login status is 200': (r) => r.status === 200,
    'login returned Auth_token': (r) => r.body && r.body.includes('Auth_token: '),
  });

  let token = '';
  if (ok) {
    let rawBody = res.body || '';
    try {
      const parsed = JSON.parse(rawBody);
      if (typeof parsed === 'string') {
        rawBody = parsed;
      }
    } catch (e) {
      // Response may be plain text rather than a JSON string
    }
    token = rawBody.replace(/^Auth_token:\s*/, '').trim();
  }

  return { res, ok, token };
}

export function browseProducts(category = 'phone') {
  const homeRes = http.get(`${WEB_URL}/`, {
    tags: { name: 'DemoBlaze_Home' },
  });
  check(homeRes, { 'home page 200': (r) => r.status === 200 });

  const entriesRes = http.get(`${API_URL}/entries`, {
    tags: { name: 'DemoBlaze_Entries' },
  });

  let items = [];
  check(entriesRes, {
    'entries status is 200': (r) => r.status === 200,
    'entries has items': (r) => {
      try {
        items = r.json('Items') || [];
        return items.length > 0;
      } catch (e) {
        return false;
      }
    },
  });

  const catRes = http.post(
    `${API_URL}/bycat`,
    JSON.stringify({ cat: category }),
    { headers: JSON_HEADERS, tags: { name: 'DemoBlaze_ByCategory' } }
  );
  check(catRes, { 'category status is 200': (r) => r.status === 200 });

  const productId = items.length > 0 ? items[Math.floor(Math.random() * items.length)].id : 1;
  const viewRes = http.post(
    `${API_URL}/view`,
    JSON.stringify({ id: String(productId) }),
    { headers: JSON_HEADERS, tags: { name: 'DemoBlaze_ViewProduct' } }
  );
  check(viewRes, { 'view product status is 200': (r) => r.status === 200 });

  return productId;
}

export function addToCart(token, productId) {
  const payload = JSON.stringify({
    id: guid(),
    cookie: token,
    prod_id: productId,
    flag: true,
  });

  const res = http.post(`${API_URL}/addtocart`, payload, {
    headers: JSON_HEADERS,
    tags: { name: 'DemoBlaze_AddToCart' },
  });

  const ok = check(res, {
    'addtocart status is 200': (r) => r.status === 200,
    'addtocart no error': (r) => !r.body || !r.body.includes('errorMessage'),
  });

  return { res, ok };
}

export function logoutAccount() {
  const jar = http.cookieJar();
  jar.set(WEB_URL, 'tokenp_', '', { expires: 'Thu, 01 Jan 1970 00:00:00 GMT' });

  const res = http.get(`${WEB_URL}/`, {
    tags: { name: 'DemoBlaze_Logout' },
  });

  const ok = check(res, {
    'logout home status is 200': (r) => r.status === 200,
  });

  return { res, ok };
}