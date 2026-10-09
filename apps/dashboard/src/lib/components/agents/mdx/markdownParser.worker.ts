import type { MarkdownBlockPatch } from "@reintersect/agent-markdown-svelte";
import type { MarkdownParseRequest } from "./types";
import { WorkerRunner } from "@effect/platform";
import { BrowserWorkerRunner } from "@effect/platform-browser";
import {
  MARKDOWN_BLOCK_BATCH_SIZE,
  MarkdownParser,
} from "@reintersect/agent-markdown-svelte/parser";
import { Array, Effect, Layer, Stream } from "effect";

const parser = new MarkdownParser();

WorkerRunner.layer((request: MarkdownParseRequest) =>
  Stream.suspend(() => {
    const patch = parser.parse(request.content);

    if (request.prime || patch.changes.length === 0) {
      return Stream.succeed<MarkdownBlockPatch>({ length: patch.length, changes: [] });
    }

    return Stream.fromIterable(Array.chunksOf(patch.changes, MARKDOWN_BLOCK_BATCH_SIZE)).pipe(
      Stream.map((changes) => ({ length: patch.length, changes })),
      Stream.rechunk(1),
    );
  }),
).pipe(Layer.provide(BrowserWorkerRunner.layer), BrowserWorkerRunner.launch, Effect.runFork);
