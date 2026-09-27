import { describe, expect, it } from "@effect/vitest";
import { Effect, JSONSchema } from "effect";
import { processSchema } from "#retoolRpc/jsonToRpcSchema";
import { EnqueuePageRenderBackfillPayload } from "./enqueuePageRenderBackfill";
import { GetPageRenderBacklogPayload } from "./getPageRenderBacklog";

const retoolArguments = (payload: typeof EnqueuePageRenderBackfillPayload) =>
  processSchema(JSONSchema.make(payload) as JSONSchema.JsonSchema7Object);

describe("page render RPC payloads", () => {
  it.effect("register with Retool as object schemas with an optional note", () =>
    Effect.gen(function* () {
      const enqueue = yield* retoolArguments(EnqueuePageRenderBackfillPayload);
      const backlog = yield* retoolArguments(GetPageRenderBacklogPayload);

      expect(enqueue).toEqual({
        note: expect.objectContaining({ type: "string", required: false }),
      });
      expect(backlog).toEqual({
        note: expect.objectContaining({ type: "string", required: false }),
      });
    }),
  );
});
