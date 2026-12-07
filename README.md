
# Frontage AI

Frontage AI finds independent London venues with suitable frontages, captures photographs of their real storefronts, and creates mockups showing the client's planters in place.

It was built for the Innate AI storefront capture and visualisation brief.

- **Live Prototype:** [frontageai.ayushk.blog](https://frontageai.ayushk.blog)
- **[Design](./design.md):** Engineering decisions, quality checks, selected venues, and known limitations.

<p align="center">
  <a href="https://youtu.be/Zi9yZs-uBxc">
    <img src="https://img.youtube.com/vi/Zi9yZs-uBxc/maxresdefault.jpg" width="800" alt="Frontage AI Demo" />
  </a>
</p>

## Overview

```mermaid
flowchart LR
    A[Google Places] --> B[Screen venues]
    B --> C[Capture storefront]
    C --> D[Check suitability]
    D --> E[Choose product]
    E --> F[Generate mockup]
    F --> G[Verify result]
    G --> H[Deliver]
```

The system uses AI for image understanding and generation. Code provides the guardrails. It discovers venues, checks whether their frontage is suitable, selects a product, and decides whether the final image passes review.

The system does not repair failed images. It accepts or rejects them, with one retry where appropriate.

Each delivered result includes the business name, address, postcode, original storefront photo, and planter mockup. It also records the image source, camera headings checked, scores, product choice, and reasons for each accepted or rejected attempt.

The **Rejected** section shows venues that did not pass screening and explains why.

## Setup

```bash
git clone <this-repo>
cd frontage-ai
npm install
cp .env.example .env.local
npm run dev
```

Add the two API keys described under [Configuration](#configuration), then open `http://localhost:3000`.

Choose 1, 2, or 3 venues and click **Find venues**. 

Use Node.js 22 or later. The project was developed on Node.js 24. The `sharp` package needs its install script to run. If npm blocks it, run:

```bash
npm approve-scripts sharp
npm install
```

## Interface

The app is a single-page console.

- **Example:** A before-and-after comparison using a delivered result from ESHK Hair in Shoreditch.

- **Venue count:** Choose 1, 2, or 3 venues per run. The API enforces the same limit.

- **Progress:** Four visible steps show the pipeline's progress: Find venues, Pick good fits, Place planters, and Quality check. These group the six internal stages.

- **Recent results:** The last three delivered results are saved in the current browser using IndexedDB. They are not uploaded to a server.

- **Products:** The client's three original product photographs are shown in the interface.


Each result includes:

- A before-and-after slider using the captured frontage and generated mockup.

- Downloads for the original image, mockup, or a side-by-side comparison. Files include the venue name and address.

- The selected planter and the reason it was chosen.

- The option to choose another planter and generate a new mockup. The new image goes through the same quality checks and retry. It also receives an extra check to confirm that every planter stands on the pavement. If the new image fails, the current result is kept.

- Quality scores, scene-change measurements, camera headings checked, qualification results, image source, and usage restrictions.

The **Rejected** section lists screened-out venues and the reasons for rejection. Click a thumbnail to view the image and its full explanation. Important notices, such as a run reaching its time limit, remain visible.


If the AI Gateway runs out of credits, the current run or planter change stops immediately. The app displays a notice instead of continuing to fail on every remaining venue.

## Configuration

The app uses two server-side credentials. They are read in `src/config/env.ts`, validated when first used, and never sent to the browser.

### Google

Create a project in the [Google Cloud Console](https://console.cloud.google.com/), enable billing, and enable these APIs:

- Places API (New)
- Street View Static API

Create an API key under **Credentials** and restrict it to these two APIs. The key is used by the server, so application restrictions can remain set to **None**.

Add it to `.env.local`:

```bash
GOOGLE_MAPS_API_KEY=your_key
```

### Gateway

Create an API key in [Vercel AI Gateway](https://vercel.com/dashboard) under **AI Gateway → API Keys**. Add a payment method and credits under **AI Gateway → Credits**.

Add it to `.env.local`:

```bash
AI_GATEWAY_API_KEY=your_key
```

The gateway provides access to both the vision and image models. A three-venue run costs approximately $0.30 to $0.60, with most of the cost coming from image generation.

Check the configuration with:

```bash
curl http://localhost:3000/api/health
```

## Deployment

Install and link the Vercel CLI, then add the production environment variables:

```bash
npm install -g vercel
vercel link
vercel env add GOOGLE_MAPS_API_KEY production
vercel env add AI_GATEWAY_API_KEY production
vercel --prod
```

The app uses Node.js route handlers:

- `/api/run` streams progress using Server-Sent Events.
- `/api/regenerate` returns JSON when a user selects a different planter.
- `/api/health` reports configuration status without exposing secrets.

The product photographs in `public/products/` are included in both server functions by `next.config.ts`. A planter change sends the captured frontage back to the server as a JPEG.

### Limits

Vercel functions have a maximum runtime of 300 seconds. A venue takes around two to three minutes, much of which is spent waiting for external models. The run therefore uses a 280-second budget and stops starting new venues when there is not enough time to finish another one.

A deployed run usually delivers one or two venues. Run it again to find more. Locally, the time budget can be increased:

```bash
curl -N -X POST http://localhost:3000/api/run \
  -H 'Content-Type: application/json' \
  -d '{"targetVenues":3,"budgetMs":1500000}'
```

At the 5,000-venues-per-week scale described in the brief, the system should move from one long request to queued venue jobs and background workers. The pipeline stages are already separated so they can be moved into workers.

## Structure

```text
src/
  config/
    env.ts              Server-side secrets and validation
    pipeline.ts         Model IDs, thresholds, search areas, and limits
    catalogue.ts        The client's three products
  domain/
    types.ts            Shared types
    schemas.ts          Zod schemas for model output
  lib/
    geo.ts              Distance, bearing, offsets, and UK postcodes
    http.ts             Retries, timeouts, and concurrency limits
    credits.ts          AI Gateway credit error handling
    history.ts          Browser history using IndexedDB
    download.ts         Before, after, and comparison exports
  services/
    places.ts           Google Places discovery and photos
    streetview.ts       Street View panorama lookup and capture
    panorama.ts         Panorama image processing
    website.ts          Website image fallback
    vision.ts           Structured vision model checks
    imaging.ts          Image processing and scene-change checks
    compositor.ts       Image generation
    product-assets.ts   Client product photographs
  pipeline/
    run.ts              Main pipeline
    regenerate.ts       Planter replacement flow
    events.ts           Progress events
    stages/             Screening, capture, product choice, and rendering
  app/
    api/run/            Main run endpoint
    api/regenerate/     Planter replacement endpoint
    api/health/         Health endpoint
    page.tsx            Main app page
  components/           Interface components
  hooks/
    useRun.ts           Live run state
    useHistory.ts       Recent results
scripts/
  compose-once.mjs      Test image generation and review
  publish-run.mjs       Publish a captured run's results
public/
  products/             Product reference photographs
  catalogue/            Product images for display
  examples/             Homepage example
docs/
  results/              Verified before-and-after images
  brief/                Original brief and references (gitignored)
```

## Rules

The codebase follows five main rules:

1. Configuration and thresholds live in one place.
2. Model output is validated with Zod before the app uses it.
3. Pipeline stages receive input and return output. The orchestrator connects them.
4. Image processing and model judgement stay separate.
5. Verification never edits an image. A failed result is rejected and reported.

## Tuning

Most settings are in `src/config/pipeline.ts`.

| Setting | Default | Purpose |
|---|---:|---|
| `MODELS.image` | `google/gemini-3-pro-image` | Image generation model |
| `MODELS.vision` | `anthropic/claude-sonnet-5` | Framing, suitability, and quality checks |
| `THRESHOLDS.framing` | `0.50` | Minimum confidence that the image shows the venue |
| `THRESHOLDS.suitability` | `0.55` | Minimum frontage suitability score |
| `THRESHOLDS.sceneChange.maxTotal` | `0.40` | Maximum total image change |
| `THRESHOLDS.sceneChange.maxUpper` | `0.12` | Maximum change above the ground area |
| `THRESHOLDS.sceneChange.minLower` | `0.02` | Minimum change in the lower area |
| `THRESHOLDS.quality` | `0.66` | Minimum overall quality score |
| `THRESHOLDS.qualityFloor` | `0.50` | Minimum score for each quality category |
| `LIMITS.maxCandidatesExamined` | `20` | Maximum candidates examined per run |
| `CAPTURE.render` | `1440 × 960` | Output image size |
| `DISCOVERY.cells` | `10 areas` | London search areas |

The image model has the biggest effect on cost and output quality. The configured model can be changed in `MODELS.image`. The design document discusses the available trade-offs. Check current model availability and pricing before changing the production configuration.

### Generation

Use the local script to test a prompt or product without running the full venue pipeline:

```bash
node --experimental-strip-types --import ./scripts/alias-hooks-register.mjs \
  scripts/compose-once.mjs path/to/frontage.jpg noir-cylinder "Venue Name"
```

It uses the same compositor and quality judge as the main pipeline. It prints the scene-change measurement and quality results, then saves the generated image next to the input.

### Calibration

Use `planOnly` to run discovery, capture, suitability checks, and measurements without generating images:

```bash
curl -N -X POST http://localhost:3000/api/run \
  -H 'Content-Type: application/json' \
  -d '{"targetVenues":3,"planOnly":true}'
```

This helps review candidate scores and image measurements before spending credits on generation.

## Results

The latest recorded run discovered 175 candidates, examined 6 in detail, and delivered 3 mockups in 277 seconds for approximately $0.61. All three passed on the first generation attempt.

### Venues

| Venue | Address | Image source | Product | Suitability | Quality |
|---|---|---|---|---:|---:|
| Blue Tit Peckham | 26 Peckham Rye, London SE15 4JR | Google Business photo | Noir Cylinder | 0.72 | 0.72 |
| Hershesons Fitzrovia | 29-32 Berners St, London W1T 3LR | Street View | Alabaster Tapered | 0.78 | 0.82 |
| Brother Marcus Soho | 58 Poland St, London W1F 7NR | Google Business photo | Corten Cube | 0.78 | 0.80 |

### Examples

**Blue Tit Peckham**

| Before | After |
|---|---|
| ![Blue Tit Peckham before](docs/results/blue-tit-peckham-before.jpg) | ![Blue Tit Peckham after](docs/results/blue-tit-peckham-after.jpg) |

The pale frontage suited the matte black Noir Cylinder. The scene-change score was 16.2%, with 2.0% change above the ground area.

**Hershesons Fitzrovia**

| Before | After |
|---|---|
| ![Hershesons Fitzrovia before](docs/results/hershesons-fitzrovia-before.jpg) | ![Hershesons Fitzrovia after](docs/results/hershesons-fitzrovia-after.jpg) |

The darker frontage suited the matte white Alabaster Tapered. The scene-change score was 9.5%, with 3.9% change above the ground area.

### Rejections

The same run rejected these venues:

- **KIN Cafe:** Rejected because 17% of the image above the ground area had changed.
- **Agrodolce London:** Rejected because its frontage already had outdoor seating and several large planters.
- **Via Emilia by Food Roots:** Rejected because outdoor seating and an existing planter left no clear space.

The system chooses different London search areas on later runs, so the selected venues may change.

## Limitations

- Chain detection uses business-name rules, not company registry data.

- Suitability scores come from a vision model and a configured threshold. They are not yet calibrated against a large labelled dataset.

- There is no server-side database or job queue. Results are streamed to the browser, and only the last three are saved locally.

- The brief provides product photographs but no product dimensions. Scale is estimated from visible objects such as the doorway and checked by the quality review.

- Image generation is not fully controllable. The system rejects poor results and retries rather than editing them.

- Small text, such as menus and A-boards, may be changed by image generation. The current checks may not detect every change.

- Street View images may be out of date.

- A venue suppression list is not yet implemented. It is needed before contacting venue owners.

## Rights

Street View images, Google Business photos, and venue website images have different usage rules. Public access does not mean an image is free to reuse.

This prototype treats images as internal evaluation material. Source images are held on the server only while a request is running. The last three results are saved in the operator's browser.

The app records image provenance, including source, URL, capture date, attribution, camera position, and usage restriction. This information appears under **Source** in each result.

Downloads are for internal review. Sending a mockup to a venue owner requires checking that the image sources and generated output can be used for that purpose. Review the relevant platform terms and permissions before external use. See the [design document](./design.md) for the full reasoning.
