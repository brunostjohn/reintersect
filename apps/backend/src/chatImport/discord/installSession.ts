import { randomBytes } from "node:crypto";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Option, Schema } from "effect";

export const DISCORD_INSTALL_SESSION_TTL = Duration.minutes(10);

export const DiscordInstallStateSchema = Schema.Struct({
  importId: Schema.String,
  memberId: Schema.String,
  orgId: Schema.String,
  userId: Schema.String,
  returnTo: Schema.NullOr(Schema.String),
  reconnect: Schema.Boolean,
});

export type DiscordInstallState = typeof DiscordInstallStateSchema.Type;

export const DiscordInstallHandoffSchema = Schema.Struct({
  importId: Schema.String,
  memberId: Schema.String,
  orgId: Schema.String,
});

export type DiscordInstallHandoff = typeof DiscordInstallHandoffSchema.Type;

type DiscordInstallSessionKind = "state" | "handoff";

const sessionKey = (kind: DiscordInstallSessionKind, nonce: string) =>
  `reintersect::discord-import::${kind}::{${nonce}}`;

interface PutSessionOptions {
  readonly kind: DiscordInstallSessionKind;
  readonly value: DiscordInstallState | DiscordInstallHandoff;
}

const putSession = Effect.fn("chatImport.discord.installSession.put")(function* ({
  kind,
  value,
}: PutSessionOptions) {
  const redis = yield* RedisClientService;

  const nonce = yield* Effect.sync(() => randomBytes(32).toString("base64url"));

  yield* redis.set(sessionKey(kind, nonce), value, { expire: DISCORD_INSTALL_SESSION_TTL });

  return nonce;
});

interface TakeSessionOptions<A, I> {
  readonly kind: DiscordInstallSessionKind;
  readonly nonce: string;
  readonly schema: Schema.Schema<A, I>;
}

const takeSession = Effect.fn("chatImport.discord.installSession.take")(function* <A, I>({
  kind,
  nonce,
  schema,
}: TakeSessionOptions<A, I>) {
  const redis = yield* RedisClientService;

  const key = sessionKey(kind, nonce);
  const raw = yield* redis.get(key);

  if (raw === null) return Option.none<A>();

  const deleted = yield* redis.delete(key);

  if (deleted === 0) return Option.none<A>();

  return Schema.decodeUnknownOption(Schema.parseJson(schema))(raw);
});

export const putDiscordInstallState = (state: DiscordInstallState) =>
  putSession({ kind: "state", value: state });

export const takeDiscordInstallState = (nonce: string) =>
  takeSession({ kind: "state", nonce, schema: DiscordInstallStateSchema });

export const putDiscordInstallHandoff = (handoff: DiscordInstallHandoff) =>
  putSession({ kind: "handoff", value: handoff });

export const takeDiscordInstallHandoff = (nonce: string) =>
  takeSession({ kind: "handoff", nonce, schema: DiscordInstallHandoffSchema });
