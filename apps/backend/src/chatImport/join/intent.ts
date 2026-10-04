import { randomBytes } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Option, Schema } from "effect";
import { DiscordJoinLinkOffError } from "#chatImport/discord/errors";
import { isDiscordJoinOpen, loadDiscordJoin } from "./lookup";

export const DISCORD_JOIN_INTENT_TTL = Duration.minutes(15);

const DiscordJoinIntentSchema = Schema.Struct({ importId: Schema.String });

const NonEmptyString = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

const intentKey = (nonce: string) => `reintersect::discord-join::intent::{${nonce}}`;

export const startDiscordJoin = Effect.fn("chatImport.join.start")(function* (token: string) {
  const redis = yield* RedisClientService;

  const join = yield* loadDiscordJoin(token);

  if (!isDiscordJoinOpen(join)) return yield* new DiscordJoinLinkOffError();

  const intent = yield* Effect.sync(() => randomBytes(32).toString("base64url"));

  yield* redis
    .set(intentKey(intent), { importId: join.id }, { expire: DISCORD_JOIN_INTENT_TTL })
    .pipe(
      Effect.catchTag("RedisError", () =>
        Effect.fail(new GenericError({ message: "Joining with Discord is unavailable right now" })),
      ),
    );

  return { intent };
});

interface DiscordJoinIntentAllowsOptions {
  readonly intent: unknown;
  readonly discordUserId: unknown;
}

export const discordJoinIntentAllows = Effect.fn("chatImport.join.intentAllows")(function* ({
  intent,
  discordUserId,
}: DiscordJoinIntentAllowsOptions) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  const nonce = Schema.decodeUnknownOption(NonEmptyString)(intent);

  if (Option.isNone(nonce)) return false;

  const key = intentKey(nonce.value);
  const raw = yield* redis.get(key);
  const consumed = yield* redis.delete(key);
  const claim = Option.all({
    stored: Option.fromNullable(raw).pipe(
      Option.filter(() => consumed > 0),
      Option.flatMap(Schema.decodeUnknownOption(Schema.parseJson(DiscordJoinIntentSchema))),
    ),
    sourceUserId: Schema.decodeUnknownOption(NonEmptyString)(discordUserId),
  });

  if (Option.isNone(claim)) return false;

  const listed = yield* db.chatImportPerson.count({
    where: {
      importId: claim.value.stored.importId,
      sourceUserId: claim.value.sourceUserId,
      isBot: false,
      isDeleted: false,
      inviteDecision: "invite",
      import: {
        provider: "discord",
        status: { in: ["active", "completed"] },
        joinLinkDisabledAt: null,
      },
    },
  });

  return listed > 0;
});
