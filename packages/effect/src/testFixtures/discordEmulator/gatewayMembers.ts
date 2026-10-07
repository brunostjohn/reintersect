import type { DiscordEmulatorState } from "#testFixtures/discordEmulator/types";
import { Array, Effect, Either, Option, Order, pipe, Schema } from "effect";
import { snowflakeOrder } from "#testFixtures/discordEmulator/snowflake";
import { findUser } from "#testFixtures/discordEmulator/state";
import { wireMember } from "#testFixtures/discordEmulator/wire";

const MAX_CHUNK_MEMBERS = 1000;

const RequestMembersData = Schema.Struct({
  guild_id: Schema.String,
  query: Schema.optionalWith(Schema.String, { nullable: true, default: () => "" }),
  limit: Schema.optionalWith(Schema.Number, { nullable: true, default: () => 0 }),
  user_ids: Schema.optionalWith(Schema.Union(Schema.String, Schema.Array(Schema.String)), {
    nullable: true,
  }),
  nonce: Schema.optionalWith(Schema.String, { nullable: true }),
});

const byUserId = Order.mapInput(
  snowflakeOrder,
  ({ userId }: { readonly userId: string }) => userId,
);

export const memberChunks = Effect.fn("discordGatewayEmulator.memberChunks")(function* (
  world: DiscordEmulatorState,
  data: unknown,
) {
  const request = yield* Schema.decodeUnknown(RequestMembersData)(data);

  const members = pipe(
    world.members,
    Array.filter(({ guildId }) => guildId === request.guild_id),
    Array.sort(byUserId),
  );
  const requestedIds = Option.map(Option.fromNullable(request.user_ids), Array.ensure);
  const named = Array.filter(members, ({ userId }) =>
    Either.match(findUser(world, userId), {
      onLeft: () => false,
      onRight: ({ username }) => username.toLowerCase().startsWith(request.query.toLowerCase()),
    }),
  );
  const selected = Option.match(requestedIds, {
    onNone: () => (request.limit > 0 ? Array.take(named, request.limit) : named),
    onSome: (ids) => Array.filter(members, ({ userId }) => Array.contains(ids, userId)),
  });
  const notFound = Option.match(requestedIds, {
    onNone: () => [],
    onSome: (ids) => Array.filter(ids, (id) => !Array.some(members, ({ userId }) => userId === id)),
  });
  const pages = pipe(
    Array.chunksOf(selected, MAX_CHUNK_MEMBERS),
    Array.match({ onEmpty: () => [[]], onNonEmpty: (chunks) => chunks }),
  );

  return Array.map(pages, (page, index) => ({
    guild_id: request.guild_id,
    members: Array.map(page, (member) => wireMember(world, member)),
    chunk_index: index,
    chunk_count: pages.length,
    not_found: notFound,
    nonce: request.nonce,
  }));
});
