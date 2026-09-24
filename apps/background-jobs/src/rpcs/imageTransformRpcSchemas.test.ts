import { describe, expect, it } from "@effect/vitest";
import { Effect, JSONSchema } from "effect";
import { processSchema } from "#retoolRpc/jsonToRpcSchema";
import { EnqueueImageTransformBackfillPayload } from "./enqueueImageTransformBackfill";
import { GetImageTransformBacklogPayload } from "./getImageTransformBacklog";

const retoolArguments = (payload: typeof EnqueueImageTransformBackfillPayload) =>
  processSchema(JSONSchema.make(payload) as JSONSchema.JsonSchema7Object);

describe("image transform RPC payloads", () => {
  it.effect("register with Retool as object schemas with an optional note", () =>
    Effect.gen(function* () {
      const enqueue = yield* retoolArguments(EnqueueImageTransformBackfillPayload);
      const backlog = yield* retoolArguments(GetImageTransformBacklogPayload);

      expect(enqueue).toEqual({
        note: expect.objectContaining({ type: "string", required: false }),
      });
      expect(backlog).toEqual({
        note: expect.objectContaining({ type: "string", required: false }),
      });
    }),
  );
});
