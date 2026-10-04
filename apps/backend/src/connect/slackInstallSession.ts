import { randomBytes } from "node:crypto";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Option, Schema } from "effect";

export const SLACK_INSTALL_STATE_TTL = Duration.minutes(10);

export const SLACK_INSTALL_HANDOFF_TTL = Duration.minutes(30);

const SlackInstallStateSchema = Schema.Struct({
  inviteToken: Schema.String,
  connectionId: Schema.String,
});

type SlackInstallState = typeof SlackInstallStateSchema.Type;

const SlackInstallHandoffSchema = Schema.Struct({
  installationId: Schema.String,
  inviteToken: Schema.String,
});

type SlackInstallHandoff = typeof SlackInstallHandoffSchema.Type;

type SlackInstallSessionKind = "slack-state" | "slack-handoff";

const sessionKey = (kind: SlackInstallSessionKind, nonce: string) =>
  `reintersect::connect::${kind}::{${nonce}}`;

const mintNonce = Effect.sync(() => randomBytes(32).toString("base64url"));

export const putSlackInstallState = Effect.fn("connect.slackInstall.putState")(function* (
  state: SlackInstallState,
) {
  const redis = yield* RedisClientService;

  const nonce = yield* mintNonce;

  yield* redis.set(sessionKey("slack-state", nonce), state, { expire: SLACK_INSTALL_STATE_TTL });

  return nonce;
});

export const takeSlackInstallState = Effect.fn("connect.slackInstall.takeState")(function* (
  nonce: string,
) {
  const redis = yield* RedisClientService;

  const key = sessionKey("slack-state", nonce);
  const raw = yield* redis.get(key);

  if (raw === null) return Option.none<SlackInstallState>();

  const deleted = yield* redis.delete(key);

  if (deleted === 0) return Option.none<SlackInstallState>();

  return Schema.decodeUnknownOption(Schema.parseJson(SlackInstallStateSchema))(raw);
});

export const putSlackInstallHandoff = Effect.fn("connect.slackInstall.putHandoff")(function* (
  handoff: SlackInstallHandoff,
) {
  const redis = yield* RedisClientService;

  const nonce = yield* mintNonce;

  yield* redis.set(sessionKey("slack-handoff", nonce), handoff, {
    expire: SLACK_INSTALL_HANDOFF_TTL,
  });

  return nonce;
});

export const readSlackInstallHandoff = Effect.fn("connect.slackInstall.readHandoff")(function* (
  nonce: string,
) {
  const redis = yield* RedisClientService;

  const raw = yield* redis.get(sessionKey("slack-handoff", nonce));

  return Option.flatMap(
    Option.fromNullable(raw),
    Schema.decodeUnknownOption(Schema.parseJson(SlackInstallHandoffSchema)),
  );
});

export const dropSlackInstallHandoff = Effect.fn("connect.slackInstall.dropHandoff")(function* (
  nonce: string,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(sessionKey("slack-handoff", nonce));
});
