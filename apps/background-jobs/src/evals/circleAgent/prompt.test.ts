import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import { readAllCircleAgentFixtures } from "#evals/circleAgent/fixtures";
import { circleAgentEvalPrompt } from "#evals/circleAgent/prompt";

const CORPUS = `${import.meta.dirname}/fixtures`;

const promptFor = (name: string) =>
  Effect.gen(function* () {
    const fixtures = yield* readAllCircleAgentFixtures(CORPUS);

    const fixture = yield* Array.findFirst(fixtures, (candidate) => candidate.name === name);

    return yield* circleAgentEvalPrompt(fixture);
  });

describe("circleAgentEvalPrompt", () => {
  it.effect("feeds the fixture room into the production context", () =>
    Effect.gen(function* () {
      const emojiRoom = yield* promptFor("45-emoji-room-congrats");
      const plainRoom = yield* promptFor("46-plain-room-congrats");
      const owner = yield* promptFor("52-pin-by-owner");
      const member = yield* promptFor("53-pin-by-member");
      const loopIn = yield* promptFor("54-loop-in-teammate");
      const photo = yield* promptFor("57-photo-in-request");

      expect(emojiRoom.context.emoji.cap).toBe(2);
      expect(emojiRoom.context.emoji.legend).toContain("party_parrot");
      expect(Array.map(emojiRoom.context.emoji.usable, ({ name }) => name)).toContain("shipit");
      expect(
        Option.map(emojiRoom.context.thread, ({ replies }) => replies[2]?.reactions),
      ).toStrictEqual(
        Option.some([
          { emoji: "🎉", count: 2, names: ["Dara Lindqvist", "Omar Haddad"], fromPeople: true },
          { emoji: ":party_parrot:", count: 1, names: ["Tomasz Rehak"], fromPeople: true },
        ]),
      );
      expect(plainRoom.context.emoji.cap).toBe(0);
      expect(owner.context.capabilities.pin).toBe(true);
      expect(member.context.capabilities.pin).toBe(false);
      expect(loopIn.context.member.memberId).toBe("member-ines");
      expect(loopIn.context.roster.members).toContainEqual({
        memberId: "member-theo",
        name: "Theo Marchetti",
      });
      expect(photo.message).toContain('<Image assetId="asset-eu-whiteboard"');
      expect(
        Array.map(photo.context.requestImages, ({ assetId, mediaType }) => ({
          assetId,
          mediaType,
        })),
      ).toStrictEqual([{ assetId: "asset-eu-whiteboard", mediaType: "image/png" }]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
