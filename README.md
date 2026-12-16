# PentaRx — Real-Time AI Flock Video Health Scanner

**TCC Hackathon 2026 Entry** (*Theme: "Solve Local Problems with Global Solutions"*)

- **Live Deployed App:** [https://penta-rx.vercel.app](https://penta-rx.vercel.app)
- **Repository:** [https://github.com/Doniblaze/pentaRx](https://github.com/Doniblaze/pentaRx)

## Team

- **Donald Bassey** ([@Doniblaze](https://github.com/Doniblaze)) — Solo Builder

---

## The Local Problem & Global Solution

Across **Calabar, Cross River State, and Nigeria**, smallholder and backyard poultry farmers face devastating flock losses when infectious or physical conditions start in one or two chickens and spread across the pen before anyone notices. Inside an active coop of moving birds, early visible warning signs—facial swelling, eye or nasal discharge, discolored comb/wattles, drooping wings, hunched posture, ruffled feathers, or leg swelling—are easy to miss, and immediate on-site poultry veterinary visits are often scarce or expensive. Even when a farmer spots something unusual, re-locating that exact hen among dozens of look-alike birds is difficult.

**PentaRx** turns any smartphone into an offline-capable flock video scanner:
1. **Scan like a video:** Open the phone’s rear camera, tap **Scan flock**, and pan slowly across the pen (or upload a recorded flock video or photo).
2. **Automatic on-device bird capture:** An in-browser AI detector tracks each chicken in real time, automatically snaps and upgrades the sharpest close-up crop of every bird it sees, and saves the wider pen frame showing where that bird stood—without ever uploading raw video.
3. **Per-bird observations & pen locator:** PentaRx screens all captured birds for visible warning signs, summarizes findings across the flock, and highlights each chicken’s exact position in the pen (**Locate in pen**) alongside its close-up photo so the farmer can find the bird immediately, isolate it if needed, and share the photo with a poultry vet.

> **Veterinary safety note:** Visual checks cannot establish that a bird is healthy or diagnose a disease. Contact a poultry vet promptly if any bird seems sick, even if no obvious warning signs are reported. See [USDA’s guide to spotting illness in poultry](https://www.aphis.usda.gov/livestock-poultry-disease/avian/defend-the-flock/how-to-spot-sickness).

---

## Features Built During the Sprint (Dec 14–16, 2026)

- **Rear-Camera Live Video Flock Scanner (`src/camera.ts`, `src/App.tsx`):** Defaults to the phone’s rear (`environment`) camera with front/back camera switching, native mobile video capture fallback, and video/photo upload support.
- **On-Device Multi-Bird Detection & Motion Tracking (`src/detect.worker.ts`, `src/flock.ts`, `src/scan.ts`):** Runs MediaPipe `EfficientDet-Lite2` inside a Web Worker to detect birds frame-by-frame on the device, tracks individuals across motion (`FlockTracker`), scores sharpness/framing quality, and stores up to 50 unique bird crops + wide locator scenes per scan pass.
- **Interactive Chicken Locator (`src/App.tsx`, `src/styles.css`):** Spotlights the selected bird’s bounding box and position label (e.g., `Bird #3 · Lower left · 00:06`) inside the wider pen view, with clickable markers for neighboring birds in the same frame, a picture-in-picture close-up inset, a **Close-up** toggle, and a color-coded filmstrip.
- **Concurrent Multi-Bird Health Screening & Summary (`src/Insights.tsx`, `src/screening.ts`, `api/check.ts`):** Screens all captured birds with bounded concurrency, prioritizes birds showing warning signs at the top, and enforces a strict allowlist of visible observation codes so unverified free-form diagnoses or treatment claims are never shown.
- **Secure, Low-Bandwidth Offline PWA (`sw.js`, `vite.config.ts`, `tests/`):** Installable mobile Progressive Web App with asset-hashed service worker caching, EXIF/location stripping via canvas re-encoding, strict JPEG byte validation, and 20 automated Vitest unit tests covering camera streams, flock tracking, and API security.

---

## AI Tools Used (Hackathon Disclosure)

### Runtime AI inside PentaRx
- **Google MediaPipe Tasks Vision (`@mediapipe/tasks-vision` + `EfficientDet-Lite2` TFLite):** Runs locally in a browser Web Worker (`src/detect.worker.ts`) for real-time bird detection on live camera and video frames without internet or API cost.
- **OpenRouter Multimodal Vision API (`openai/gpt-4.1-mini` by default, configurable via `OPENROUTER_MODEL`):** Invoked by the serverless backend (`api/check.ts`) using strict JSON Schema structured outputs to inspect each cropped chicken photo for visible warning signs.

### Development AI tools used during building
- **Google Antigravity (Gemini) & AI coding assistants:** Used during the sprint for wiring the multi-bird video scan UI and locator overlay, TypeScript type-checking, writing unit tests, and structuring documentation.
- **Built-in ImageGen tool:** Used to generate the idle-screen editorial hen framing illustration (`public/framing.webp`; full prompt documented below).

---

## Run Locally

Use Node.js 22 or newer and npm. From the project directory in PowerShell, run:

```powershell
npm ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Set `OPENROUTER_API_KEY` in `.env.local` using an [OpenRouter API key](https://openrouter.ai/keys). Keep this file private. Start or restart the server with `npm run dev` and open [http://localhost:5173/](http://localhost:5173/).

Live bird detection and capture work offline without an API key. With a key, `/api/check` sends each captured bird JPEG to [GPT-4.1 mini](https://openrouter.ai/openai/gpt-4.1-mini) via OpenRouter. To change models, set `OPENROUTER_MODEL` to any model supporting both [image inputs](https://openrouter.ai/docs/guides/overview/multimodal/image-understanding) and [structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs).

## Deploy & Install on a Phone

Deploy the project root to **Vercel** with the **Vite** preset and set `OPENROUTER_API_KEY` (and optional `OPENROUTER_MODEL`) in Vercel Environment Variables. The app uses both the built Vite frontend and the Node serverless function at `/api/check`. For a public deployment, set a spending cap on your OpenRouter key.

Open the HTTPS address in your phone’s browser and allow camera access ([live camera access](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) requires HTTPS). Tap **Install app** or use **Share → Add to Home Screen** in Safari. After the first online load, the service worker caches the app shell and on-device detector so scanning works even in pens with spotty reception; reconnect to run the cloud health check on captured birds.

## Data Privacy & Testing

The browser resizes each bird crop and strips EXIF/location metadata before submission. Raw video and audio never leave your device, and PentaRx does not persist a server-side photo history. Only captured bird crops are sent to `/api/check` (and OpenRouter’s configured model provider) when checked.

Run automated and production verification checks with:

```powershell
npm test
npm run build
npm run preview
```

<details>
<summary>Framing illustration and generation prompt</summary>

The built-in ImageGen tool produced the illustration in `public/framing.webp` using this prompt.

Use case: illustration-story. A premium bespoke editorial screen print illustration for the idle screen of a camera app for farmers. A wide, full-bleed 3:2 landscape composition (1536x1024). One single beautiful cream white adult hen in full side profile, facing LEFT, standing still in the very center of a quiet grassy farm clearing, both feet planted on the ground. The hen has a neat vermilion red comb and wattle, small amber beak, a warm ivory wing with artisanal graphic feather detailing, a few deep green and dark teal tail feathers, yellow feet. Anatomically correct and proud, elegant recognizable silhouette, graphic not cutesy. Critical scale and layout: the ENTIRE chicken including feet and comb occupies only the middle 47% of canvas height and middle 38% of width, center x=50%, center y=43%, comb at y=19%, feet at y=67%. Lots of breathing room around it. The entire lower quarter is very dark evergreen ground, quiet and mostly empty, only deep leafy silhouettes in the lower corners. Behind the bright hen is an atmospheric, dusky farm scene all in a tonal palette of deep emerald, pine greens, teal and muted jade, layered rolling hills with a few pale thin clouds and a soft hazy pale gold disc of sun over the hills at upper LEFT, a small distant muted dark green wooden barn and a tall slim silo at far right, a simple wooden fence winding from behind along the slope on the left, subtle etched grasses. Backdrop elements stay dim and secondary. Make it feel like an exquisitely crafted modern vintage travel poster with bold flat shapes, lovely subtle ink grain, gouache-textured shadows, organic edges and woodcut highlights. Luminous white bird on rich dark forest green environment, warm but restrained. This is the finished full-bleed artwork only, absolutely NO typography, no symbols, no UI, no border, no viewfinder, no numbers, no cameras, no other hens, no people, not a photo, no gradients to white.

</details>

MIT license. See [LICENSE](LICENSE).
