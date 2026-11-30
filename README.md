# Performance Testing with k6 — Final Exam

## Project Structure

```text
K6_Assignment/
├── data/
│   └── accounts.json          # Test accounts data (SharedArray)
├── lib/
│   ├── common.js              # Helpers: thinkTime, uniqueUsername, pickRandom, guid
│   ├── demoblaze.js           # DemoBlaze API client (signup, login, browse, addToCart)
│   ├── quickpizza.js          # QuickPizza API client (replacement for test-api.k6.io)
│   └── report.js              # Report generator (report.html, summary.json, qc-report.*)
├── reports/
│   ├── exam-1/
│   │   ├── <YYYY-MM-DD_HH-mm-ss>/
│   │   │   ├── console.log
│   │   │   ├── qc-report.html
│   │   │   ├── qc-report.json
│   │   │   ├── report.html
│   │   │   └── summary.json
│   │   └── latest/
│   └── exam-2/
│       ├── <YYYY-MM-DD_HH-mm-ss>/
│       └── latest/
├── tests/
│   ├── Examination_1.js       # Final Exam 01 (DemoBlaze)
│   └── Examination_2.js       # Final Exam 02 (test-api.k6.io -> quickpizza.grafana.com)
├── run.ps1                    # Runner script (timestamped reports + console.log + latest sync)
└── README.md
```

## Scenarios

### `tests/Examination_1.js` (`https://www.demoblaze.com`)

> **Note:** Nopcommerce (local) trong đề bài gốc đã outdated nên được thay thế bằng `https://www.demoblaze.com` (có đủ luồng đăng ký, đăng nhập, duyệt sản phẩm và thêm vào giỏ hàng).

1. `register_users` (`ramping-vus`): 0 → 5 VUs (10s) → hold 5 VUs (1m) → 0 VUs (10s).
2. `login_browse_cart` (`per-vu-iterations`): 10 VUs, 5 iterations per VU (Login → Browse Products → ~50% Add to Cart).

### `tests/Examination_2.js` (`https://test-api.k6.io/` → `https://quickpizza.grafana.com`)

> **Note:** `https://test-api.k6.io/` now redirects (302) to `https://quickpizza.grafana.com` and `/my/crocodiles/` returns `404`. `lib/quickpizza.js` uses the active endpoints (`/api/users`, `/api/users/token/login`, `/api/pizza`, `/api/ratings`, `/api/users/token/logout`). Override host via `-e BASE_URL=...`.

1. `register_once` (`shared-iterations`): 5 VUs, 5 total iterations only.
2. `login_create_logout` (`constant-arrival-rate`): 5 iterations/s for 30s, max 10 VUs (Login → Create Resource → Logout).

## How to Run

1. Install k6 (Windows):

   ```powershell
   winget install --id GrafanaLabs.k6 -e
   ```

   Restart terminal after installation.

2. Run tests via `run.ps1` (recommended — saves timestamped history, `console.log`, and updates `latest/`):

   ```powershell
   .\run.ps1 -Exam 1
   .\run.ps1 -Exam 2
   .\run.ps1 -Exam all
   ```

   Override base URL if needed:

   ```powershell
   .\run.ps1 -Exam 2 -BaseUrl https://quickpizza.grafana.com
   ```

3. View reports:
   - QC summary: `reports/exam-1/latest/qc-report.html` & `reports/exam-2/latest/qc-report.html`
   - k6 technical report: `reports/exam-1/latest/report.html` & `reports/exam-2/latest/report.html`
