import { Paragraph } from "@reintersect/jsx";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { prepareReplyDocument } from "./document";
import { createReintersectClient } from "./promiseClient";

const Leaky = () => {
  throw { token: "rei_secret_token" };
};

const EffectComponent = () => Effect.succeed(<Paragraph>From Effect</Paragraph>);

describe("component errors", () => {
  it("returns component failures from the Promise facade without their cause", async () => {
    const fetchImplementation = vi.fn<typeof fetch>();
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: fetchImplementation,
    });

    const result = await client.replies.create({ conversationId: "conv_1", content: <Leaky /> });
    await client.close();

    expect(result.error).toMatchObject({
      _tag: "ReintersectDocumentComponentError",
      component: "Leaky",
      reason: "threw",
    });
    expect(JSON.stringify(result.error)).not.toContain("rei_secret_token");
    expect(fetchImplementation).not.toHaveBeenCalled();
  });

  it("renders Effect components only for the Effect family", async () => {
    const upload = () => Effect.die("no uploads");
    const effectDocument = await Effect.runPromise(
      prepareReplyDocument(<EffectComponent />, { family: "effect", upload }),
    );
    const asyncError = await Effect.runPromise(
      prepareReplyDocument(<EffectComponent />, { upload }).pipe(Effect.flip),
    );

    expect(effectDocument).toMatchObject({ type: "doc" });
    expect(asyncError).toMatchObject({ reason: "effect-unsupported" });
  });
});
