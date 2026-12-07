# Frontage AI

## Overview

Frontage AI is a prospecting tool for a London supplier of design-led
outdoor planters. 

- It finds independent, street-facing businesses with entrances that could benefit from planters. 

- It then finds a photograph of each business's real frontage and creates a realistic preview using the client's actual products.

The client sells planters or rents them monthly with seasonal
replanting. The goal is to help the client identify suitable businesses
and show each owner what their entrance could look like.

The prototype focuses on two technical problems:

1.  Finding a clear, correctly framed photograph of the real venue entrance.

2.  Adding the client's real planters at a believable scale, with correct perspective, lighting and shadows, while keeping the rest of the scene as unchanged as possible.

> The system must make these decisions automatically. It must not rely on a person choosing the venues, photographs, camera angles or successful outputs.

A rejection is an acceptable outcome. The system is tuned for reliable automated decisions, not for the highest possible hit rate or a flawless image every time.

## Flow

``` mermaid
flowchart TD
    A[Discover London businesses] --> B[Screen candidates]
    B --> C{Candidate passes?}
    C -- No --> X[Record rejection reason]
    C -- Yes --> D[Find storefront photograph]
    D --> E[Check venue identity and framing]
    E --> F{Usable photograph?}
    F -- No --> G[Try another angle or image source]
    G --> D
    F -- Yes --> H[Check frontage suitability]
    H --> I{Suitable entrance?}
    I -- No --> X
    I -- Yes --> J[Select actual client product]
    J --> K[Generate planter mockup]
    K --> L[Run image and visual checks]
    L --> M{Passes every check?}
    M -- No --> N[Retry once with feedback]
    N --> K
    M -- Yes --> O[Show venue and final mockup]
```

The main design principle is **AI for visual understanding and image generation, code for decisions and guardrails**.

- Code handles business discovery, filtering, image-source rules, product
selection, thresholds, retries and result tracking. 

- Vision models assess
photographs. Gemini image generation creates the mockup. Code then
checks whether the result changed too much of the original image. A
separate vision review checks whether the result looks correct.

A failed image is rejected. The system does not try to repair it by
pasting pixels back into place, because that can create visible seams
and unnatural results.

## Architecture

The prototype uses:

| Part | Technology | Purpose |
| :--- | :--- | :--- |
| Application | Next.js 15, TypeScript | User interface and server routes |
| Hosting | Vercel | Deploy the prototype |
| Business Data | Google Places API | Discover real venues |
| Street Imagery | Google Street View Static API | Find real storefront views |
| Image generation | Gemini Image model through vercel AI Gateway |Add the actual planter to the frontage |
| Vision | Claude models | Compare images, qualify venues and review results |
| Image processing | Sharp | Resize, blur and compare images |
| Validation | Zod | Check structured model responses |
| Browser storage | IndexedDB | Keep the last three results after a reload |

- Model names and thresholds are kept in one configuration file so they can be changed without editing the whole pipeline. 

- The current implementation uses `anthropic/claude-sonnet-5` for image judgements,
`anthropic/claude-haiku-5.5` for fallback image triage, and
`google/gemini-3-pro-image` for compositing. Confirm model availability
and exact identifiers in the provider dashboard before deployment.

**Storage:**

The prototype has no database. 

- A run streams progress to the browser using Server-Sent Events. Images are held only for the request and delivered to the browser. 

- The browser keeps the last three results in IndexedDB. This keeps the prototype simple, but it is not the final architecture for high-volume use.

``` mermaid
flowchart LR
    UI[Next.js interface] --> API[Next.js route handlers]
    API --> PL[Google Places]
    API --> SV[Street View]
    API --> V[Vision models]
    API --> G[Gemini image generation]
    API --> SH[Sharp image checks]
    API --> SSE[Server-Sent Events]
    SSE --> UI
    UI --> IDB[IndexedDB: last 3 results]
```

Each pipeline stage receives the previous stage's output and returns a
structured result. The application records accepted venues and rejected
venues with reasons. The interface shows the successful mockups first
and keeps the rejection list available for review.

## Venues

The system must discover roughly three or more suitable venues in
London. It must not start with a fixed list of businesses.

The prototype searches ten inner-London areas: Soho, Shoreditch,
Marylebone, Clerkenwell, Bermondsey, Islington, Notting Hill, Hackney,
Peckham and Fitzrovia. It uses four category searches:

-   Independent cafes
-   Independent restaurants
-   Hair salons
-   Beauty salons

Each area uses a 700 metre location bias. A run samples four areas and
rotates its starting point so repeated runs explore different parts of
London. Results are deduplicated using the Google Place ID.

A single broad search such as "independent cafes in London" can
repeatedly return the same popular venues. Searching across several
areas and categories gives the system a wider candidate pool.

### Screening

The first screening stage uses inexpensive, deterministic checks. It
runs before any photographs are requested.

| Check | Rule | Result |
| :--- | :--- | :--- |
| Location | Within 14 km of Charing Cross | Reject if outside |
| Address | A valid UK postcode can be found | Reject if missing |
| Category | Must match an eligible business type | Reject if not eligible |
| Chain check | Must not match a known chain or repeated name | Reject if likely a chain |
| Reviews | 15 or more reviews | Soft ranking signal |
| Website | Website is available | Soft ranking signal |


Google Places does not provide a reliable independent-business flag. 

The prototype uses two imperfect checks: 

- a list of known London chains and repeated business names found at three or more addresses in the same search. This can produce false positives and false negatives. 

- a production system should use a reliable company or brand database.

Candidates that pass the blocking checks are ranked. Review count,
rating and other available listing signals help decide which venues
should be examined first. These soft signals do not automatically
disqualify a business.

### Suitability

A vision model reviews the actual frontage photograph and decides
whether planters could physically fit near the entrance and improve its
appearance.

The model checks:

-   Is this a real, street-facing business?
-   Is the correct entrance visible?
-   Is there clear, level ground near the entrance?
-   Is the frontage already substantially planted?
-   Is the pavement blocked by licensed seating or other large objects?
-   Could one or two planters stand there without blocking the doorway
    or pedestrian route?

A narrow pavement, handrail, step, drainpipe, utility cabinet, sandwich board or bicycle does not automatically make a venue unsuitable. The key question is whether roughly 600 mm of usable ground remains.

The suitability score ranges from 0 to 1. 

- The acceptance threshold is **0.55**. 
- The model must also return structured fields such as `isStorefront`, `entranceVisible`, `groundSpaceAvailable`, `alreadyPlanted`, `obstructions`, `suitability`, `decision` and `reason`.
- Zod validates the response before the pipeline continues.

A venue is rejected if it is not a street-facing business, the entrance
is not visible, the frontage is already substantially planted, licensed
seating occupies the usable area, or the pavement is too narrow.

## Capture

The system needs a photograph of the actual venue entrance, not a stock
image or a photograph of a similar business.

### Sources

The source order is:

1.  **Google Street View:** First choice because it provides a
    street-level view with camera location and direction data.

2.  **Google Business photos:** Used if Street View cannot show the
    entrance. Up to five photos are checked for a suitable exterior
    view.

3.  **The venue website:** Used as a final fallback. The system checks
    the main page's Open Graph image and exterior-related images.

If none of the sources provides a usable photograph, the venue is
rejected. A clear rejection is better than generating a mockup of the
wrong building.

### Finding the entrance

A Google Places location usually points to the building or property, not
the exact entrance. The Street View camera may also be across the road
or facing the wrong direction.

The system therefore:

1.  Requests Street View metadata for the venue coordinates, using
    outdoor imagery.

2.  Reads the panorama ID, camera coordinates, capture date and
    copyright information.

3.  Calculates the bearing from the camera to the venue.

4.  Rejects panoramas more than **55 metres** from the venue.

5.  If the camera is less than **7 metres** away, it first looks for a
    better camera position along the street. A camera that is too close
    may show the inside of the shop instead of its frontage.

6.  Captures three candidate views at the estimated bearing minus 34
    degrees, the estimated bearing, and the estimated bearing plus 34
    degrees. Each uses a 90-degree field of view and a pitch of +4
    degrees.

7.  Sends the three views to a vision model in one request. The model
    selects the view that best shows the named venue and its entrance,
    and can suggest a small heading correction.

The framing score must be at least **0.50**. The model must identify the
named venue, not merely a plausible shopfront. It should reject a
photograph if the image shows the neighbouring building or the wrong
unit.

The system also checks the Street View copyright line. It accepts
Google's own official coverage for this route and rejects contributor or
indoor virtual-tour imagery. The `source=outdoor` parameter alone is not
enough to guarantee that an image is an outdoor street view.

### Fallback

``` mermaid
flowchart TD
    A[Find nearest Street View panorama] --> B[Check distance and source]
    B --> C[Capture 3 headings]
    C --> D[Vision model selects best view]
    D --> E{Score at least 0.50?}
    E -- Yes --> F[Apply heading correction and render]
    E -- No --> G[Try a different panorama along the street]
    G --> H[Repeat the 3-heading check once]
    H --> I{Usable?}
    I -- Yes --> F
    I -- No --> J[Check up to 5 Google Business photos]
    J --> K{Usable exterior photo?}
    K -- Yes --> L[Use photo with source details]
    K -- No --> M[Check venue website]
    M --> N{Usable exterior photo?}
    N -- Yes --> L
    N -- No --> O[Reject venue and record reason]
```

The system allows a maximum of two Street View attempts before moving to alternative sources. It does not keep trying indefinitely.

**When the nearest imagery faces the wrong way.** A Street View panorama is 360 degrees, so the heading can always be turned towards the venue. The real problem is a camera that sees the frontage from a bad position: too close, at too steep an angle, from the far side of a parked vehicle, or from a spot where the entrance is hidden. In each case the framing check fails to identify the named venue's entrance. The system then tries a second panorama further along the street. If that also fails, it moves to Google Business photos and then the venue's website. If none of these shows the entrance, the venue is rejected rather than rendered on the wrong doorway.

### Framing and Resolution

The Street View Static API has a standard image-size limit of 640 by 640
pixels. The prototype uses six narrower views around the selected camera
direction to create a larger 1440 by 960 frame. It maps pixels from the
source views into the output frame rather than simply enlarging a
low-resolution image.

The final field of view depends on the camera-to-venue distance. The
target is to show around 10 metres of frontage:

`FOV = 2 × atan(10 / (2 × distance))`

The result is limited to a range of 42 to 84 degrees. This keeps the
venue at a useful size across different street widths. If the source
panorama does not contain enough detail, the system cannot create
genuine detail by upscaling it. The final quality checks must reject a
result that is too small or unclear.

The system records the source, source URL or panorama ID, capture date,
camera position, heading, pitch, field of view and copyright line with
each image.

## Rights

### Position

Prospecting from public street imagery is lawful in principle in the UK,
but the source photographs are not ours to reuse commercially. The
prototype therefore treats every captured image as internal evaluation
material and sends nothing to a venue owner.

Before any mockup reaches an owner, three things must hold:

1.  We have the right to use the source image.
2.  The mockup is clearly labelled as an illustration.
3.  The outreach complies with PECR and UK GDPR.

### The building

Section 62 of the Copyright, Designs and Patents Act 1988 allows
buildings, and sculptures or works of artistic craftsmanship permanently
in a public place, to be photographed, and those photographs to be
shared, without infringing copyright in the work. There is no general
UK privacy or image right over a business frontage seen from the street.

The exception does not cover two-dimensional works, such as murals,
posters or graphic signage in a window. These appear only incidentally
in a frontage photograph, and the generation brief forbids altering
them.

### The photograph

The photograph carries its own copyright, separate from the building.

-   **Street View:** Belongs to Google. The Google Maps Platform terms
    forbid storing or redistributing imagery outside Google's services
    and creating content based on it, and they require attribution to
    stay visible. A Street View-based mockup sent to an owner is very
    likely outside that licence.

-   **Google Business photos:** Usually belong to whoever uploaded them.
    API access does not grant a right to reuse them in marketing.

-   **Venue websites:** Belong to the venue or its photographer. A
    public website does not grant permission to reuse its images.

Street View-derived mockups must therefore never be sent. In production,
outreach images would come from sources we hold the rights to: our own
street-level photography (allowed for the building under s.62, and the
copyright is ours), a licensed imagery provider, or the owner's own
photograph used with their permission. The system records provenance
for every image (source, URL or panorama ID, capture date, attribution
and usage restriction), so this rule can be enforced in code rather
than by hand.

### People and vehicles

Identifiable faces and number plates are personal data under UK GDPR
when processed for business purposes. Google blurs them in Street View,
but Business and website photos are often unblurred. In production,
images with identifiable people would be blurred or rejected. The
prototype does not retain source images on the server.

### Outreach

-   **Limited companies and LLPs** are corporate subscribers under PECR.
    They can be emailed without prior consent, provided the sender is
    identified and every message has a simple opt-out.

-   **Sole traders and ordinary partnerships**, which many independent
    salons and cafes are, are treated as individuals. Marketing email to
    them needs prior consent, so they would be contacted by post or in
    person instead.

-   **Suppression:** A suppression list keyed by Google Place ID is
    checked before every run, so a venue that opts out is never
    processed again.

Since the Data (Use and Access) Act 2025, PECR fines can reach £17.5
million or 4% of worldwide turnover, the same level as UK GDPR.

### Ethics and honesty

An unsolicited picture of someone's own premises can feel intrusive,
and a convincing AI image can mislead. The ASA applies the CAP Code to
AI-generated images in the same way as any other advertising. The
mockup therefore:

-   Goes only to that venue and is never published.
-   Is labelled "AI-generated illustration, not a photograph of an
    installation".
-   Does not imply that the venue endorses the client or its products.
-   Is not used as a case study without the owner's consent.
-   Is deleted on request, with the venue added to the suppression list.

This position is a reasoned starting point, not legal advice. The
client should confirm it with a solicitor before any outreach begins.

## Products

The final image must use the client's three supplied product
photographs. The model must not invent a generic planter or change the
product's shape, material, finish or main planting.

The supplied images are kept in two forms:

-   Original photographs in `public/catalogue/` for display and reference.

-   Tightly cropped product images in `public/products/` for image generation and quality checks.

The catalogue describes the products as follows:

| Product | Appearance | Required shape |
| :--- | :--- | :--- |
| Noir Cylinder | Matte black fibreglass composite with planting | A true cylinder with straight sides and a constant diameter. No taper, lip, foot or waist. |
| Corten Cube | Weathered Corten steel with planting | Two square-section boxes side by side, one tall and one low. Flat rims. |
| Alabaster Tapered | Matte white powder-coated aluminium with planting | A square-section box that tapers towards the base, with four flat faces and sharp corners. |

The shape description matters. Image models can turn a cylinder into an
urn or a square planter into a round flowerpot unless the intended
geometry is clearly described. The prompt states both what the product
is and what it must not become.

No product dimensions were supplied in the assignment. The prototype
must not invent millimetre measurements and present them as facts.

### Selection

The default product is selected using simple rules:

1.  If the storefront fascia has an average luminance below 95 out of
    255, choose the white Alabaster Tapered planter for contrast.

2.  Otherwise, if the venue is a restaurant or cafe, choose the Corten
    Cube set.

3.  Otherwise, choose the Noir Cylinder.

The selected product and the reason are shown in the interface. The
operator can choose a different product and regenerate the image. A
manual product choice does not bypass quality checks.

## Scale

The image model judges the planter's size from the photograph. It
compares the planter with visible objects such as the entrance door,
pavement slabs, window sill, kerb and people.

The prompt describes the planter as roughly waist-to-chest height on an
adult. The top of the planting should remain well below the top of the
entrance door. It must not reach the fascia or signage. If the model is
unsure, it should make the planter slightly smaller rather than too
large.

A more exact measurement can be made when reliable product dimensions
are available:

1.  Find a reference object on the same ground plane, preferably the
    entrance door. Its real height is well known: a standard UK
    external door leaf is about 2.0 m (1981–2032 mm). Other possible
    references include pavement slabs (commonly 600 mm or 450 mm
    square), brick courses (75 mm each) or an adult (about 1.7 m).

2.  Detect the reference object's pixel bounding box.

3.  Estimate the horizon or vanishing point from the camera data or
    horizontal building lines.

4.  Use single-view geometry to estimate the expected planter size at
    its position.

5.  Compare the generated planter's pixel height with the estimate. A
    difference greater than 25 percent should trigger rejection.

For a vertical reference, the expected planter pixel height can be
estimated as:

`planter_px = reference_px × (planter_real_height / reference_real_height) × ((planter_base_y - horizon_y) / (reference_base_y - horizon_y))`

This method is only a check. It depends on the accuracy of the reference
dimensions, object detection and ground-plane assumption. A sloped
pavement or partly hidden door can make the estimate wrong.

The current prototype does not have real product dimensions, so it uses
visual scale judgement and records this as a limitation. If the client
supplies a product specification sheet, the dimensions can be added to
the catalogue and used for a stronger scale check.

## Composite

Gemini receives three things:

1.  The selected photograph of the actual storefront.

2.  The reference photograph of the selected client product.

3.  A short instruction naming the venue and describing the required product.

The model decides where the planter should stand, its size, perspective
and shadow. The prompt tells it to place one or two planters beside the
venue's own entrance, without blocking the doorway or walking route.

The prompt also makes these rules clear:

-   Reproduce the supplied product's exact shape, material and finish.

-   Keep the planter outside the correct business, not beside a neighbouring shop.

-   Use the door, pavement and people as visual references for scale.

-   Make the planter look grounded, with a believable contact shadow.

-   Keep the building, signage, windows, street furniture, people and sky unchanged.

-   Do not add labels, arrows, dimensions or other annotations.

-   Preserve the original image's aspect ratio to avoid an accidental crop.

The system uses generative image editing rather than calculating every
placement coordinate and pasting a cutout by hand. 

- Earlier tests used estimated pixel coordinates and a pixel-restoration mask. 
- Errors in the measurements led to poor placement, while restoring pixels created
visible seams and sometimes removed parts of a correctly generated planter. 
- The current approach lets the image model handle visual placement, then rejects outputs that do not meet the checks.

``` mermaid
flowchart LR
    A[Original storefront] --> D[Gemini image editing]
    B[Actual product reference] --> D
    C[Venue and placement brief] --> D
    D --> E[Generated mockup]
    E --> F[Automated verification]
    F -->|Pass| G[Deliver result]
    F -->|Fail| H[Retry once with rejection reason]
    H --> D
```

## Verify

A generated image is not accepted just because it looks attractive. It
must pass both image comparison and a vision review.

### Pixel checks

The original and generated images are resized to 480 by 320 pixels and
lightly blurred before comparison. This reduces noise caused by image
encoding and focuses on larger visual changes.

The image is split at 45 percent of its height:

-   The upper area contains the building, windows, signage and sky.
-   The lower area contains the pavement where the planters should
    appear.

The current thresholds are:

| Check | Required result | Reason |
| :--- | :--- | :--- |
| Lower-area change | At least 2% | Confirms that a planter was added |
| Total image change | No more than 40% | Rejects a mostly regenerated scene |
| Upper-area change | No more than 12% | Helps protect the building and surroundings |

These checks are approximate. They are useful for detecting large
changes, but they cannot prove that every detail is unchanged.

### Vision Review

A vision model receives the original storefront, product reference and
generated result. It scores six areas:

1.  **Product fidelity:** Does the planter match the supplied product?

2.  **Placement:** Is it beside the correct entrance and clear of the doorway?

3.  **Scale:** Does it look realistic compared with the door and people?

4.  **Grounding:** Does it touch the ground and have a believable shadow?

5.  **Lighting:** Does its light direction, softness and colour match the scene?

6.  **Scene integrity:** Has the rest of the photograph been preserved?

The model also reports blocking defects. Any one of them rejects the
image on its own:

-   The planter is missing, or is clearly a different product.
-   It stands outside the neighbouring business.
-   It floats, sinks into the pavement or clips through a step.
-   It blocks the doorway or the pedestrian route.
-   It is implausibly sized: taller than the entrance door, or small
    enough to read as a desk pot.
-   It is cut off by the edge of the frame.
-   The building, signage or street has been altered.
-   There is a visible seam, halo or rectangular patch.
-   The image contains labels, arrows or dimensions.

### Rejection

The checks run in this order:

| Gate | Acceptance rule |
| :--- | :--- |
| Planter visible | Lower-area change is at least 2% |
| Scene preserved | Total change is at most 40% |
| Building preserved | Upper-area change is at most 12% |
| Blocking defects | No blocking defects |
| Individual scores | Every dimension is at least 0.50 |
| Model decision | Must not be `reject` |
| Overall score | At least 0.66 |

The quality model is instructed to be strict. A high average score
cannot hide a serious failure in one area.

The system allows **one retry**. It adds the rejection reason to the
next image-generation instruction. If the second attempt fails, the
venue is rejected and the reason is recorded. The system does not repair
or manually edit a failed generation.

**Planter swaps get one extra check.** When an operator picks a
different planter, the new image must pass every gate above and then a
narrow placement audit. A second vision call asks only whether each
planter could physically stand where it is drawn: on the open pavement,
not on a plinth, sill or step edge, not over a basement lightwell or
behind railings, with all bases at one ground level. This was added
after a swap passed the general review with one pair of planters
standing on a window plinth behind a railing. If the swap fails, the
existing result is kept and the operator sees a short reason, such as
*"Rejected: Planters stand on the window plinth."*

Small text is a known weakness. Generative editing can redraw lettering
on menus, signs or sandwich boards. The blurred pixel comparison and
general vision review may not detect every changed character. A future
improvement is to detect text regions with OCR and compare those regions
at full resolution.

## Results

The verified run recorded the following results:

-   175 candidates discovered.
-   6 venues examined in detail.
-   3 mockups delivered.
-   277 seconds for the run.
-   Approximately \$0.61 in model and API cost.
-   All three delivered images passed on the first generation attempt.

| Venue | Address | Postcode | Image source | Product | Suitability | Quality |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Blue Tit Peckham | 26 Peckham Rye, London | SE15 4JR | Google Business photo | Noir Cylinder | 0.72 | 0.72 |
| Hershesons Fitzrovia | 29–32 Berners Street, London | W1T 3LR | Street View | Alabaster Tapered | 0.78 | 0.82 |
| Brother Marcus Soho | 58 Poland Street, London | W1F 7NR | Google Business photo | Corten Cube | 0.78 | 0.80 |

These venues passed the location, address, category and chain checks.
Their photographs were tied to the named businesses, their entrances had
suitable space, and their generated images passed the verification
rules.

The same run rejected these examples:

| Venue | Postcode | Stage | Reason |
| :--- | :--- | :--- | :--- |
| KIN Cafe | W1W 6DT | Verification | 17% of the upper image changed, above the 12% limit |
| Agrodolce London | W1T 4PH | Suitability | Existing planting and licensed outdoor seating |
| Via Emilia by Food Roots, Fitzrovia | W1T 1SH | Suitability | Pavement occupied by seating and an existing planter |

A later run also produced a result for ESHK Hair Shoreditch, 47-49
Charlotte Road, London EC2A 3QT. It was discovered through the same
automated process. A manual switch from the Noir Cylinder to the Corten
Cube also passed verification.

## Cost

The main cost comes from image generation. The system avoids spending
money on venues that are unlikely to qualify.

| Stage | Typical calls |
| :--- | :--- |
| Discovery | 16 Places text searches per run |
| Street View sweep | 3 image requests |
| Framing | 1 vision request comparing 3 images |
| Higher-resolution frame | 6 Street View image requests for the selected view |
| Suitability | 1 vision request |
| Product selection | No model call |
| Generation | 1 or 2 image-generation requests |
| Verification | 1 or 2 vision requests plus local image comparison |
| Product switch | 1 or 2 generations and 1 or 2 vision requests |

The measured run delivered three venues in 277 seconds for approximately
\$0.61. Costs and duration depend on image availability, model pricing,
retries and how many candidates pass the early checks.

The prototype processes venues sequentially and runs within a Vercel
request. It stops cleanly when it reaches its time budget and reports
which candidates were not processed. This is suitable for a small
demonstration, not for processing 5,000 venues each week.

## Operations

The interface streams progress and decisions as the run proceeds. It
shows:

-   Venue name, address and postcode.
-   Original storefront photograph.
-   Final planter mockup.
-   Image source and capture details.
-   Selected product and selection reason.
-   Suitability and quality scores.
-   Rejection reasons for venues that did not pass.

An operator can change the planter on a delivered result. The system
reuses the same storefront image and runs generation and verification
again. The existing accepted result remains visible unless the
replacement also passes.

If the AI Gateway runs out of credits, the system stops the run and
reports the problem. It must not treat a billing error as a failed
image. Results already delivered remain available in the browser.

The interface can export the original image, generated image and
side-by-side comparison. Each export includes the venue name and
address. These exports are for internal review unless the relevant image
rights have been cleared.

## Limits

The prototype has several known limitations:

1.  **Chain detection:** The current rules are heuristics. A business
    database would make this more reliable.

2.  **Suitability scoring:** One vision model makes the decision. A
    labelled evaluation set and model comparison would help calibrate
    the 0.55 threshold.

3.  **Scale:** The product dimensions were not supplied. Scale is judged
    visually, and the reference-object calculation is described but is
    not currently an active rejection gate.

4.  **Image age:** Street View may be old. The capture date is shown,
    but there is no freshness limit yet.

5.  **Image generation:** The model may change small details or produce
    inconsistent placements. The system retries once and then rejects
    the result.

6.  **Small text:** Signage and menu lettering can be redrawn.
    Full-resolution OCR-based comparison is a planned improvement.

7.  **Persistence:** Results are kept in the browser, not in a shared
    server database. They do not follow the operator to another device
    and cannot be shared by link.

8.  **Throughput:** A run is limited by a single serverless request and
    currently processes venues sequentially.
    
9.  **Suppression:** A production system needs a persistent suppression
    list so a venue can be excluded from future runs.

## Scaleup

The brief mentions a potential volume of more than 5,000 venues per
week. The prototype does not need to process that volume, but its stages
should be easy to move into background workers.

For production:

-   Put each venue into a job queue.
-   Run discovery, image capture, qualification, generation and
    verification as separate jobs.
-   Process different venues in parallel with rate limits.
-   Store permitted metadata and generated artefacts in durable storage.
-   Track retries, costs, source restrictions and model versions.
-   Add a suppression list and removal workflow.
-   Add text-region comparison and a product-dimension scale check when
    reliable product specifications are available.
-   Monitor acceptance rate, rejection reasons, cost per accepted venue
    and processing time.

``` mermaid
flowchart TD
    A[Scheduled discovery] --> B[Venue queue]
    B --> C[Screening workers]
    C --> D[Image capture workers]
    D --> E[Suitability workers]
    E --> F[Generation workers]
    F --> G[Verification workers]
    G --> H[Accepted results store]
    G --> I[Rejected results and reasons]
    H --> J[Review dashboard]
    I --> J
```

The current stage functions are separated so they can be moved to
workers without changing the core decision logic.

## Delivery

The submission contains:

-   `design.md`: this technical design.
-   `README.md`: setup instructions, environment variables, model
    configuration, run instructions, deployment link, sample results and
    known limitations.
-   A working application that discovers venues and creates mockups end
    to end.
-   One GitHub repository containing the code and documentation.
-   A deployed link to the prototype.

The prototype must demonstrate at least three venues discovered by the
system itself. For each accepted venue, it should show the business
name, address, postcode, original storefront photograph and final image
using one of the client's actual products.

The key test is not whether the system can make a beautiful planter
image. It is whether it can automatically find the right business,
capture the right entrance, use the real product and reject an image
that is not good enough to show to a venue owner.
