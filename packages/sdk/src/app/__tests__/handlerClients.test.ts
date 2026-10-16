import type { InstallSession } from "#app/handlerClient";
import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp, defineMessageAction } from "@reintersect/sdk/app";
import { ConfigProvider, Effect, Redacted } from "effect";
import {
  HandlerClients,
  InstallAuth,
  makeEffectHandlerClient,
  respondWithSession,
  updateWithSession,
} from "#app/handlerClient";
import { makeDeliveryDedupe } from "#app/lifecycle";
import { routeRequest } from "#app/router";
import { signDelivery } from "#app/webhookSignature";
import { envelope, SIGNING_SECRET } from "./deliveryApp";
import { messageActionRunData } from "./invocationData";

const sessions: Array<InstallSession> = [];

const app = createReintersectApp({ name: "Fakes" }).addMessageAction(
  defineMessageAction("probe", { label: "Probe" }, async ({ reintersect }) => ({
    notice: String(Reflect.get(reintersect, "marker")),
  })),
);

const fakeClients = {
  promise: (session: InstallSession) => {
    sessions.push(session);
    return { marker: `fake for ${session.installId}` };
  },
  effect: makeEffectHandlerClient,
  respond: respondWithSession,
  update: updateWithSession,
};

const signedRun = Effect.gen(function* () {
  const body = JSON.stringify(
    envelope("messageAction.run", messageActionRunData("probe", "hi"), undefined),
  );
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = yield* signDelivery({
    secret: SIGNING_SECRET,
    webhookId: "msg_probe",
    timestamp,
    body,
  });

  return {
    method: "POST",
    headers: new Headers({
      "webhook-id": "msg_probe",
      "webhook-timestamp": String(timestamp),
      "webhook-signature": signature,
    }),
    body: Effect.succeed(body),
  };
});

describe("HandlerClients", () => {
  it.live("hands a provided promise client factory to Promise handlers", () =>
    Effect.gen(function* () {
      const dedupe = yield* makeDeliveryDedupe;
      const response = yield* routeRequest(
        { app: app["~spec"], dedupe, waitUntil: () => undefined },
        yield* signedRun,
      ).pipe(
        Effect.provideService(HandlerClients, fakeClients),
        Effect.withConfigProvider(
          ConfigProvider.fromMap(new Map([["REINTERSECT_APP_SIGNING_SECRET", SIGNING_SECRET]])),
        ),
      );
      const body = yield* Effect.promise(() => response.json());

      expect(body).toEqual({
        visibility: "public",
        notice: { tone: "neutral", text: "fake for inst_1" },
      });
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toMatchObject({
        installId: "inst_1",
        baseUrl: "https://api.reintersect.com",
      });
      expect(
        InstallAuth.$is("Delivery")(sessions[0]?.auth) && Redacted.value(sessions[0].auth.token),
      ).toBe("reiapp_token");
    }),
  );
});
