/**
 * Product compositing.
 *
 * The model is given the frontage, the client's product photograph, and a
 * short brief. It decides where the planters stand and how large they are.
 *
 * That division of labour is deliberate, and it replaced the opposite. The
 * first version of this system measured the scene with a vision model, derived
 * pixels-per-metre from a door's bounding box, computed exact pixel geometry
 * for each planter, and then clamped the generated image back to the regions
 * it had authorised. Every one of those steps added error to an estimate the
 * image model makes better unaided: it already understands the ground plane,
 * perspective, lighting and plausible object size. Forcing it onto a computed
 * coordinate produced undersized planters in the wrong place, and the clamp
 * that followed introduced its own seam and tone artefacts — the composite
 * looked pasted on precisely because it had been pasted on.
 *
 * What code still owns is everything around the generation: which venue, which
 * photograph, which product, and whether the result is admissible. Scene
 * preservation is now verified rather than enforced (see `measureSceneChange`),
 * because a failed generation should be rejected, not repaired.
 */
import { generateText } from 'ai';
import { MODELS } from '@/config/pipeline';
import type { Product, SceneChange } from '@/domain/types';
import { conformTo, measureSceneChange, type Dimensions } from '@/services/imaging';

export interface CompositeInput {
  readonly frontage: Uint8Array;
  readonly productReference: Uint8Array;
  readonly product: Product;
  readonly venueName: string;
  readonly size: Dimensions;
  /** Feedback from a failed attempt, folded into the next brief. */
  readonly priorFailure?: string;
}

export interface CompositeOutput {
  readonly image: Uint8Array;
  readonly change: SceneChange;
}

/**
 * Aspect ratios the image model will honour. Without an explicit request it
 * returns a square, silently re-cropping the frontage — which both ruins the
 * framing and makes any comparison against the original meaningless.
 */
const SUPPORTED_RATIOS: ReadonlyArray<readonly [string, number]> = [
  ['1:1', 1], ['4:5', 0.8], ['5:4', 1.25], ['3:4', 0.75], ['4:3', 4 / 3],
  ['2:3', 2 / 3], ['3:2', 1.5], ['9:16', 0.5625], ['16:9', 16 / 9], ['21:9', 21 / 9],
];

function nearestAspectRatio(size: Dimensions): string {
  const target = size.width / size.height;
  return SUPPORTED_RATIOS.reduce((best, candidate) =>
    Math.abs(candidate[1] - target) < Math.abs(best[1] - target) ? candidate : best,
  )[0];
}

/**
 * Writes the brief.
 *
 * Short on instruction, specific on the two things the model cannot infer: the
 * identity of the product, and which shopfront in the terrace is the client's.
 * Everything else — placement, scale, perspective, shadow — is left to the
 * model, which is better at it than a derived coordinate was.
 */
export function buildBrief(input: CompositeInput): string {
  const { product, venueName } = input;
  const retry = input.priorFailure
    ? `\nA previous attempt was rejected for: ${input.priorFailure}. Fix that specifically.\n`
    : '';

  return `IMAGE 1 is a photograph of ${venueName}, a real shopfront in London.
IMAGE 2 is a planter the client sells.

Place one or two of the IMAGE 2 planter on the pavement outside ${venueName}'s own entrance, wherever
a designer would actually stand them for kerb appeal. Judge the position, the size and the shadow
yourself from the photograph.

THE PRODUCT
${product.visualSignature}. Its form is ${product.form}. Reproduce the planter in IMAGE 2 exactly:
same silhouette, same material and finish, same planting. Do not restyle it, do not invent ornament
it does not have, and do not substitute different plants.

SCALE — THE EASIEST THING TO GET WRONG
Work the size out from the photograph itself. A planter of this kind is waist-to-chest height on an
adult, so measure it against what you can actually see: the entrance door, the pavement slabs, the
window sill, the kerb, and anyone standing in the frame.

The top of the planting must finish well below the head of the entrance door. Never level with it,
never above it, and nowhere near the fascia, the signage or the heads of the windows. Keep the
width honest too — the planter occupies a short stretch of pavement beside the door, and must never
span a whole window bay or stretch across the shopfront. Every planter must sit entirely inside the
frame, not clipped by the top or the side edges.

Oversizing is the commonest failure in this task. A planter as tall as the entrance, or one that
dwarfs the door it stands beside, stops reading as a product a business could buy and becomes a
stage prop — and the mockup is thrown away. Judge the size against the door and the pavement slabs
you can actually see, and if you are unsure, err slightly small: an under-scaled planter is still
believable, an over-scaled one never is.

WHERE IT GOES
Beside the entrance, not across it — someone must be able to walk straight out of the door. Flanking
the doorway reads best where the pavement allows it. Stand it on clear, level ground, in front of the
scene and fully visible, never tucked behind a parked car, a tree or a pedestrian, and never on the
carriageway. A terrace photograph contains several shopfronts: the planters belong to ${venueName},
not to the unit next door.

LEAVE THE PHOTOGRAPH ALONE
The building, brickwork, paint, fascia, signage, lettering, windows, glazing reflections, door,
pavement, kerb, road markings, street furniture, bins, bicycles, vehicles, people, sky and weather
must come through unchanged. Do not relight, recolour, sharpen, crop or straighten the photograph,
do not remove or move anything, and add nothing but the planters. Draw no labels, arrows, dimensions
or annotations of any kind.
${retry}
Return the edited photograph at ${input.size.width}x${input.size.height}, same framing, same crop.`;
}

/** One generation pass, then the admissibility measurement. Never a repair. */
export async function composite(input: CompositeInput): Promise<CompositeOutput> {
  const result = await generateText({
    model: MODELS.image,
    providerOptions: {
      google: { imageConfig: { aspectRatio: nearestAspectRatio(input.size) } },
    },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: buildBrief(input) },
          { type: 'image', image: input.frontage, mediaType: 'image/jpeg' },
          { type: 'image', image: input.productReference, mediaType: 'image/jpeg' },
        ],
      },
    ],
    maxRetries: 1,
  });

  const file = result.files?.find((candidate) => candidate.mediaType?.startsWith('image/'));
  if (!file) throw new Error('Image model returned no image');

  const image = await conformTo(new Uint8Array(file.uint8Array), input.size);
  return { image, change: await measureSceneChange(input.frontage, image) };
}
