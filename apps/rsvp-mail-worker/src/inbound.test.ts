import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { APPLE_DECLINED_REPLY, GOOGLE_ACCEPTED_REPLY, PLAIN_MESSAGE } from "#fixtures";
import { CALL_RSVP_SIGNATURE_HEADER, handleInboundEmail } from "#inbound";
import { WorkerEnv } from "#platform";
import { signBody } from "#signature";

const ENV = {
  CALL_RSVP_INBOUND_URL: "https://api.test/call-rsvp/calendar",
  CALL_RSVP_INBOUND_SECRET: "inbound-secret",
};

interface Sent {
  readonly url: string;
  readonly signature: string | undefined;
  readonly body: string;
}

const fakeBackend = (statuses: readonly number[]) => {
  const sent: Sent[] = [];
  const client = HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
    const body =
      request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";
    const status = statuses[Math.min(sent.length, statuses.length - 1)] ?? 200;

    sent.push({ url: request.url, signature: request.headers[CALL_RSVP_SIGNATURE_HEADER], body });

    return Effect.succeed(HttpClientResponse.fromWeb(request, new Response("{}", { status })));
  });

  return {
    sent,
    layer: Layer.mergeAll(
      Layer.succeed(HttpClient.HttpClient, client),
      Layer.succeed(WorkerEnv, ENV as CloudflareBindings),
    ),
  };
};

describe("handleInboundEmail", () => {
  it.effect("forwards a Google Calendar acceptance, signed over the exact body", () => {
    const backend = fakeBackend([200]);

    return Effect.gen(function* () {
      const outcome = yield* handleInboundEmail({
        from: "bounce@calendar-server.google.com",
        raw: GOOGLE_ACCEPTED_REPLY,
      });

      expect(outcome).toBe("recorded");
      expect(backend.sent).toHaveLength(1);

      const [delivery] = backend.sent;

      expect(delivery?.url).toBe(ENV.CALL_RSVP_INBOUND_URL);
      expect(JSON.parse(delivery?.body ?? "")).toStrictEqual({
        uid: "cmcall123@reintersect.com",
        email: "devin.park@gmail.com",
        partstat: "ACCEPTED",
        receivedAt: expect.any(Number),
      });
      expect(delivery?.signature).toBe(
        yield* signBody(ENV.CALL_RSVP_INBOUND_SECRET, delivery?.body ?? ""),
      );
    }).pipe(Effect.provide(backend.layer));
  });

  it.effect("forwards an Apple Calendar decline from a quoted-printable part", () => {
    const backend = fakeBackend([200]);

    return Effect.gen(function* () {
      yield* handleInboundEmail({ from: "sam.rivera@icloud.com", raw: APPLE_DECLINED_REPLY });

      expect(JSON.parse(backend.sent[0]?.body ?? "")).toMatchObject({
        uid: "cmcall456@reintersect.com",
        email: "sam.rivera@icloud.com",
        partstat: "DECLINED",
      });
    }).pipe(Effect.provide(backend.layer));
  });

  it.effect("drops mail that carries no calendar reply", () => {
    const backend = fakeBackend([200]);

    return Effect.gen(function* () {
      const outcome = yield* handleInboundEmail({
        from: "someone@example.com",
        raw: PLAIN_MESSAGE,
      });

      expect(outcome).toBeUndefined();
      expect(backend.sent).toStrictEqual([]);
    }).pipe(Effect.provide(backend.layer));
  });

  it.live("accepts an unknown attendee as final and retries a failing backend", () => {
    const unknown = fakeBackend([404]);
    const flaky = fakeBackend([503, 200]);

    return Effect.gen(function* () {
      const ignored = yield* handleInboundEmail({ from: "x", raw: GOOGLE_ACCEPTED_REPLY }).pipe(
        Effect.provide(unknown.layer),
      );
      const recovered = yield* handleInboundEmail({ from: "x", raw: GOOGLE_ACCEPTED_REPLY }).pipe(
        Effect.provide(flaky.layer),
      );

      expect(ignored).toBe("ignored");
      expect(unknown.sent).toHaveLength(1);
      expect(recovered).toBe("recorded");
      expect(flaky.sent).toHaveLength(2);
    });
  });

  it.effect("fails when the backend refuses the signature", () => {
    const backend = fakeBackend([401]);

    return Effect.gen(function* () {
      const error = yield* handleInboundEmail({ from: "x", raw: GOOGLE_ACCEPTED_REPLY }).pipe(
        Effect.flip,
      );

      expect(error).toMatchObject({ _tag: "InboundDeliveryError", status: 401 });
      expect(backend.sent).toHaveLength(1);
    }).pipe(Effect.provide(backend.layer));
  });
});
