import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { SlackApiError, SlackPlatformCause } from "@reintersect/effect/errors";
import { Effect, Exit, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { slackConnectedNotice } from "./slackCopy";
import { refreshSlackConnectNotices } from "./slackNotices";
import {
  connectSlackChannel,
  makeSlackFake,
  SLACK_BOT_TOKEN,
  SLACK_NOTICE_TS,
  SlackConnectTestLayer,
  seedSlackInvite,
} from "./slackTestFixtures";

const ROTATED_URL = "https://share.reintersect.test/connect/rotated/key";

const withSlack = (slack: ReturnType<typeof makeSlackFake>) =>
  Layer.mergeAll(createServerTestLayer({ seed: true }), SlackConnectTestLayer, slack.layer);

describe("refreshSlackConnectNotices", () => {
  it.effect("rewrites the pinned notice of live Slack channels with the rotated link", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, installationId } = yield* connectSlackChannel(
        "C0GENERAL",
        seedSlackInvite,
      );
      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });

      yield* db.teamConnectionPeer.create({
        data: {
          connectionId,
          kind: "slack",
          role: "peer",
          status: "disconnected",
          displayName: "Acme",
          chatInstallationId: installationId,
          chatChannelId: "C0FORMER",
          chatNoticeMessageId: "1780000000.000100",
        },
      });

      yield* refreshSlackConnectNotices({ connectionId, readOnlyUrl: ROTATED_URL });

      expect(slack.calls.filter(({ method }) => method === "updateMessage")).toStrictEqual([
        {
          method: "updateMessage",
          channelId: "C0GENERAL",
          ts: SLACK_NOTICE_TS,
          token: SLACK_BOT_TOKEN,
          text: slackConnectedNotice({
            circleName: "Launch partners",
            workspaceName: organization.name,
            readOnlyUrl: ROTATED_URL,
          }),
        },
      ]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("never fails when Slack refuses the update", () => {
    const slack = makeSlackFake({
      updateMessage: () =>
        Effect.fail(
          new SlackApiError({
            operation: "chatUpdate",
            cause: new SlackPlatformCause({ code: "message_not_found" }),
          }),
        ),
    });

    return Effect.gen(function* () {
      const { connectionId } = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);

      const exit = yield* Effect.exit(
        refreshSlackConnectNotices({ connectionId, readOnlyUrl: ROTATED_URL }),
      );

      expect(exit).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(withSlack(slack)));
  });
});
