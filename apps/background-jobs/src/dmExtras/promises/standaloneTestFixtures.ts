import type { DmModelRequest, DmModelResponse } from "#dmExtras/types";
import { Array, Effect, Option, Schema } from "effect";
import { DmTaskModel } from "#dmExtras/model";
import { STANDALONE_PASS } from "./standalone.ts";

type DmTaskModelService = ReturnType<typeof DmTaskModel.of>;

const LINE_KEY = /^(N\d+): /gm;

export const lineKeysIn = (prompt: string) =>
  Array.map(Array.fromIterable(prompt.matchAll(LINE_KEY)), ([, key]) => key ?? "");

export const linesAnswer = (prompt: string, unclear: ReadonlyArray<string> = []) => ({
  lines: Array.map(lineKeysIn(prompt), (key) => ({
    key,
    missing: Array.contains(unclear, key) ? "what it is about" : "",
    clear: !Array.contains(unclear, key),
  })),
});

export const readingLinesClear = (model: DmTaskModelService) =>
  DmTaskModel.of({
    generate: <A, I extends Record<string, unknown>>(request: DmModelRequest<A, I>) =>
      request.context.pass === STANDALONE_PASS
        ? Effect.succeed<DmModelResponse<A>>({
            value: Schema.decodeUnknownOption(request.schema)(linesAnswer(request.prompt)),
            costUsd: Option.some(0),
          })
        : model.generate(request),
  });
