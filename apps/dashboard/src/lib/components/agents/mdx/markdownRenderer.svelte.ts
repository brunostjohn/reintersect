import type { MarkdownBlockPatch } from "@reintersect/agent-markdown-svelte";
import type { StreamdownToken } from "svelte-streamdown/parser";
import type { MarkdownParseRequest } from "./types";
import { MARKDOWN_SYNC_LIMIT, MarkdownParser } from "@reintersect/agent-markdown-svelte/parser";
import { captureException } from "@sentry/sveltekit";
import { Cause, Effect, Fiber, Queue } from "effect";
import { MarkdownWorkerLive, renderMarkdownRequests } from "./markdownWorkerClient";

export class MarkdownRenderer {
  blocks = $state.raw<StreamdownToken[][]>([]);
  fallback = $state(false);
  readonly #parser = new MarkdownParser();
  readonly #requests = Effect.runSync(Queue.sliding<MarkdownParseRequest>(1));
  readonly #closeRequests = Effect.if(Queue.isShutdown(this.#requests), {
    onTrue: () => Effect.void,
    onFalse: () =>
      Queue.takeAll(this.#requests).pipe(Effect.andThen(Queue.shutdown(this.#requests))),
  });
  #fiber: Fiber.RuntimeFiber<void, never> | undefined;
  #content = "";
  #disposed = false;

  constructor(content: string) {
    if (content.length <= MARKDOWN_SYNC_LIMIT) {
      this.#content = content;
      this.#publish(this.#parser.parse(content));
    } else {
      this.fallback = typeof globalThis.Worker === "undefined";
    }
  }

  update(content: string) {
    if (this.#disposed || this.fallback || content === this.#content) return;

    const baseline = this.#content;

    this.#content = content;

    if (!this.#fiber && content.length <= MARKDOWN_SYNC_LIMIT) {
      this.#publish(this.#parser.parse(content));
      return;
    }

    Effect.runSync(Queue.offer(this.#requests, { content }));

    if (this.#fiber) return;

    this.#fiber = renderMarkdownRequests({
      requests: this.#requests,
      baseline,
      publishedLength: this.blocks.length,
      publish: (patch) => this.#publish(patch),
    }).pipe(
      Effect.provide(MarkdownWorkerLive),
      Effect.scoped,
      Effect.catchAllCause((cause) =>
        Effect.sync(() => {
          if (this.#disposed || Cause.isInterruptedOnly(cause)) return;

          this.fallback = true;
          this.blocks = [];
          captureException(new Error("Agent Markdown formatting worker failed"));
        }).pipe(Effect.andThen(this.#closeRequests)),
      ),
      Effect.runFork,
    );
  }

  dispose() {
    if (this.#disposed) return;

    this.#disposed = true;
    this.#content = "";
    this.blocks = [];

    Effect.runSync(this.#closeRequests);

    if (this.#fiber) Effect.runFork(Fiber.interrupt(this.#fiber));
  }

  #publish(patch: MarkdownBlockPatch) {
    if (this.#disposed) return;

    const blocks = this.blocks.slice(0, patch.length);

    for (const change of patch.changes) blocks[change.index] = change.tokens;

    this.blocks = blocks;
  }
}
