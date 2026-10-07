import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { Array, Clock, Effect, Layer, Schedule } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { ConnectSlackEventsApi } from "#api";
import { ConnectSlackEventsApiLive } from "./slackEventsApi";
import {
  connectSlackChannel,
  makeSlackFake,
  SLACK_GRANT,
  SlackConnectTestLayer,
  SlackSigningConfigLayer,
  seedSlackInvite,
  signedSlackFormRequest,
} from "./slackTestFixtures";

const SlackEventsTestApi = HttpApi.make("Api").add(ConnectSlackEventsApi);

const RESPONSE_URL = "https://hooks.slack.com/actions/T0ACME/1/abc";

const withSlack = (slack: ReturnType<typeof makeSlackFake>) =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    SlackConnectTestLayer,
    slack.layer,
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const makeSlackClient = Effect.gen(function* () {
  const services = yield* Effect.context<Layer.Layer.Context<typeof ConnectSlackEventsApiLive>>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    Layer.merge(
      HttpLayerRouter.addHttpApi(SlackEventsTestApi).pipe(
        Layer.provide(ConnectSlackEventsApiLive),
        Layer.provide(Layer.mergeAll(Layer.succeedContext(services), HttpServer.layerContext)),
      ),
      SlackSigningConfigLayer,
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string, fields: Readonly<Record<string, string>>, secret?: string) =>
    Effect.flatMap(Clock.currentTimeMillis, (nowMs) =>
      Effect.promise(() => handler(signedSlackFormRequest({ path, fields, nowMs, secret }))),
    );
});

const connectGeneral = Effect.gen(function* () {
  const db = yield* PrismaService;

  const connected = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
  const organization = yield* db.organization.findUniqueOrThrow({
    where: { id: REINTERSECT_ORG_ID },
  });

  return { ...connected, names: { workspace: organization.name, circle: "Launch partners" } };
});

const commandFields = {
  team_id: SLACK_GRANT.teamId,
  api_app_id: SLACK_GRANT.appId,
  channel_id: "C0GENERAL",
  user_id: "U0MEMBER",
  command: "/reintersect",
  text: "help",
  response_url: "https://hooks.slack.com/commands/T0ACME/1/abc",
};

describe("ConnectSlackEventsApiLive", () => {
  it.live("verifies and answers a form-encoded slash command through the API", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const post = yield* makeSlackClient;
      const { names } = yield* connectGeneral;

      const answered = yield* post("/connect/slack/commands", commandFields);
      const forged = yield* post("/connect/slack/commands", commandFields, "someone-else");
      const body = yield* Effect.promise(() => answered.json());

      expect(answered.status).toBe(200);
      expect(body).toMatchObject({
        response_type: "ephemeral",
        text: `${m.connect_chat_connected(names)} ${m.connect_chat_connected_explainer()}`,
      });
      expect(forged.status).toBe(401);
    }).pipe(Effect.scoped, Effect.provide(withSlack(slack)));
  });

  it.live("verifies a form-encoded interaction through the API and answers it", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const post = yield* makeSlackClient;
      const { peer } = yield* connectGeneral;

      const payload = JSON.stringify({
        type: "block_actions",
        api_app_id: SLACK_GRANT.appId,
        team: { id: SLACK_GRANT.teamId },
        user: { id: SLACK_GRANT.installedBySlackUserId },
        channel: { id: "C0GENERAL" },
        response_url: RESPONSE_URL,
        actions: [{ action_id: "connect_disconnect_cancel", value: peer.id }],
      });
      const accepted = yield* post("/connect/slack/interactions", { payload });
      const responded = yield* Effect.sync(() =>
        Array.filter(slack.calls, ({ method }) => method === "respond"),
      ).pipe(
        Effect.filterOrFail(Array.isNonEmptyReadonlyArray, () => "not answered yet"),
        Effect.retry({ schedule: Schedule.spaced("20 millis"), times: 100 }),
      );

      expect(accepted.status).toBe(200);
      expect(responded).toMatchObject([
        {
          responseUrl: RESPONSE_URL,
          message: { text: m.connect_chat_disconnect_cancelled(), replaceOriginal: true },
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(withSlack(slack)));
  });
});
