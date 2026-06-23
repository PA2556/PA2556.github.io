# Files to Upload to GitHub

Upload every file below preserving the exact folder structure shown.
All paths are relative to the repository root.

---

## Root files

```
index.html
styles.css
script.js
chart.umd.min.js
sapt-logo.png
manifest.json
sw.js
offline.html
README.md
GITHUB_FILES.md
```

## fonts/ folder

```
fonts/inter.css
fonts/inter-0.woff2
fonts/inter-1.woff2
fonts/inter-2.woff2
fonts/inter-3.woff2
fonts/inter-4.woff2
fonts/inter-5.woff2
fonts/inter-6.woff2
```

> inter-7.woff2 through inter-41.woff2 are unused by the stylesheet — safe to skip.

## .github/workflows/ folder

```
.github/workflows/deploy.yml
```

> GitHub hides dot-folders by default. Use the command-line method below,
> or drag the entire project folder into GitHub's web uploader — it handles
> hidden folders automatically.

---

## What each file does

| File | Purpose |
|------|---------|
| `index.html` | App shell — PWA meta tags, all sections, modal HTML |
| `styles.css` | All styles — dark/light theme, modal, animations, layout |
| `script.js` | App logic — SAPTNetwork, Demo Mode, charts, navigation |
| `chart.umd.min.js` | Chart.js — locally bundled, no CDN required |
| `sapt-logo.png` | App icon and brand logo |
| `manifest.json` | PWA manifest — name, icons, theme, start URL |
| `sw.js` | Service worker — offline caching (cache: sapt-v3) |
| `offline.html` | Fallback page shown when an uncached route is requested offline |
| `fonts/inter.css` | Inter @font-face declarations (corrected relative paths) |
| `fonts/inter-0..6.woff2` | Inter font subsets (latin + extended scripts) |
| `.github/workflows/deploy.yml` | GitHub Actions — auto-deploys on every push to main |

---

## How to upload

### Option A — Drag and drop (no terminal needed)

1. Create a new **public** repository on github.com.
2. Click **uploading an existing file** on the empty repo page.
3. Drag the entire contents of the `engineering website` folder into the upload box.
4. Commit the files.
5. Go to **Settings → Pages → Source → GitHub Actions** and click Save.
6. The workflow runs automatically. Your live URL appears under Settings → Pages.

### Option B — Git command line

```bash
cd "C:\Users\shaun\OneDrive\Desktop\engineering website"
git init
git add .
git commit -m "SAPT Analytics PWA — initial deploy"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

Then enable Pages: **Settings → Pages → Source → GitHub Actions**.

---

## Live URL after deploy

```
https://YOUR_USERNAME.github.io/YOUR_REPO/
```

All asset paths in this project are relative, so the app works correctly at
any GitHub Pages URL without any code changes — including if you rename the repo.
