/**
 * Every judgement the system makes about pixels.
 *
 * Three calls, each bound to a schema in `domain/schemas.ts`:
 *   selectFraming   — which sweep probe actually shows the venue's door
 *   assessFrontage  — is this frontage worth pitching at all
 *   judgeComposite  — is this generation fit to send to a business owner
 *   auditPlacement  — a second, narrower look at physics, for manual swaps
 *   pickExterior    — fallback triage over Google Business photos
 *
 * The prompts are written as briefs for an assessor, not as requests for
 * opinions: each asks for a decision against a stated bar. Note what is *not*
 * here any more — the system no longer asks a vision model to measure the
 * scene so that code can compute where a planter goes. That measurement was
 * less accurate than the image model's own judgement, and the geometry derived
 * from it made the composites worse.
 */
import { generateObject } from 'ai';
import { z } from 'zod';
import { MODELS } from '@/config/pipeline';
import {
  exteriorPhotoPickSchema,
  framingSelectionSchema,
  frontageAssessmentSchema,
  placementAuditSchema,
  qualityVerdictSchema,
} from '@/domain/schemas';
import type { Product, Venue } from '@/domain/types';

type ImagePart = { type: 'image'; image: Uint8Array; mediaType: string };

const jpeg = (bytes: Uint8Array): ImagePart => ({
  type: 'image',
  image: bytes,
  mediaType: 'image/jpeg',
});

async function ask<T extends z.ZodTypeAny>(args: {
  model: string;
  schema: T;
  system: string;
  content: Array<{ type: 'text'; text: string } | ImagePart>;
}): Promise<z.infer<T>> {
  const { object } = await generateObject({
    model: args.model,
    schema: args.schema,
    system: args.system,
    messages: [{ role: 'user', content: args.content }],
    maxRetries: 2,
  });
  return object;
}

// ── 1. Framing selection ─────────────────────────────────────────────────────

const FRAMING_SYSTEM = `You are a surveyor selecting street-level photographs for an outdoor planter
company's prospecting system. You are shown several photographs taken from one fixed camera position at
different compass headings, all of the same street.

Your job is to identify which heading actually frames the named venue's own entrance.

Judge each candidate on:
- Is the named venue's shopfront present, identifiable by signage, fascia or house number?
- Is its entrance door within the frame and unobstructed by parked vehicles, scaffolding or a bus?
- Is the shopfront viewed near square-on, rather than edge-on at a severe oblique angle?
- Is the pavement in front of the entrance visible down to ground level?

Score 0.0 when the venue is absent or unidentifiable, 0.5 when it is present but poorly framed
(cut off, heavily oblique, or partially occluded), and above 0.8 only when the entrance and the
pavement in front of it are both clearly readable.

Being a plausible shopfront is not enough. If you cannot tie the frontage to the named venue, say so
and score it low. Generating a beautiful image of the wrong building is the worst outcome available
to this system.`;

export async function selectFraming(
  venue: Venue,
  probes: ReadonlyArray<{ bytes: Uint8Array; heading: number }>,
) {
  const content: Array<{ type: 'text'; text: string } | ImagePart> = [
    {
      type: 'text',
      text:
        `Venue: ${venue.name}\nAddress: ${venue.address}\n` +
        `Category: ${venue.primaryType ?? 'unknown'}\n\n` +
        `${probes.length} candidates follow, in order, at compass headings ` +
        `${probes.map((p) => `${Math.round(p.heading)}°`).join(', ')}.`,
    },
  ];
  for (const probe of probes) content.push(jpeg(probe.bytes));

  return ask({
    model: MODELS.vision,
    schema: framingSelectionSchema,
    system: FRAMING_SYSTEM,
    content,
  });
}

// ── 2. Frontage suitability ──────────────────────────────────────────────────

const ASSESSMENT_SYSTEM = `You are qualifying commercial frontages for a company that supplies
design-led outdoor planters to London venues on purchase or monthly rental.

The question is narrow: could a pair of free-standing planters, each about 600 mm square, physically
stand near this entrance without being in anyone's way — and would they visibly improve it?

Calibrate against real London streets, not an idealised one. Narrow pavements, a handrail, a step,
a drainpipe, a utility cabinet, a sandwich board or a parked bicycle are ordinary and do not by
themselves disqualify a frontage. What matters is whether roughly 600 mm of clear, level ground
remains beside or between the doorway and the kerb.

Score:
  0.85-1.00  Bare frontage with clear ground on both sides of the entrance. Nothing to move.
  0.65-0.85  Clear ground on at least one side, or between the door and the kerb. Minor obstacles
             present but a planter sits comfortably beside them.
  0.40-0.65  Tight. One planter might fit, or the ground is partly occupied by removable items.
  0.00-0.40  No usable ground, or the pitch has nowhere to go.

Score at or below 0.40 and reject when:
  - It is not a street-facing commercial frontage, or the entrance is not visible.
  - The photograph was taken from inside the premises. Interior floorboards, dining tables, a
    counter, a ceiling or indoor lighting in the frame mean this is an interior view, however much
    the doorway in it resembles an entrance. There is no pavement here to dress.
  - The frontage is already substantially planted: established planters, topiary, window boxes at
    ground level, a green wall. The client has nothing to sell here.
  - A licensed seating area, permanent furniture or a goods display already occupies the full
    frontage. A planter would have to displace trading space.
  - The pavement is genuinely too narrow to stand anything on without blocking passage, or the
    entrance opens straight onto the carriageway.

Set alreadyPlanted true only for substantial existing greenery, not a single small pot. List in
obstructions the things a planter must not cover or displace.`;

export async function assessFrontage(venue: Venue, image: Uint8Array) {
  return ask({
    model: MODELS.vision,
    schema: frontageAssessmentSchema,
    system: ASSESSMENT_SYSTEM,
    content: [
      { type: 'text', text: `Venue: ${venue.name}\nAddress: ${venue.address}` },
      jpeg(image),
    ],
  });
}

// ── 3. Quality control ────────────────────────────────────────────────────────

const QC_SYSTEM = `You are the final gate before a mockup is sent to a business owner who did not
ask for it. Your bias is to reject.

You are shown three images in this order:
  1. The original frontage photograph.
  2. The client's actual product reference photograph.
  3. The generated composite.

Score each dimension independently:

productFidelity — does the planter in image 3 match image 2? Judge the vessel first: silhouette,
  proportions, material and finish must be the reference product. Judge the planting second and
  more loosely — it is a seasonal mix and will never match leaf for leaf, so the right question is
  whether its character, density and colour family read as the same scheme. A different vessel
  shape, a different finish, invented ornament, or planting from an unrelated palette is a failure.
placement — is the planter outside the named venue's own entrance, standing on the pavement, clear
  of the doorway and the walking line? A terrace photograph holds several shopfronts: a planter
  dressing the unit next door is a mockup of the wrong business and fails here regardless of how
  good it looks. So does one blocking the door, standing in the carriageway, or hidden behind a
  parked car.
scalePlausibility — measured against the entrance door and any people in frame, is this a real
  object's size? The vessel should read as knee-to-hip height on an adult, and the planting on top
  of it must finish below the head of the doorway. A planter as tall as the entrance, one spanning
  a whole window bay or stretching across the shopfront, or one reaching the fascia or signage is a
  failure — as is one small enough to be a desk pot. A planter clipped by the top or side edge of
  the frame is also a failure: it was rendered too large to fit.
grounding — does the base sit on the ground plane with a contact shadow? Floating, sunk into the
  pavement, or clipped through a step is a failure. So is a base resting on a plinth, stall riser or
  window sill, standing over a basement lightwell or behind railings, or sitting at a different
  ground level from the other planters.
lightingConsistency — do the planter's shading, shadow direction, shadow softness and colour
  temperature agree with the rest of the photograph?
sceneIntegrity — compare image 3 against image 1. The building, signage, door, windows, brickwork,
  street furniture, vehicles and people must be identical. Any redrawn, removed or invented element
  is a failure, no matter how small.

blockingDefects is for faults that alone make the image unsendable, and nothing else. Use it for:
the product is absent; it is clearly a different product; it dresses the wrong shopfront; it floats,
sinks or clips through a step; it blocks the doorway or obstructs the pavement; it is taller than
the entrance door or otherwise implausibly large or small; it is cut off by the edge of the frame; the building, signage or street has been altered; there is a visible compositing
seam, halo or rectangular patch; the image carries drawn labels, arrows or dimensions. Do not list
preferences, small deviations in planting or styling, or things you would have done differently —
those belong in the dimension scores and in reason. An empty list is the correct answer for an image
whose only faults are matters of degree.

Set overall as your honest confidence that this image could be sent to the venue owner as an
accurate representation of their own doorway with the client's real product outside it. The bar is
a credible sales mockup, not a flawless photograph: the question is whether the owner would
recognise their frontage and believe the planters were photographed there.`;

export async function judgeComposite(args: {
  original: Uint8Array;
  productReference: Uint8Array;
  composite: Uint8Array;
  product: Product;
  venue: Venue;
}) {
  return ask({
    model: MODELS.vision,
    schema: qualityVerdictSchema,
    system: QC_SYSTEM,
    content: [
      {
        type: 'text',
        text:
          `Venue: ${args.venue.name}, ${args.venue.address}\n` +
          `Product: ${args.product.name} — ${args.product.material}. ` +
          `${args.product.form}`,
      },
      jpeg(args.original),
      jpeg(args.productReference),
      jpeg(args.composite),
    ],
  });
}

// ── 3b. Placement audit ──────────────────────────────────────────────────────
//
// The QC rubric scores six things at once, and a broad rubric lets a confident
// render through when one of its planters is physically impossible (stood on a
// plinth, floating over a lightwell). This asks one narrow question instead. It
// runs on manual swaps, where the user is looking straight at the result.

const AUDIT_SYSTEM = `You inspect a photo edit in which planters were added to a shopfront. You
are shown the original photograph, then the edited one. Ignore styling and taste. Your only question
is whether every added planter could physically stand where it is drawn.

Fail the image if any added planter:
- does not rest on the open pavement in front of the venue: it stands on a plinth, stall riser,
  window sill, ledge or step edge, or hovers above the ground with no contact;
- stands over a basement lightwell, grating, cellar hatch, or behind or through railings;
- has its base at a different ground level from the other planters, or does not recede with the
  same perspective as the pavement it stands on;
- is pressed into or overlaps the glazing, door frame or wall instead of standing in front of it;
- is implausibly sized: the vessel itself (not the planting) reads taller than hip height on an
  adult next to the door, the planting reaches the head of the door, or it is small enough to read
  as a desk pot;
- blocks the door or the walking line.

Look at where each base meets the ground, and compare it with the same spot in the original. If you
are unsure whether a base is on the pavement, fail it.`;

export async function auditPlacement(args: { original: Uint8Array; composite: Uint8Array }) {
  return ask({
    model: MODELS.vision,
    schema: placementAuditSchema,
    system: AUDIT_SYSTEM,
    content: [
      { type: 'text', text: 'Image 1 is the original. Image 2 is the edit.' },
      jpeg(args.original),
      jpeg(args.composite),
    ],
  });
}

// ── 4. Fallback photo triage ─────────────────────────────────────────────────

const EXTERIOR_SYSTEM = `You are picking a usable exterior frontage photograph from a business's
Google listing. Choose the one that shows the building's street-facing entrance from outside, with
the pavement in front of it visible. Reject interiors, food close-ups, menus, logos, night shots
with heavy glare, and any photo where the entrance is not in frame. Return -1 if none qualifies.`;

export async function pickExterior(venue: Venue, photos: readonly Uint8Array[]) {
  const content: Array<{ type: 'text'; text: string } | ImagePart> = [
    { type: 'text', text: `Venue: ${venue.name}, ${venue.address}. ${photos.length} photos follow.` },
  ];
  for (const photo of photos) content.push(jpeg(photo));

  return ask({
    model: MODELS.triage,
    schema: exteriorPhotoPickSchema,
    system: EXTERIOR_SYSTEM,
    content,
  });
}
