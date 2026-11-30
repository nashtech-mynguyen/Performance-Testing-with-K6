import { group } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter } from 'k6/metrics';
import { uniqueUsername } from '../lib/common.js';
import {
  addToCart,
  loginAccount,
  logoutAccount,
  registerAccount,
} from '../lib/demoblaze.js';
import { buildSummary } from '../lib/report.js';

const registrations = new Counter('demoblaze_exam2_registrations');
const cartRecords = new Counter('demoblaze_exam2_cart_records');
const flowIterations = new Counter('demoblaze_exam2_flow_iterations');

const accounts = new SharedArray('accounts', function () {
  return JSON.parse(open('../data/accounts.json'));
});

export const options = {
  scenarios: {
    // 1. Register new accounts: 5 VUs, 5 iterations in total
    register_scenario: {
      executor: 'shared-iterations',
      exec: 'registerFlow',
      vus: 5,
      iterations: 5,
      maxDuration: '1m',
    },
    // 2. Login -> create a cart record -> logout at 5 iterations/s for 30s (max 10 VUs)
    login_cart_scenario: {
      executor: 'constant-arrival-rate',
      exec: 'loginCartLogoutFlow',
      rate: 5,
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: 10,
      maxVUs: 10,
      startTime: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<3000'],
    'iterations{scenario:register_scenario}': ['count==5'],
    'http_req_failed{scenario:register_scenario}': ['rate<0.05'],
    'http_req_duration{scenario:register_scenario}': ['p(95)<3000'],
    'http_req_failed{scenario:login_cart_scenario}': ['rate<0.05'],
    'http_req_duration{scenario:login_cart_scenario}': ['p(95)<3000'],
  },
};

export function setup() {
  const runTag = Date.now();
  return accounts.map((acc, idx) => {
    const username = `${acc.username}_e2_${runTag}_${idx}`;
    const { ok, res } = registerAccount(username, acc.password);
    if (!ok) {
      throw new Error(`Setup failed to register seed user (${res.status}): ${res.body}`);
    }
    return { username, password: acc.password };
  });
}

export function registerFlow() {
  group('Exam 02 - Register New Account', function () {
    const username = uniqueUsername('k6_e2_reg');
    const { ok } = registerAccount(username, 'Password123!');
    if (ok) {
      registrations.add(1);
    }
  });
}

export function loginCartLogoutFlow(seededAccounts) {
  flowIterations.add(1);
  const account = seededAccounts[(__VU - 1) % seededAccounts.length];
  let token = '';

  group('Exam 02 - 1. Login', function () {
    const res = loginAccount(account.username, account.password);
    token = res.token;
  });

  if (!token) return;

  group('Exam 02 - 2. Create Cart Record', function () {
    const productId = ((__VU + __ITER) % 9) + 1;
    const { ok } = addToCart(token, productId);
    if (ok) {
      cartRecords.add(1);
    }
  });

  group('Exam 02 - 3. Logout', function () {
    logoutAccount();
  });
}

export const handleSummary = buildSummary({
  id: 'exam-2',
  exam: 'exam-2',
  title: 'Examination 02 - DemoBlaze (Cart Record)',
  target: __ENV.BASE_URL || 'https://www.demoblaze.com',
  scope: 'register_scenario (5 shared-iterations) + login_cart_scenario (5 req/s for 30s, max 10 VUs)',
  evaluateRequirements: (_data, metrics, customMetrics) => {
    const regCount = customMetrics.demoblaze_exam2_registrations ?? 0;
    const regIters = metrics['iterations{scenario:register_scenario}']?.values?.count ?? 0;
    const createdCount = customMetrics.demoblaze_exam2_cart_records ?? 0;
    const flowIters = customMetrics.demoblaze_exam2_flow_iterations ?? 0;
    const checksPass = metrics.checks?.values?.passes ?? 0;
    const checksFail = metrics.checks?.values?.fails ?? 0;

    return [
      {
        id: 'REQ-2.1',
        label: 'Register 5 accounts once (5 VUs, 5 shared iterations)',
        actual: `${regCount} registrations across ${regIters} iterations`,
        passed: regIters === 5 && regCount === 5,
      },
      {
        id: 'REQ-2.2',
        label: 'Login -> create cart record -> logout at 5 iterations/s for 30s (max 10 VUs)',
        actual: `${createdCount} created cart records across ${flowIters} iterations`,
        passed: flowIters > 0 && createdCount === flowIters,
      },
      {
        id: 'REQ-2.3',
        label: 'All functional checks pass with zero failures',
        actual: `${checksPass}/${checksPass + checksFail} checks passed`,
        passed: checksFail === 0 && checksPass > 0,
      },
    ];
  },
});