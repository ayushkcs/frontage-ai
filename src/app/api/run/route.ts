/**
 * Streams a prospecting run as Server-Sent Events.
 *
 * The run is long and image-heavy, so the client is shown each decision as it
 * is made rather than a spinner followed by three cards. Events are defined in
 * `pipeline/events.ts`; this route is only transport.
 */
import { encodeEvent, type PipelineEvent } from '@/pipeline/events';
import { runPipeline } from '@/pipeline/run';
import { EnvError, env } from '@/config/env';
import { isOutOfCredits } from '@/lib/credits';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

interface RunRequest {
  cellOffset?: number;
  targetVenues?: number;
  /** Calibration mode: measure every candidate but generate nothing. */
  planOnly?: boolean;
  /** Overrides the wall-clock budget. Only useful outside a serverless time limit. */
  budgetMs?: number;
}

export async function POST(request: Request): Promise<Response> {
  try {
    env();
  } catch (error) {
    const message = error instanceof EnvError ? error.message : 'Configuration error';
    return Response.json({ error: message }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as RunRequest;
  const controllerAbort = new AbortController();
  request.signal.addEventListener('abort', () => controllerAbort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const emit = (event: PipelineEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encodeEvent(event));
        } catch {
          closed = true;
        }
      };

      try {
        await runPipeline(emit, {
          cellOffset: body.cellOffset,
          targetVenues: clampTarget(body.targetVenues),
          planOnly: body.planOnly === true,
          budgetMs: typeof body.budgetMs === 'number' ? body.budgetMs : undefined,
          signal: controllerAbort.signal,
        });
      } catch (error) {
        if (isOutOfCredits(error)) {
          emit({ type: 'out-of-credits' });
        } else {
          emit({
            type: 'error',
            message: error instanceof Error ? error.message : 'Pipeline failed',
          });
        }
      } finally {
        closed = true;
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

function clampTarget(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
  return Math.min(3, Math.max(1, Math.round(value)));
}
