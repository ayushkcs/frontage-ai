/** Core domain vocabulary. Every stage speaks in these terms. */

// ── Products ─────────────────────────────────────────────────────────────────

export interface Product {
  readonly id: string;
  readonly name: string;
  readonly material: string;
  readonly referenceImage: string;
  /** The client's original photograph, as supplied in the brief, for display. */
  readonly photo: string;
  /**
   * The vessel's geometric form, stated positively and then negatively.
   * Image models default to a generic tapered flowerpot unless told otherwise,
   * and a wrong silhouette is the commonest way a generation loses fidelity.
   */
  readonly form: string;
  readonly visualSignature: string;
}

// ── Geography ────────────────────────────────────────────────────────────────

export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

// ── Venues ───────────────────────────────────────────────────────────────────

export interface Venue {
  readonly placeId: string;
  readonly name: string;
  readonly address: string;
  readonly postcode: string | null;
  readonly location: LatLng;
  readonly primaryType: string | null;
  readonly types: readonly string[];
  readonly website: string | null;
  readonly rating: number | null;
  readonly reviewCount: number | null;
  readonly photoRefs: readonly string[];
}

/** Outcome of the deterministic, zero-cost Stage 1 filter. */
export interface Screening {
  readonly passed: boolean;
  readonly checks: readonly ScreeningCheck[];
  /** 0–1. Ranks survivors so the expensive stages see the best prospects first. */
  readonly priority: number;
}

export interface ScreeningCheck {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
  /** A soft check records a signal but cannot on its own reject a venue. */
  readonly blocking: boolean;
}

// ── Frontage imagery ─────────────────────────────────────────────────────────

export type ImageSource = 'street-view' | 'place-photo' | 'website';

export interface CapturedImage {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly source: ImageSource;
  readonly provenance: Provenance;
}

/** Everything needed to answer "where did this pixel come from and may we use it?" */
export interface Provenance {
  readonly source: ImageSource;
  readonly capturedAt: string;
  readonly attribution: string;
  readonly panoId?: string;
  readonly panoDate?: string;
  readonly panoLocation?: LatLng;
  readonly camera?: CameraPose;
  readonly sourceUrl?: string;
  readonly licenceNote: string;
}

export interface CameraPose {
  /** Compass degrees, 0 = north, clockwise. */
  readonly heading: number;
  /** Degrees above horizontal. */
  readonly pitch: number;
  /** Horizontal field of view in degrees. */
  readonly fov: number;
}

/** A single candidate framing, scored by the vision model. */
export interface FramingCandidate {
  readonly camera: CameraPose;
  readonly thumbnail: string;
  readonly score: number;
  readonly entranceVisible: boolean;
  readonly verdict: string;
}

// ── Qualification ────────────────────────────────────────────────────────────

export interface FrontageAssessment {
  readonly isStorefront: boolean;
  readonly entranceVisible: boolean;
  readonly groundSpaceAvailable: boolean;
  readonly alreadyPlanted: boolean;
  readonly obstructions: readonly string[];
  readonly suitability: number;
  readonly decision: 'accept' | 'reject';
  readonly reason: string;
}

// ── Generation and verification ──────────────────────────────────────────────

/** How much of the photograph the generator changed, and where. */
export interface SceneChange {
  readonly total: number;
  /** The fascia, signage, glazing and sky — where a planter cannot reach. */
  readonly upper: number;
  /** The ground band, where the product is expected to appear. */
  readonly lower: number;
}

export interface QualityVerdict {
  readonly productFidelity: number;
  readonly placement: number;
  readonly scalePlausibility: number;
  readonly grounding: number;
  readonly lightingConsistency: number;
  readonly sceneIntegrity: number;
  readonly blockingDefects: readonly string[];
  readonly overall: number;
  readonly decision: 'accept' | 'reject';
  readonly reason: string;
}

export interface CompositeAttempt {
  readonly attempt: number;
  readonly productId: string;
  readonly image: string | null;
  readonly change: SceneChange | null;
  readonly quality: QualityVerdict | null;
  readonly accepted: boolean;
  readonly failureReason: string | null;
  /** A few plain words for the UI when rejected. Absent on older saved results. */
  readonly failureSummary?: string;
  readonly durationMs: number;
}

// ── Final result ─────────────────────────────────────────────────────────────

export interface VenueResult {
  readonly venue: Venue;
  readonly screening: Screening;
  readonly frontage: {
    readonly image: string;
    readonly source: ImageSource;
    readonly provenance: Provenance;
    readonly candidates: readonly FramingCandidate[];
    readonly assessment: FrontageAssessment;
  };
  readonly product: { readonly id: string; readonly reason: string };
  readonly attempts: readonly CompositeAttempt[];
  readonly final: {
    readonly image: string;
    readonly productId: string;
    readonly change: SceneChange;
    readonly quality: QualityVerdict;
  };
}

export interface RejectedVenue {
  readonly venue: Pick<Venue, 'placeId' | 'name' | 'address' | 'postcode'>;
  readonly stage: string;
  readonly reason: string;
  readonly evidence?: string;
}
