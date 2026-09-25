import { describe, expect, it } from "@effect/vitest";
import { STREAM_UNSUPPORTED_NODE_TYPES } from "@reintersect/api";
import { Effect } from "effect";
import { prepareStreamPayload, STREAM_UNSUPPORTED_CONTENT_MESSAGE } from "./streamPayload";

describe("prepareStreamPayload", () => {
  it.effect.each(STREAM_UNSUPPORTED_NODE_TYPES)("rejects a %s node the backend rejects", (type) =>
    Effect.gen(function* () {
      const error = yield* prepareStreamPayload({
        content: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }, { type }],
        },
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectSdkInvalidInputError",
        message: STREAM_UNSUPPORTED_CONTENT_MESSAGE,
      });
    }),
  );
});
