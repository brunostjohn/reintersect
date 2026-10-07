import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AUSTIN_MEMBER_ID } from "@reintersect/database/seedIds";
import { CUSTOM_REACTION_KEY_PREFIX } from "@reintersect/effect/schema";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import {
  createSourcePost,
  DiscordDeliveryTestLayer,
  deliverToDiscord,
  discordReplicaFor,
  HOST_TEAM_ID,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import { ApplyOutcome } from "#connect/types";

type ReactionFields = Partial<Prisma.TeamMessageBoardPostReactionUncheckedCreateInput>;

const reactOnPost = (postId: string, fields: ReactionFields) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostReaction.create({ data: { postId, emoji: "👍", ...fields } }),
  );

const postedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  const seeded = yield* setupDiscordConnection("launch");
  const bruno = yield* db.teamMember.create({
    data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
  });
  const austin = yield* db.teamMember.create({
    data: { teamId: HOST_TEAM_ID, memberId: AUSTIN_MEMBER_ID, role: "member" },
  });
  const { postId } = yield* createSourcePost({ text: "Shipping on Thursday." });

  yield* deliverToDiscord(postId, "insert");

  const { replica } = yield* discordReplicaFor(postId);

  return {
    ...seeded,
    postId,
    messageId: replica.chatMessageId ?? "",
    brunoTeamMemberId: bruno.id,
    austinTeamMemberId: austin.id,
  };
});

const emojiNames = (reactions: ReadonlyArray<{ readonly emoji: { readonly name: string } }>) =>
  Array.map(reactions, ({ emoji }) => emoji.name);

describe("applyReactionToDiscord", () => {
  it.effect("reacts as the bot with the same emoji on the mirrored message", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, postId, messageId, brunoTeamMemberId } = yield* postedConversation;
      const reaction = yield* reactOnPost(postId, { createdByTeamMemberId: brunoTeamMemberId });
      const outcome = yield* deliverToDiscord(reaction.id, "insert");
      const reactions = yield* emulator.reactions(channel.id, messageId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(emojiNames(reactions)).toEqual(["👍"]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("removes the bot's reaction only once no Reintersect reaction keeps it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, postId, messageId, brunoTeamMemberId, austinTeamMemberId } =
        yield* postedConversation;
      const fromBruno = yield* reactOnPost(postId, { createdByTeamMemberId: brunoTeamMemberId });
      const fromAustin = yield* reactOnPost(postId, { createdByTeamMemberId: austinTeamMemberId });

      yield* deliverToDiscord(fromBruno.id, "insert");
      yield* deliverToDiscord(fromAustin.id, "insert");
      yield* db.teamMessageBoardPostReaction.delete({ where: { id: fromBruno.id } });

      const kept = yield* deliverToDiscord(fromBruno.id, "delete");
      const whileKept = yield* emulator.reactions(channel.id, messageId);

      yield* db.teamMessageBoardPostReaction.delete({ where: { id: fromAustin.id } });

      const removed = yield* deliverToDiscord(fromAustin.id, "delete");
      const afterRemoval = yield* emulator.reactions(channel.id, messageId);

      expect(kept).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(emojiNames(whileKept)).toEqual(["👍"]);
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(afterRemoval).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("takes back only the bot's own reactions and leaves Discord people's alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people, postId, messageId, brunoTeamMemberId } = yield* postedConversation;
      const reaction = yield* reactOnPost(postId, { createdByTeamMemberId: brunoTeamMemberId });

      yield* deliverToDiscord(reaction.id, "insert");
      yield* emulator.react({
        as: people.grace.id,
        channelId: channel.id,
        messageId,
        emoji: "🎉",
      });
      yield* db.teamMessageBoardPostReaction.delete({ where: { id: reaction.id } });

      const removed = yield* deliverToDiscord(reaction.id, "delete");
      const reactions = yield* emulator.reactions(channel.id, messageId);
      const deletes = Array.filter(
        yield* emulator.requests,
        ({ method, path }) => method === "DELETE" && path.includes("/reactions/"),
      );

      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(emojiNames(reactions)).toEqual(["🎉"]);
      expect(Array.map(deletes, ({ path }) => decodeURIComponent(path))).toEqual([
        expect.stringContaining("/reactions/👍/@me"),
      ]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("skips custom emoji without calling Discord", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, postId, messageId, brunoTeamMemberId } = yield* postedConversation;
      const reaction = yield* reactOnPost(postId, {
        createdByTeamMemberId: brunoTeamMemberId,
        emoji: `${CUSTOM_REACTION_KEY_PREFIX}party-parrot`,
      });
      const outcome = yield* deliverToDiscord(reaction.id, "insert");
      const reactions = yield* emulator.reactions(channel.id, messageId);

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: "custom_emoji" }));
      expect(reactions).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});
