import { group } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter } from 'k6/metrics';
import { pickRandom, thinkTime, uniqueUsername } from '../lib/common.js';
import {
  addToCart,
  browseProducts,
  loginAccount,
  registerAccount,
} from '../lib/demoblaze.js';
import { buildSummary } from '../lib/report.js';

const registrations = new Counter('demoblaze_registrations');
const cartAdditions = new Counter('demoblaze_cart_additions');

const accounts = new SharedArray('accounts', function () {
  return JSON.parse(open('../data/accounts.json'));
});

export const options = {
  scenarios: {
    // 1. Register new account: 5 VUs, ramp-up 10s, hold 1m, ramp-down 10s
    register_users: {
      executor: 'ramping-vus',
      exec: 'registerFlow',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 5 },
        { duration: '1m', target: 5 },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
    // 2. Login -> browse product -> some users add to cart: 10 VUs, 5 iterations per VU
    login_browse_cart: {
      executor: 'per-vu-iterations',
      exec: 'loginCartFlow',
      vus: 10,
      iterations: 5,
      startTime: '1m25s', // Run sequentially after register_users completes
      maxDuration: '5m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<3000'],
    'http_req_failed{scenario:register_users}': ['rate<0.05'],
    'http_req_duration{scenario:register_users}': ['p(95)<3000'],
    'iterations{scenario:login_browse_cart}': ['count==50'],
    'http_req_failed{scenario:login_browse_cart}': ['rate<0.05'],
    'http_req_duration{scenario:login_browse_cart}': ['p(95)<3000'],
  },
};

export function setup() {
  // Ensure test accounts exist on DemoBlaze before login_browse_cart runs
  const runTag = Date.now();
  return accounts.map((acc, idx) => {
    const username = `${acc.username}_${runTag}_${idx}`;
    registerAccount(username, acc.password);
    return { username, password: acc.password };
  });
}

export function registerFlow() {
  group('Exam 01 - Register New Account', function () {
    const username = uniqueUsername('k6_reg');
    const { ok } = registerAccount(username, 'Password123!');
    if (ok) {
      registrations.add(1);
    }
  });
  thinkTime(0.5, 1.5);
}

export function loginCartFlow(seededAccounts) {
  const account = seededAccounts[(__VU - 1) % seededAccounts.length];
  let token = '';
  let productId = 1;

  group('Exam 01 - 1. Login', function () {
    const res = loginAccount(account.username, account.password);
    token = res.token;
  });

  group('Exam 01 - 2. Browse Products', function () {
    const category = pickRandom(['phone', 'notebook', 'monitor']);
    productId = browseProducts(category);
  });

  // ~50% of iterations add product to shopping cart
  if ((__VU + __ITER) % 2 === 0 && token) {
    group('Exam 01 - 3. Add to Shopping Cart', function () {
      const { ok } = addToCart(token, productId);
      if (ok) {
        cartAdditions.add(1);
      }
    });
  }

  thinkTime(0.5, 1.5);
}

export const handleSummary = buildSummary({
  id: 'exam-1',
  exam: 'exam-1',
  title: 'Examination 01 - DemoBlaze',
  target: __ENV.BASE_URL || 'https://www.demoblaze.com',
  scope: 'register_users (ramping-vus) + login_browse_cart (10 VUs x 5 iterations)',
  evaluateRequirements: (_data, metrics, customMetrics) => {
    const regCount = customMetrics.demoblaze_registrations ?? 0;
    const cartCount = customMetrics.demoblaze_cart_additions ?? 0;
    const cartIters = metrics['iterations{scenario:login_browse_cart}']?.values?.count ?? 0;
    const checksPass = metrics.checks?.values?.passes ?? 0;
    const checksFail = metrics.checks?.values?.fails ?? 0;

    return [
      {
        id: 'REQ-1.1',
        label: 'Register new accounts during ramp/hold phase (5 VUs: 10s up, 1m hold, 10s down)',
        actual: `${regCount} successful registrations`,
        passed: regCount > 0,
      },
      {
        id: 'REQ-1.2',
        label: 'Login and browse products for 10 VUs x 5 iterations (50 total iterations)',
        actual: `${cartIters} completed shopping iterations`,
        passed: cartIters === 50,
      },
      {
        id: 'REQ-1.3',
        label: 'Some users add a product to cart (~50% of shopping iterations)',
        actual: `${cartCount}/${cartIters} persisted cart additions`,
        passed: cartCount > 0 && cartCount < cartIters,
      },
      {
        id: 'REQ-1.4',
        label: 'All functional checks pass with zero failures',
        actual: `${checksPass}/${checksPass + checksFail} checks passed`,
        passed: checksFail === 0 && checksPass > 0,
      },
    ];
  },
});