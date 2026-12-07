/**
 * Structured-output contracts for every model call.
 *
 * The models are never asked for prose that we then parse. Each call is bound
 * to one of these schemas, so a malformed judgement is a validation error at
 * the boundary rather than a corrupt decision thirty lines later.
 *
 * Note the absence of length caps on free text. An earlier version capped them
 * and a 232-character answer to a 200-character field failed validation
 * outright, taking the venue with it. A generation-time constraint a model
 * cannot see is not a constraint; it is a landmine.
 */
import { z } from 'zod';

const unit = z.number().min(0).max(1);

/** Picks the best framing from a sweep and scores every candidate. */
export const framingSelectionSchema = z.object({
  candidates: z
    .array(
      z.object({
        index: z.number().int().describe('Zero-based index of the candidate image'),
        entranceVisible: z.boolean(),
        score: unit.describe('How well this frames the named venue entrance'),
        verdict: z.string().describe('One short sentence.'),
      }),
    )
    .describe('One entry per supplied candidate, in the order supplied'),
  bestIndex: z
    .number()
    .int()
    .describe('Index of the best candidate, or -1 if none frames the venue'),
  /** Lets the capture stage nudge the camera instead of discarding the panorama. */
  headingCorrectionDeg: z
    .number()
    .min(-90)
    .max(90)
    .describe('Degrees to rotate the best candidate to centre the entrance. 0 if centred.'),
});

export const frontageAssessmentSchema = z.object({
  isStorefront: z.boolean(),
  entranceVisible: z.boolean(),
  groundSpaceAvailable: z.boolean().describe('Clear, level pavement beside the entrance'),
  alreadyPlanted: z.boolean().describe('Substantial existing planters or greenery already present'),
  obstructions: z.array(z.string()).describe('Things a planter must not cover. At most six.'),
  suitability: unit,
  decision: z.enum(['accept', 'reject']),
  reason: z.string(),
});

export const qualityVerdictSchema = z.object({
  productFidelity: unit.describe('Does the rendered planter match the reference product?'),
  placement: unit.describe("Is it outside this venue's own entrance, and clear of the doorway?"),
  scalePlausibility: unit.describe('Is it a believable real-world size for this frontage?'),
  grounding: unit.describe('Does it sit on the ground with a correct contact shadow?'),
  lightingConsistency: unit.describe('Do light direction, colour and softness match the scene?'),
  sceneIntegrity: unit.describe('Is the building and everything else identical to the original?'),
  blockingDefects: z.array(z.string()).describe('Faults that alone disqualify the image'),
  overall: unit,
  decision: z.enum(['accept', 'reject']),
  reason: z.string(),
});

export const placementAuditSchema = z.object({
  problems: z
    .array(z.string())
    .describe('Each physical fault found, one short sentence each. Empty when there are none.'),
  pass: z.boolean(),
  summary: z
    .string()
    .describe('At most six plain words for the owner of the app, e.g. "Planters float above the pavement".'),
});

export const exteriorPhotoPickSchema = z.object({
  bestIndex: z.number().int().describe('Index of the best exterior frontage photo, -1 if none'),
  reason: z.string().describe('One short sentence.'),
});
