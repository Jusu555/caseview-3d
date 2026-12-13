# CaseView 3D

**See a phone case on your iPhone before you buy it.**

CaseView 3D is a website with photoreal, freely rotatable 3D models of the whole iPhone 18 family. Paste a phone-case link from Amazon, Shopee, Lazada, AliExpress, Temu, Tokopedia, eBay, Walmart, Etsy or almost any online shop, or upload a product photo. CaseView reads the listing, analyses the case and fits it onto the 3D phone, so you can turn it to any angle and see exactly how it will look.

## Features

- **Every iPhone 18 model** in 3D, built from real dimensions: iPhone 18 Pro, 18 Pro Max and the foldable iPhone Duo (you can open and close it). iPhone 18, 18e and Air 2 are expected in 2027; they are labelled as such and use estimated dimensions.
- **Every official colour**, with physically based materials: anodised aluminium or titanium, glass, sapphire lenses, and a lit lock screen.
- **Case scanning from a link.** CaseView expands short links, pulls the product data (structured data, embedded store data, Shopee/Lazada APIs, OpenGraph) and picks the best photo of the case back. It cuts the case out of the background, extracts its colours, detects the style (clear, tinted, frosted, solid, printed, leather, rugged, metallic) and features (MagSafe ring, camera lip, kickstand, lanyard holes), and reads which iPhone the listing is for.
- **Realistic fitting.** The case is generated from the phone's own outline: screen lip, camera cutout and lip, button covers, MagSafe ring and kickstand. The product artwork is mapped onto the back.
- **Viewer controls:** rotate to any angle, preset views, case on/off, exploded view, fold (iPhone Duo), auto-rotate and save as image.
- **Fallbacks:** if a store blocks automated access, upload a photo instead. Photos are analysed on the server, or in your browser when no server is reachable.

## Quick start

```bash
npm install
npm run dev          # website on http://localhost:5173 and scanning API on :8787
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server and API server with hot reload |
| `npm run build` | Type-check and build the website to `dist/` |
| `npm start` | Production server: API plus the built site on `$PORT` (default 8787) |
| `npm test` | Unit tests (URL parsing, store adapters, model detection, image analysis, SSRF guard) |

## Deploy

**Full site with link scanning (recommended).** Deploy on any host that runs Docker or Node 22:

- **Render:** New → Blueprint → select this repository. `render.yaml` sets everything up.
- **Docker:** `docker build -t caseview-3d . && docker run -p 8787:8787 caseview-3d`

**Static only.** `npm run build` and host `dist/` anywhere. 3D viewing, demo cases and photo uploads work; pasting links needs the API server. To point a static build at an API on another host, set `VITE_API_BASE=https://your-api.example.com` at build time.

## Architecture

```
src/
  data/phones.ts        iPhone 18 family catalogue (dimensions, cameras, buttons, colours)
  shared/types.ts       Contracts shared by browser and server (PhoneSpec, CaseSpec, …)
  three/                3D engine (react-three-fiber)
    phone/              procedural phone models
    case/               procedural case generator + materials
    scene/              studio lighting, camera rig
    PhoneViewer.tsx     the single component the website uses
  api/                  browser client, demo cases, in-browser photo analysis
  components/, styles/  the website
server/
  index.ts              Express API: /api/scan, /api/scan/stream (SSE), /api/scan/image, /api/image proxy
  adapters/             per-store extractors (Amazon, Shopee, Lazada, AliExpress, Temu, …)
  analysis/             image analysis with sharp (selection, segmentation, palette, style)
  lib/                  URL resolution, short links, SSRF guard, model detection, cache
```

### API

| Endpoint | Description |
| --- | --- |
| `POST /api/scan` `{url, preferredModel?}` | Scan a listing → `CaseSpec` or `ScanError` |
| `GET /api/scan/stream?url=` | Same, as Server-Sent Events with progress stages |
| `POST /api/scan/image` (multipart `image`) | Analyse an uploaded product photo |
| `GET /api/image?url=` | CORS-safe image proxy (SSRF-protected) |
| `GET /api/health` | Health check |

## Notes and limits

- Some stores (Shopee and Amazon in particular) often block automated requests. When that happens the server tries a headless browser if Playwright is installed, and otherwise asks you to upload a photo.
- Dimensions of unreleased models are estimates. Camera and button positions are measured from reference imagery and are accurate to about ±1 mm.
- Not affiliated with Apple Inc. iPhone is a trademark of Apple Inc. Store names are trademarks of their respective owners.

## License

MIT
