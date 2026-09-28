import { randomBytes } from "node:crypto";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Option, Schema } from "effect";

export const SLACK_OAUTH_SESSION_TTL = Duration.minutes(10);

export const SlackOAuthStateSchema = Schema.Struct({
  importId: Schema.String,
  memberId: Schema.String,
  orgId: Schema.String,
  userId: Schema.String,
  returnTo: Schema.NullOr(Schema.String),
});

export type SlackOAuthState = typeof SlackOAuthStateSchema.Type;

export const SlackOAuthHandoffSchema = Schema.Struct({
  importId: Schema.String,
  memberId: Schema.String,
  orgId: Schema.String,
  tokenEnvelope: Schema.String,
  slackUserId: Schema.String,
  scopes: Schema.Array(Schema.String),
  team: Schema.Struct({ id: Schema.String, name: Schema.String }),
});

export type SlackOAuthHandoff = typeof SlackOAuthHandoffSchema.Type;

type SlackOAuthSessionKind = "state" | "handoff";

const sessionKey = (kind: SlackOAuthSessionKind, nonce: string) =>
  `reintersect::slack-import::${kind}::{${nonce}}`;

interface PutSessionOptions {
  readonly kind: SlackOAuthSessionKind;
  readonly value: SlackOAuthState | SlackOAuthHandoff;
}

const putSession = Effect.fn("slackImport.oauthSession.put")(function* ({
  kind,
  value,
}: PutSessionOptions) {
  const redis = yield* RedisClientService;

  const nonce = yield* Effect.sync(() => randomBytes(32).toString("base64url"));

  yield* redis.set(sessionKey(kind, nonce), value, { expire: SLACK_OAUTH_SESSION_TTL });

  return nonce;
});

interface TakeSessionOptions<A, I> {
  readonly kind: SlackOAuthSessionKind;
  readonly nonce: string;
  readonly schema: Schema.Schema<A, I>;
}

const takeSession = Effect.fn("slackImport.oauthSession.take")(function* <A, I>({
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

export const putSlackOAuthState = (state: SlackOAuthState) =>
  putSession({ kind: "state", value: state });

export const takeSlackOAuthState = (nonce: string) =>
  takeSession({ kind: "state", nonce, schema: SlackOAuthStateSchema });

export const putSlackOAuthHandoff = (handoff: SlackOAuthHandoff) =>
  putSession({ kind: "handoff", value: handoff });

export const takeSlackOAuthHandoff = (nonce: string) =>
  takeSession({ kind: "handoff", nonce, schema: SlackOAuthHandoffSchema });
