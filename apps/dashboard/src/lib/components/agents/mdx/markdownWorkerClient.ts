import type { MarkdownBlockPatch } from "@reintersect/agent-markdown-svelte";
import type { MarkdownParseRequest } from "./types";
import { Worker as EffectWorker } from "@effect/platform";
import { BrowserWorker } from "@effect/platform-browser";
import { Effect, Layer, Queue, Stream } from "effect";
import { MarkdownPublication } from "./markdownPublication";

export const MarkdownWorkerLive = Layer.merge(
  BrowserWorker.layerManager,
  Layer.scoped(
    EffectWorker.Spawner,
    Effect.acquireRelease(
      Effect.sync(
        () =>
          new Worker(new URL("./markdownParser.worker.ts", import.meta.url), {
            type: "module",
          }),
      ),
      (worker) => Effect.sync(() => worker.terminate()),
    ).pipe(Effect.map((worker) => () => worker)),
  ),
);

interface RenderMarkdownRequestsOptions {
  readonly requests: Queue.Dequeue<MarkdownParseRequest>;
  readonly baseline: string;
  readonly publishedLength: number;
  readonly publish: (patch: MarkdownBlockPatch) => void;
}

export const renderMarkdownRequests = Effect.fn("agent.markdown.render")(function* (
  options: RenderMarkdownRequestsOptions,
) {
  const manager = yield* EffectWorker.WorkerManager;

  const worker = yield* manager
    .spawn<MarkdownParseRequest, MarkdownBlockPatch, never>({})
    .pipe(Effect.timeout("10 seconds"));

  const notifications = yield* Effect.acquireRelease(Queue.sliding<void>(1), Queue.shutdown);
  const publication = new MarkdownPublication(options.publishedLength);

  yield* Effect.addFinalizer(() => Effect.sync(() => publication.clear()));
  yield* worker.executeEffect({ content: options.baseline, prime: true });

  const parse = Stream.fromQueue(options.requests).pipe(
    Stream.runForEach((request) =>
      worker.execute(request).pipe(
        Stream.runForEach((patch) =>
          Effect.sync(() => {
            publication.enqueue(patch);
            Queue.unsafeOffer(notifications, undefined);
          }),
        ),
      ),
    ),
  );
  const publish = Queue.take(notifications).pipe(
    Effect.andThen(
      Effect.async<void>((resume) => {
        const frame = requestAnimationFrame(() => {
          resume(
            Effect.sync(() => {
              const patch = publication.take();

              if (patch) options.publish(patch);
              if (publication.hasPending) Queue.unsafeOffer(notifications, undefined);
            }),
          );
        });

        return Effect.sync(() => cancelAnimationFrame(frame));
      }),
    ),
    Effect.forever,
  );

  yield* Effect.zip(parse, publish, { concurrent: true });
});
