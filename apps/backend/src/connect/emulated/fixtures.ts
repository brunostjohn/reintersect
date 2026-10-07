import { PrismaService } from "@reintersect/database";
import {
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_SIGNING_SECRET,
  SLACK_EMULATOR_TEAM,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "@reintersect/effect/test/slackEmulator";
import { Clock, Effect, Layer, Option } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { chooseChannel } from "#connect/slackChannels";
import { beginSlackInstall, completeSlackInstall } from "#connect/slackOAuth";
import {
  SlackConnectTestLayer,
  seedSlackInvite,
  signedSlackForm,
} from "#connect/slackTestFixtures";

export const EmulatedConnectLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  SlackConnectTestLayer,
  SlackEmulatorTestLayer,
);

export const installFromInvite = Effect.fn("test.connect.installFromInvite")(function* (
  inviteToken: string,
) {
  const emulator = yield* SlackEmulator;

  const { authorizeUrl } = yield* beginSlackInstall({ token: inviteToken });
  const consent = yield* emulator.authorize({ authorizeUrl, person: "ada" });
  const { redirectUrl } = yield* completeSlackInstall({
    state: Option.some(consent.state),
    code: Option.some(consent.code),
    error: Option.none(),
  });

  return new URL(redirectUrl).searchParams.get("install") ?? "";
});

export const connectLaunchChannel = Effect.gen(function* () {
  const db = yield* PrismaService;
  const emulator = yield* SlackEmulator;

  const invite = yield* seedSlackInvite;
  const nonce = yield* installFromInvite(invite.token);
  const chosen = yield* chooseChannel({ nonce, channelId: emulator.channels.launch });
  const peer = yield* db.teamConnectionPeer.findFirstOrThrow({
    where: { connectionId: invite.connectionId, kind: "slack" },
  });

  return { ...invite, ...chosen, peer };
});

export const deliveriesForEvent = (externalEventId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findMany({
      where: { externalEventId },
      orderBy: { id: "asc" },
      select: {
        sourcePeerId: true,
        targetPeerId: true,
        op: true,
        objectKind: true,
        sourceRowId: true,
        sourceRootId: true,
      },
    }),
  );

export interface SignedSlackRequestOptions {
  readonly path: string;
  readonly fields: Readonly<Record<string, string>>;
}

export const signedSlackRequest = ({ path, fields }: SignedSlackRequestOptions) =>
  Effect.map(Clock.currentTimeMillis, (nowMs) =>
    signedSlackForm({ path, fields, nowMs, secret: SLACK_EMULATOR_SIGNING_SECRET }),
  );

export interface SlashCommandOptions {
  readonly channelId: string;
  readonly userId: string;
  readonly text: string;
}

export const slashCommand = ({ channelId, userId, text }: SlashCommandOptions) =>
  signedSlackRequest({
    path: "/connect/slack/commands",
    fields: {
      command: "/reintersect",
      text,
      team_id: SLACK_EMULATOR_TEAM.id,
      team_domain: SLACK_EMULATOR_TEAM.domain,
      api_app_id: SLACK_EMULATOR_CONNECT_APP.appId,
      channel_id: channelId,
      user_id: userId,
      trigger_id: "trigger-1",
    },
  });
