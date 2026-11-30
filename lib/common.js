import { sleep } from 'k6';

export function thinkTime(minSec = 0.5, maxSec = 1.5) {
  const duration = minSec + Math.random() * (maxSec - minSec);
  sleep(duration);
}

export function uniqueUsername(prefix = 'k6user') {
  const rand = Math.floor(Math.random() * 100000);
  return `${prefix}_${__VU}_${__ITER}_${Date.now()}_${rand}`;
}

export function pickRandom(arr) {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

export function guid() {
  function s4() {
    return Math.floor((1 + Math.random()) * 0x10000)
      .toString(16)
      .substring(1);
  }
  return `${s4()}${s4()}-${s4()}-${s4()}-${s4()}-${s4()}${s4()}${s4()}`;
}