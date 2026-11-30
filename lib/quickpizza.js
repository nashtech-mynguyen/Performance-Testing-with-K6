import http from 'k6/http';
import { check } from 'k6';

// Note: https://test-api.k6.io/ redirects (302) to https://quickpizza.grafana.com
export const BASE_URL = __ENV.BASE_URL || 'https://quickpizza.grafana.com';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
};

export function registerUser(username, password) {
  const res = http.post(
    `${BASE_URL}/api/users`,
    JSON.stringify({ username, password }),
    {
      headers: JSON_HEADERS,
      tags: { name: 'QuickPizza_Register' },
    }
  );

  const ok = check(res, {
    'register status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'register returned user id': (r) => {
      try {
        return r.json('id') !== undefined;
      } catch (e) {
        return false;
      }
    },
  });

  return { res, ok };
}

export function loginUser(username, password) {
  const res = http.post(
    `${BASE_URL}/api/users/token/login`,
    JSON.stringify({ username, password }),
    {
      headers: JSON_HEADERS,
      tags: { name: 'QuickPizza_Login' },
    }
  );

  const ok = check(res, {
    'login status is 200': (r) => r.status === 200,
    'login returned token': (r) => {
      try {
        return Boolean(r.json('token'));
      } catch (e) {
        return false;
      }
    },
  });

  const token = ok ? res.json('token') : '';
  return { res, ok, token };
}

export function createPizza(token) {
  const payload = JSON.stringify({
    maxCaloriesPerSlice: 1000,
    mustBeVegetarian: false,
    excludedIngredients: [],
    excludedTools: [],
    maxNumberOfToppings: 5,
    minNumberOfToppings: 2,
  });

  const res = http.post(`${BASE_URL}/api/pizza`, payload, {
    headers: {
      ...JSON_HEADERS,
      Authorization: `Token ${token}`,
    },
    tags: { name: 'QuickPizza_CreatePizza' },
  });

  const ok = check(res, {
    'create pizza status is 200': (r) => r.status === 200,
    'pizza id returned': (r) => {
      try {
        return r.json('pizza.id') !== undefined;
      } catch (e) {
        return false;
      }
    },
  });

  const pizzaId = ok ? res.json('pizza.id') : null;
  return { res, ok, pizzaId };
}

export function createRating(token, pizzaId, stars = 5) {
  const res = http.post(
    `${BASE_URL}/api/ratings`,
    JSON.stringify({ stars, pizza_id: pizzaId }),
    {
      headers: {
        ...JSON_HEADERS,
        Authorization: `Token ${token}`,
      },
      tags: { name: 'QuickPizza_CreateRating' },
    }
  );

  const ok = check(res, {
    'create rating status is 200 or 201': (r) => r.status === 200 || r.status === 201,
  });

  return { res, ok };
}

export function logoutUser(token) {
  const res = http.post(`${BASE_URL}/api/users/token/logout`, null, {
    headers: {
      ...JSON_HEADERS,
      Authorization: `Token ${token}`,
    },
    tags: { name: 'QuickPizza_Logout' },
  });

  const ok = check(res, {
    'logout status is 200 or 204': (r) => r.status === 200 || r.status === 204,
  });

  return { res, ok };
}