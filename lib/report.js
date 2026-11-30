import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.2/index.js';

function round(value, digits = 2) {
  if (typeof value !== 'number' || Number.isNaN(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildThresholdsMap(metrics) {
  const thresholds = {};
  let allPassed = true;

  for (const [metricName, metric] of Object.entries(metrics)) {
    if (!metric || !metric.thresholds) continue;
    for (const [expr, result] of Object.entries(metric.thresholds)) {
      const ok = Boolean(result && result.ok);
      if (!ok) allPassed = false;
      thresholds[`${metricName}: ${expr}`] = {
        metric: metricName,
        condition: expr,
        ok,
      };
    }
  }

  return { thresholds, allPassed };
}

function buildQcData(data, config) {
  const metrics = data.metrics || {};
  const { thresholds, allPassed } = buildThresholdsMap(metrics);

  const httpReqs = metrics.http_reqs?.values?.count ?? 0;
  const httpReqRate = round(metrics.http_reqs?.values?.rate ?? 0);
  const failedRate = metrics.http_req_failed?.values?.rate ?? 0;
  const failedCount = metrics.http_req_failed?.values?.passes ?? 0;

  const duration = metrics.http_req_duration?.values || {};
  const checksPasses = metrics.checks?.values?.passes ?? 0;
  const checksFails = metrics.checks?.values?.fails ?? 0;
  const checksTotal = checksPasses + checksFails;
  const checksPassRate = checksTotal > 0 ? round((checksPasses / checksTotal) * 100) : 100;

  const iterations = metrics.iterations?.values?.count ?? 0;
  const vusMax = metrics.vus_max?.values?.max ?? 0;
  const runDurationMs = data.state?.testRunDurationMs ?? 0;

  const customMetrics = {};
  for (const [name, metric] of Object.entries(metrics)) {
    if (
      metric?.type === 'counter' &&
      !name.startsWith('http_') &&
      name !== 'iterations' &&
      name !== 'data_received' &&
      name !== 'data_sent' &&
      name !== 'checks'
    ) {
      customMetrics[name] = metric.values?.count ?? 0;
    }
  }

  const requirements =
    typeof config.evaluateRequirements === 'function'
      ? config.evaluateRequirements(data, metrics, customMetrics)
      : [];

  const allRequirementsPassed = requirements.every((r) => Boolean(r.passed));
  const passed = allPassed && allRequirementsPassed && checksFails === 0;

  return {
    schema_version: '1.0',
    run_id: __ENV.RUN_ID || new Date().toISOString().replace(/[:.]/g, '-'),
    k6_version: __ENV.K6_VERSION || 'unknown',
    exam: config.exam || config.id,
    title: config.title,
    target: config.target,
    scope: config.scope || 'Full Examination',
    generated_at: new Date().toISOString(),
    duration_seconds: round(runDurationMs / 1000),
    passed,
    requirements,
    thresholds,
    summary: {
      vus_max: vusMax,
      iterations,
      http_requests: httpReqs,
      http_req_per_sec: httpReqRate,
      http_error_rate_percent: round(failedRate * 100, 3),
      http_failed_requests: failedCount,
      checks_passed: checksPasses,
      checks_failed: checksFails,
      checks_pass_rate_percent: checksPassRate,
    },
    latency_ms: {
      min: round(duration.min),
      avg: round(duration.avg),
      med: round(duration.med),
      p90: round(duration['p(90)']),
      p95: round(duration['p(95)']),
      max: round(duration.max),
    },
    custom_metrics: customMetrics,
    root_group_checks: (data.root_group?.groups || []).map((g) => ({
      group: g.name,
      checks: (g.checks || []).map((c) => ({
        name: c.name,
        passes: c.passes,
        fails: c.fails,
      })),
    })),
  };
}

function buildQcHtml(qc) {
  const statusText = qc.passed ? 'PASSED' : 'FAILED';
  const badgeColor = qc.passed ? '#15803d' : '#b91c1c';
  const badgeBg = qc.passed ? '#dcfce7' : '#fee2e2';

  const requirementRows = qc.requirements.length
    ? qc.requirements
        .map(
          (r) => `
      <tr>
        <td><strong>${escapeHtml(r.id)}</strong></td>
        <td>${escapeHtml(r.label)}</td>
        <td>${escapeHtml(r.actual)}</td>
        <td><span class="pill ${r.passed ? 'pass' : 'fail'}">${r.passed ? 'PASS' : 'FAIL'}</span></td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="4">No requirements configured</td></tr>';

  const thresholdEntries = Object.values(qc.thresholds);
  const thresholdRows = thresholdEntries.length
    ? thresholdEntries
        .map(
          (t) => `
      <tr>
        <td><code>${escapeHtml(t.metric)}</code></td>
        <td><code>${escapeHtml(t.condition)}</code></td>
        <td><span class="pill ${t.ok ? 'pass' : 'fail'}">${t.ok ? 'PASS' : 'FAIL'}</span></td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="3">No thresholds configured</td></tr>';

  const groupRows = qc.root_group_checks
    .flatMap((g) =>
      g.checks.map(
        (c) => `
      <tr>
        <td>${escapeHtml(g.group)}</td>
        <td>${escapeHtml(c.name)}</td>
        <td>${c.passes}</td>
        <td>${c.fails}</td>
        <td><span class="pill ${c.fails === 0 ? 'pass' : 'fail'}">${c.fails === 0 ? 'PASS' : 'FAIL'}</span></td>
      </tr>`
      )
    )
    .join('');

  const customRows = Object.entries(qc.custom_metrics)
    .map(
      ([k, v]) => `
      <tr>
        <td><code>${escapeHtml(k)}</code></td>
        <td>${v}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>QC Report - ${escapeHtml(qc.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; background: #f8fafc; color: #0f172a; }
    .container { max-width: 1080px; margin: 32px auto; padding: 0 20px; }
    .header { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
    .header h1 { margin: 0 0 6px; font-size: 22px; }
    .meta { color: #475569; font-size: 13px; line-height: 1.5; }
    .badge { padding: 8px 16px; border-radius: 999px; font-weight: 700; font-size: 14px; color: ${badgeColor}; background: ${badgeBg}; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin: 20px 0; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; }
    .card .label { font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
    .card .value { font-size: 22px; font-weight: 700; margin-top: 6px; }
    .section { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; margin-bottom: 16px; }
    .section h2 { margin: 0 0 12px; font-size: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; }
    th { background: #f1f5f9; font-weight: 600; color: #334155; }
    .pill { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .pill.pass { background: #dcfce7; color: #15803d; }
    .pill.fail { background: #fee2e2; color: #b91c1c; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 13px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1>QC Performance Report: ${escapeHtml(qc.title)}</h1>
        <div class="meta">
          Run ID: <code>${escapeHtml(qc.run_id)}</code> | k6: <code>${escapeHtml(qc.k6_version)}</code> | Target: ${escapeHtml(qc.target)}<br/>
          Scope: ${escapeHtml(qc.scope)} | Generated: ${escapeHtml(qc.generated_at)} | Duration: ${qc.duration_seconds}s
        </div>
      </div>
      <div class="badge">${statusText}</div>
    </div>

    <div class="grid">
      <div class="card"><div class="label">HTTP Requests</div><div class="value">${qc.summary.http_requests}</div></div>
      <div class="card"><div class="label">Throughput</div><div class="value">${qc.summary.http_req_per_sec} req/s</div></div>
      <div class="card"><div class="label">HTTP Error Rate</div><div class="value">${qc.summary.http_error_rate_percent}%</div></div>
      <div class="card"><div class="label">p95 Latency</div><div class="value">${qc.latency_ms.p95 ?? '-'} ms</div></div>
      <div class="card"><div class="label">Checks Pass Rate</div><div class="value">${qc.summary.checks_pass_rate_percent}%</div></div>
      <div class="card"><div class="label">Max VUs / Iterations</div><div class="value">${qc.summary.vus_max} / ${qc.summary.iterations}</div></div>
    </div>

    <div class="section">
      <h2>Exam Requirements Verification</h2>
      <table>
        <thead><tr><th>ID</th><th>Requirement</th><th>Actual Result</th><th>Status</th></tr></thead>
        <tbody>${requirementRows}</tbody>
      </table>
    </div>

    <div class="section">
      <h2>Thresholds (SLA Gates)</h2>
      <table>
        <thead><tr><th>Metric</th><th>Condition</th><th>Status</th></tr></thead>
        <tbody>${thresholdRows}</tbody>
      </table>
    </div>

    <div class="section">
      <h2>Response Time Breakdown (ms)</h2>
      <table>
        <thead><tr><th>Min</th><th>Avg</th><th>Median</th><th>p90</th><th>p95</th><th>Max</th></tr></thead>
        <tbody>
          <tr>
            <td>${qc.latency_ms.min ?? '-'}</td>
            <td>${qc.latency_ms.avg ?? '-'}</td>
            <td>${qc.latency_ms.med ?? '-'}</td>
            <td>${qc.latency_ms.p90 ?? '-'}</td>
            <td>${qc.latency_ms.p95 ?? '-'}</td>
            <td>${qc.latency_ms.max ?? '-'}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="section">
      <h2>Scenario Group Checks</h2>
      <table>
        <thead><tr><th>Group</th><th>Check</th><th>Passed</th><th>Failed</th><th>Status</th></tr></thead>
        <tbody>${groupRows || '<tr><td colspan="5">No group checks recorded</td></tr>'}</tbody>
      </table>
    </div>

    ${
      customRows
        ? `<div class="section">
      <h2>Business Counters</h2>
      <table>
        <thead><tr><th>Metric</th><th>Count</th></tr></thead>
        <tbody>${customRows}</tbody>
      </table>
    </div>`
        : ''
    }
  </div>
</body>
</html>`;
}

export function buildSummary(examConfig) {
  const config =
    typeof examConfig === 'string'
      ? { id: examConfig, exam: examConfig, title: examConfig, target: 'N/A' }
      : examConfig;

  return function handleSummary(data) {
    const rawDir = (__ENV.REPORT_DIR || `reports/${config.id}/latest`).replace(/[\\/]+$/, '');
    const qcData = buildQcData(data, config);

    return {
      [`${rawDir}/report.html`]: htmlReport(data),
      [`${rawDir}/summary.json`]: JSON.stringify(data, null, 2),
      [`${rawDir}/qc-report.json`]: JSON.stringify(qcData, null, 2),
      [`${rawDir}/qc-report.html`]: buildQcHtml(qcData),
      stdout: textSummary(data, { indent: ' ', enableColors: true }),
    };
  };
}