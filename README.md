# PentaRx

PentaRx opens the phone’s rear camera so a farmer can scan the flock like a video. Tap **Scan flock** and pan slowly across the pen—on-device AI detects and tracks each chicken in view, automatically snaps the sharpest close-up of every bird it sees, and records where to find it in the frame. **Upload video / photo** also works with recorded clips or still images.

When you tap **Finish & check**, PentaRx screens each captured bird for visible warning signs (such as facial swelling, ruffled feathers or a drooping wing), summarizes what was noticed across the flock, and highlights each bird’s exact position in the pen alongside its close-up image so you can locate it quickly. Visual checks cannot establish that a bird is healthy or diagnose a disease. Contact a poultry vet promptly if any bird seems sick, even if no obvious signs are reported. See [USDA’s guide to spotting illness in poultry](https://www.aphis.usda.gov/livestock-poultry-disease/avian/defend-the-flock/how-to-spot-sickness).

## Run locally

Use Node.js 22 or newer and npm. From the project directory in PowerShell, run

```powershell
npm ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Set `OPENROUTER_API_KEY` in `.env.local` using an [OpenRouter API key](https://openrouter.ai/keys). Keep this file private. Start or restart the server with `npm run dev` and open [localhost](http://localhost:5173/).

The camera and photo review work without a key. With a key, the server sends the selected JPEG to [GPT-4.1 mini](https://openrouter.ai/openai/gpt-4.1-mini) via OpenRouter. To change it, set `OPENROUTER_MODEL` to a model supporting both [image inputs](https://openrouter.ai/docs/guides/overview/multimodal/image-understanding) and [structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs). An unavailable model or invalid response yields an error.

## Install on a phone

Deploy the project root to Vercel with the Vite preset and set the same server environment variables there. The app needs both the built frontend and the Node function at `/api/check`. A static upload of `dist` alone cannot check photos. For a public deployment, set a spending cap for the key and rate limits or access controls at the host. This project does not include user accounts.

Open the HTTPS address in the phone’s browser and allow camera access. [Live camera access](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) requires a secure context. Tap **Install app** or use **Share → Add to Home Screen** in Safari.

After the first online production load, the service worker caches the interface for offline use. The camera works locally. Keep the page open to retain the selected image while reconnecting. Analysis needs internet access.

## Data and testing

The browser resizes the photo and removes metadata before submission. PentaRx keeps the current photo in memory and does not save a photo history. Only tapping **Check photo** or **Try again** sends an image to the server and, if configured, OpenRouter and its model provider. Their data policies apply. Video and audio are never uploaded.

Run `npm test` for automated checks with controlled camera and AI responses. Run `npm run build` and `npm run preview` to test the production app locally. To verify a live deployment, check a clear photo of a real chicken, an obscured photo and an unrelated image. These software checks do not measure clinical accuracy.

<details>
<summary>Framing illustration and generation prompt</summary>

The built-in ImageGen tool produced the illustration in `public/framing.webp` using this prompt.

Use case: illustration-story. A premium bespoke editorial screen print illustration for the idle screen of a camera app for farmers. A wide, full-bleed 3:2 landscape composition (1536x1024). One single beautiful cream white adult hen in full side profile, facing LEFT, standing still in the very center of a quiet grassy farm clearing, both feet planted on the ground. The hen has a neat vermilion red comb and wattle, small amber beak, a warm ivory wing with artisanal graphic feather detailing, a few deep green and dark teal tail feathers, yellow feet. Anatomically correct and proud, elegant recognizable silhouette, graphic not cutesy. Critical scale and layout: the ENTIRE chicken including feet and comb occupies only the middle 47% of canvas height and middle 38% of width, center x=50%, center y=43%, comb at y=19%, feet at y=67%. Lots of breathing room around it. The entire lower quarter is very dark evergreen ground, quiet and mostly empty, only deep leafy silhouettes in the lower corners. Behind the bright hen is an atmospheric, dusky farm scene all in a tonal palette of deep emerald, pine greens, teal and muted jade, layered rolling hills with a few pale thin clouds and a soft hazy pale gold disc of sun over the hills at upper LEFT, a small distant muted dark green wooden barn and a tall slim silo at far right, a simple wooden fence winding from behind along the slope on the left, subtle etched grasses. Backdrop elements stay dim and secondary. Make it feel like an exquisitely crafted modern vintage travel poster with bold flat shapes, lovely subtle ink grain, gouache-textured shadows, organic edges and woodcut highlights. Luminous white bird on rich dark forest green environment, warm but restrained. This is the finished full-bleed artwork only, absolutely NO typography, no symbols, no UI, no border, no viewfinder, no numbers, no cameras, no other hens, no people, not a photo, no gradients to white.

</details>

MIT license. See [LICENSE](LICENSE).
