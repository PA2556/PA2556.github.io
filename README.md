# SAPT Analytics

Semi-Automatic Precision Titrator — Data Analysis Application  
TSA Nationals Engineering Design · 2024

A fully offline-capable Progressive Web App (PWA) for monitoring and analysing acid-base titration data from the SAPT device. Features a live dashboard, 16 preset titration combinations, Demo Mode simulation, Chart.js visualisations, simulated SAPT connection screen, and a complete cost breakdown for the prototype build.

---

## Deploying SAPT Analytics to GitHub Pages

### 1. Create a GitHub repository

1. Go to [github.com](https://github.com) and sign in.
2. Click **New** (top-left) to create a new repository.
3. Name it — for example, `sapt-analytics`. This name becomes part of the public URL.
4. Set visibility to **Public** (required for the free GitHub Pages tier).
5. Leave "Add a README" **unchecked** (you already have one).
6. Click **Create repository**.

### 2. Push the project

Open a terminal in the project folder and run:

```bash
git init
git add .
git commit -m "Initial commit — SAPT Analytics PWA"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/REPOSITORY_NAME.git
git push -u origin main
```

Replace `YOUR_USERNAME` and `REPOSITORY_NAME` with your GitHub username and the repository name you chose.

### 3. Enable GitHub Pages via GitHub Actions

1. On GitHub, open the repository and click **Settings**.
2. In the left sidebar click **Pages**.
3. Under **Source**, select **GitHub Actions**.
4. Click **Save**.

The `deploy.yml` workflow already included in this project will trigger automatically on the next push to `main`. You can also trigger it manually from the **Actions** tab → **Deploy to GitHub Pages** → **Run workflow**.

### 4. Find the public URL

After the workflow completes (usually under a minute), your site will be live at:

```
https://YOUR_USERNAME.github.io/REPOSITORY_NAME/
```

The exact URL is shown on the **Settings → Pages** page and also printed by the workflow in the **Actions** log.

### 5. Changing the repository name (base path)

All asset paths in this project are **relative** (`./styles.css`, `./sw.js`, etc.), so the service worker, manifest, and app work correctly at **any URL depth** — including GitHub Pages project URLs like `/repo-name/`. If you rename the repository on GitHub, the site automatically works at the new URL without any code changes.

---

## iPad Offline Testing Checklist

Follow these steps in order to verify full offline capability:

1. **Deploy** the latest build to GitHub Pages using the workflow above.
2. **Open the deployed URL** on the iPad in Safari while connected to Wi-Fi or cellular.
3. **Wait** until the Dashboard fully loads and the "Application Ready" indicator appears in the sidebar.
4. **Add to Home Screen**: tap the Safari Share button (box with arrow) → **Add to Home Screen** → **Add**.
5. **Open the Home Screen app** once while still online (tap the new SAPT Analytics icon).
6. **Run a Demo Mode titration** — press "Run Titration Demonstration" and let it complete. This confirms all assets have been precached by the service worker.
7. **Enable Airplane Mode** on the iPad (Settings → Airplane Mode on).
8. **Close the app** completely (swipe up from the app switcher to dismiss it).
9. **Reopen SAPT Analytics** from the Home Screen (tap the icon).
10. **Confirm** the following all work with no internet connection:
    - Dashboard loads with sensor cards and charts
    - Demo Mode runs all 16 preset titration combinations
    - Charts render without blank areas
    - Simulated SAPT connection screen opens and animates
    - Saved trial data is visible in the Recent Trials table
    - The sidebar shows "Offline Mode — SAPT Analytics Available"
    - No generic browser "No Internet" page appears

> **Tip:** The service worker caches assets on first load. If you deploy an update, open the app once online to pick up the new service worker before going offline again.

---

## Project files

| File | Purpose |
|------|---------|
| `index.html` | Single-page application shell |
| `styles.css` | All styling (dark/light theme, responsive layout) |
| `script.js` | Application logic, Demo Mode, charts, simulated connection |
| `chart.umd.min.js` | Chart.js — locally bundled, no CDN |
| `sapt-logo.png` | App icon and brand logo |
| `manifest.json` | PWA manifest (name, icons, theme, start URL) |
| `sw.js` | Service worker (offline caching strategy) |
| `offline.html` | Polished fallback page shown for uncached routes offline |
| `fonts/inter.css` | Inter font face declarations (locally self-hosted) |
| `fonts/inter-*.woff2` | Inter font subset files |
| `.github/workflows/deploy.yml` | GitHub Actions deployment pipeline |
