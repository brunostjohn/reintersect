import type { InstallSession } from "#app/handlerClient";
import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp, defineMessageAction, provide } from "@reintersect/sdk/effect/app";
import { Effect, Layer } from "effect";
import { messageActionRunData } from "#app/__tests__/invocationData";
import {
  HandlerClients,
  makeHandlerClient,
  respondWithSession,
  updateWithSession,
} from "#app/handlerClient";
import { ENV, signedRequest } from "./delivery";

const app = createReintersectApp({ name: "Fakes" }).addMessageAction(
  defineMessageAction("probe", { label: "Probe" }, ({ reintersect }) =>
    Effect.succeed({ notice: String(Reflect.get(reintersect, "marker")) }),
  ),
);

const fakes = Layer.succeed(HandlerClients, {
  promise: makeHandlerClient,
  effect: (session: InstallSession) => ({ marker: `effect fake for ${session.installId}` }),
  respond: respondWithSession,
  update: updateWithSession,
});

describe("HandlerClients in the Effect entry", () => {
  it.live("hands a provided Effect client factory to Effect handlers", () =>
    Effect.gen(function* () {
      const request = yield* signedRequest(
        "messageAction.run",
        messageActionRunData("probe", "hi"),
      );
      const response = yield* Effect.promise(() => provide(app, fakes).fetch(request, ENV));
      const body = yield* Effect.promise(() => response.json());

      expect(body).toEqual({
        visibility: "public",
        notice: { tone: "neutral", text: "effect fake for inst_1" },
      });
    }),
  );
});
