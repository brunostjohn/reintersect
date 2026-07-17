import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { afterEach, vi } from "vitest";
import { Loops } from "@/services/loops";
import { LoopsTestServiceLayer } from "@/testFixtures/loops";

const exerciseEveryLoopsOperation = Effect.gen(function* () {
  const loops = yield* Loops;

  yield* loops.testApiKey;
  yield* loops.createContact({ email: "test@reintersect.invalid" });
  yield* loops.updateContact({ email: "test@reintersect.invalid" });
  yield* loops.updateContactIfPresent({
    email: "test@reintersect.invalid",
    properties: { source: "test" },
  });
  yield* loops.findContact({ email: "test@reintersect.invalid" });
  yield* loops.deleteContact({ email: "test@reintersect.invalid" });
  yield* loops.checkContactSuppression({ email: "test@reintersect.invalid" });
  yield* loops.removeContactSuppression({ email: "test@reintersect.invalid" });
  yield* loops.createContactProperty("testProperty", "string");
  yield* loops.getCustomProperties("custom");
  yield* loops.getMailingLists;
  yield* loops.sendEvent({
    email: "test@reintersect.invalid",
    eventName: "testEvent",
  });
  yield* loops.sendTransactionalEmail({
    email: "test@reintersect.invalid",
    transactionalId: "test-transactional-id",
  });
  yield* loops.getTransactionalEmails();
});

describe("Loops test isolation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect(
    "implements every operation in the service-only test layer without network access",
    () =>
      Effect.gen(function* () {
        const fetchSpy = vi
          .spyOn(globalThis, "fetch")
          .mockRejectedValue(new Error("Loops must not access the network in tests"));

        yield* exerciseEveryLoopsOperation;

        expect(fetchSpy).not.toHaveBeenCalled();
      }).pipe(Effect.provide(LoopsTestServiceLayer)),
  );

  it.effect("uses the live client through the production layer", () =>
    Effect.gen(function* () {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(JSON.stringify({ success: true, id: "contact-id" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
      const loops = yield* Loops;

      yield* loops.updateContact({ email: "test@reintersect.invalid" });

      expect(fetchSpy).toHaveBeenCalledExactlyOnceWith(
        "https://app.loops.so/api/v1/contacts/update",
        expect.objectContaining({ method: "PUT" }),
      );
    }).pipe(
      Effect.provide(Loops.Default),
      Effect.withConfigProvider(
        ConfigProvider.fromMap(new Map([["LOOPS_API_KEY", "test-api-key"]])),
      ),
    ),
  );
});
