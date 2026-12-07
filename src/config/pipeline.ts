/**
 * Every tunable in one place: models, thresholds, search geography, cost ceilings.
 *
 * These are the numbers an operator would adjust. They are deliberately not
 * scattered through the stage code — the accept/reject bar for the whole system
 * is readable in a single screen.
 */

export const MODELS = {
  /** Vision judgement: framing choice, frontage assessment, scene analysis, QC. */
  vision: 'anthropic/claude-sonnet-5',
  /** Cheap triage where a full reasoning pass is not warranted. */
  triage: 'anthropic/claude-haiku-5.5',
  /** Reference-conditioned image editing. Must accept multiple input images. */
  image: 'google/gemini-3-pro-image',
} as const;

export const DISCOVERY = {
  /**
   * Search cells across inner London. Discovery samples from these rather than
   * one city-wide query, because a single `searchText` call returns the same
   * twenty high-ranking venues every time — which is curation by another name.
   */
  cells: [
    { name: 'Soho', lat: 51.5138, lng: -0.1361 },
    { name: 'Shoreditch', lat: 51.5265, lng: -0.0784 },
    { name: 'Marylebone', lat: 51.5186, lng: -0.1527 },
    { name: 'Clerkenwell', lat: 51.5225, lng: -0.1050 },
    { name: 'Bermondsey', lat: 51.4983, lng: -0.0800 },
    { name: 'Islington', lat: 51.5362, lng: -0.1033 },
    { name: 'Notting Hill', lat: 51.5126, lng: -0.2050 },
    { name: 'Hackney', lat: 51.5450, lng: -0.0553 },
    { name: 'Peckham', lat: 51.4739, lng: -0.0690 },
    { name: 'Fitzrovia', lat: 51.5190, lng: -0.1370 },
  ],
  /** Metres. Keeps each query tight enough to surface genuinely local venues. */
  cellRadiusM: 700,
  queries: [
    'independent cafe',
    'independent restaurant',
    'hair salon',
    'beauty salon',
  ],
  resultsPerQuery: 12,
  /** Venues outside this radius of Charing Cross are not London for our purposes. */
  londonCentre: { lat: 51.5074, lng: -0.1278 },
  londonRadiusM: 14_000,
} as const;

export const SCREENING = {
  /** Google place types we will prospect. */
  eligibleTypes: new Set([
    'cafe', 'coffee_shop', 'bakery', 'restaurant', 'brunch_restaurant',
    'breakfast_restaurant', 'italian_restaurant', 'french_restaurant',
    'pizza_restaurant', 'sandwich_shop', 'tea_house', 'wine_bar', 'bar',
    'bistro', 'brasserie', 'hair_salon', 'beauty_salon', 'barber_shop',
    'nail_salon', 'spa', 'florist', 'book_store', 'gift_shop',
  ]),
  /** Types that are structurally wrong for pavement planters. */
  excludedTypes: new Set([
    'shopping_mall', 'department_store', 'supermarket', 'gas_station',
    'airport', 'train_station', 'subway_station', 'parking', 'lodging',
    'hotel', 'stadium', 'hospital',
  ]),
  /**
   * Known multiples. A chain's frontage is decided centrally, so the client's
   * per-site pitch does not land. Lower-cased substring match on the venue name.
   */
  chainMarkers: [
    'starbucks', 'costa', 'pret a manger', 'caffe nero', 'cafe nero', 'greggs',
    'mcdonald', 'kfc', 'burger king', 'subway', 'nando', 'wagamama', 'pizza express',
    'pizza hut', 'domino', 'itsu', 'leon', 'wasabi', 'eat.', 'paul ', 'gail',
    'franco manca', 'honest burgers', 'byron', 'five guys', 'shake shack',
    'joe & the juice', 'joe and the juice', 'black sheep coffee', 'grind',
    'toni & guy', 'toni and guy', 'supercuts', 'regis', 'blow ltd', 'the body shop',
    'wetherspoon', 'all bar one', 'slug and lettuce', 'bill’s', 'cote',
    'zizzi', 'ask italian', 'carluccio', 'prezzo', 'tortilla', 'chopstix',
  ],
  /** A venue appearing this many times across discovery is treated as a multiple. */
  duplicateNameThreshold: 3,
  /** Too few reviews usually means a stale or mis-pinned listing. */
  minReviewCount: 15,
} as const;

export const CAPTURE = {
  /** Street View Static caps free-tier renders at this edge length. */
  tilePx: 640,
  /** A panorama further than this from the venue is almost certainly the wrong building. */
  maxPanoDistanceM: 55,
  /** Closer than this and the camera sees through the window instead of the shopfront. */
  minPanoDistanceM: 7,
  /** Degrees either side of the computed bearing to probe during the sweep. */
  sweepOffsets: [-34, 0, 34],
  /**
   * Wide enough to catch the fascia and house number either side of the door.
   * A tight field of view from a camera parked two metres away frames the inside
   * of the shop window rather than the shopfront.
   */
  sweepFov: 90,
  sweepPitch: 4,
  /** If the first sweep fails, step back along the street and try again. */
  retreatMetres: 12,
  /** Composition of the final high-resolution render. */
  render: {
    width: 1440,
    height: 960,
    /**
     * Metres of street frontage the frame should span. Holding this constant
     * rather than the field of view is what keeps pixels-per-metre comparable
     * between a narrow lane and a dual carriageway — a fixed 78 degrees puts a
     * shopfront across a wide road at a third of the scale of one across an
     * alley, and a product rendered that small is one the model will not draw.
     */
    targetFrontageM: 10,
    /** Bounds on the derived field of view, in degrees. */
    fovRange: { min: 42, max: 84 },
  },
  /**
   * Google Business photos tried as fallback before giving up on a venue.
   * Exterior shots are rarely first in a listing — food and interiors usually
   * are — so a shallow look loses venues that do have a usable frontage photo.
   */
  maxPlacePhotos: 5,
} as const;

export const THRESHOLDS = {
  /** Minimum vision score for a framing to be considered usable. */
  framing: 0.5,
  /** Minimum suitability for a venue to be worth compositing. */
  suitability: 0.55,
  /**
   * Scene-change bounds, measured against the original photograph.
   *
   * These are verification, not repair. A legitimate planter insertion moves a
   * modest share of the frame, almost all of it on the ground. A model that
   * regenerated the scene instead of editing it moves most of the frame, and a
   * model that rewrote the building moves the band above the ground plane.
   */
  sceneChange: {
    /** Above this the output is a new photograph, not an edit of ours. */
    maxTotal: 0.4,
    /** Fascia, signage, glazing and sky. A planter cannot reach up here. */
    maxUpper: 0.12,
    /** Below this nothing was actually added. */
    minLower: 0.02,
  },
  /** Minimum overall QC score for a composite to be shown to a venue owner. */
  quality: 0.66,
  /** Any individual QC dimension below this is a hard fail regardless of the mean. */
  qualityFloor: 0.5,
} as const;

export const LIMITS = {
  /** Target number of fully composited venues per run. */
  targetVenues: 3,
  /**
   * Stop evaluating candidates after this many, successful or not.
   *
   * Sized from observed yield rather than guessed: roughly half of screened
   * venues are rejected at qualification because a London frontage is usually
   * already occupied by licensed seating, and a further fifth yield no usable
   * frontage image at all. Twenty candidates is what it takes to deliver three.
   */
  maxCandidatesExamined: 20,
  /** Generation retries per venue before abandoning it. */
  maxCompositeAttempts: 2,
  /**
   * Wall-clock budget for one run, in milliseconds.
   *
   * A Vercel function is capped at 300 s, and a venue costs 2–3 minutes of
   * mostly-waiting on upstream models. Rather than letting the platform kill
   * the request mid-generation and strand the client on a truncated stream,
   * the orchestrator stops starting new venues once the remaining budget can
   * no longer hold one, and finishes cleanly with whatever it has.
   */
  runBudgetMs: 280_000,
  /** Conservative estimate of how long one venue takes, used to decide whether to start another. */
  venueBudgetMs: 95_000,
  /** Parallelism against each upstream. */
  concurrency: { places: 4, streetView: 6, vision: 3 },
} as const;

