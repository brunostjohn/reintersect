import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
import { Array, Effect, Option } from "effect";
import { UNPROMPTED_ADDRESS } from "#circleAgent/promptSections";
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
      expect(Option.map(loopIn.context.speaker, ({ memberId }) => memberId)).toStrictEqual(
        Option.some("member-ines"),
      );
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

  it.effect("heads thread replies the way the loader does", () =>
    Effect.gen(function* () {
      const tripwire = yield* promptFor("78-tripwire-reopens-decision");

      expect(tripwire.message).toContain(
        "### Priya Venkat (member) at 2026-09-21T09:04:00.000Z (reply-eval-source) [the anchor]",
      );
      expect(tripwire.message).toContain(
        "### Omar Haddad (member) at 2026-09-21T09:00:00.000Z (reply-eval-1)",
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect(
    "heads a prompted brief with the conversation and circle ids the way the loader does",
    () =>
      Effect.gen(function* () {
        const callTranscript = yield* promptFor("63-read-call-transcript");
        const tripwire = yield* promptFor("78-tripwire-reopens-decision");

        expect(callTranscript.message).toContain(
          "Conversation (id post-eval, https://app.reintersect.com/circles/circle-eval/conversation/post-eval) in Circle Harbor Payments (id circle-eval, https://app.reintersect.com/circles/circle-eval).\n\nConversation: Retry budget for the payout webhooks",
        );
        expect(tripwire.message).not.toContain("Conversation (id post-eval");
      }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("builds an unprompted turn with no requester and the agent reader", () =>
    Effect.gen(function* () {
      const tripwire = yield* promptFor("78-tripwire-reopens-decision");

      expect(Option.isNone(tripwire.context.speaker)).toBe(true);
      expect(tripwire.context.reader.memberId).toBe(CIRCLE_AGENT_ACTOR_ID);
      expect(tripwire.context.capabilities.pin).toBe(false);
      expect(tripwire.context.source.text).toBe("");
      expect(tripwire.instructions).toContain(UNPROMPTED_ADDRESS);
      expect(tripwire.instructions).toContain(
        "End the turn by calling exactly one outcome tool: Reply or StayQuiet.",
      );
      expect(tripwire.message).toContain("<reason>");
      expect(tripwire.message).toContain("People you may bring in:");
      expect(tripwire.message).toContain('id="member-tomasz"');
      expect(tripwire.message).not.toContain("## Request from");
      expect(
        Option.map(tripwire.context.unprompted, ({ citations }) => citations.length),
      ).toStrictEqual(Option.some(2));
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("feeds overlap, routine and watch origins into their material tags", () =>
    Effect.gen(function* () {
      const overlap = yield* promptFor("84-overlap-opener-drivers-cards");
      const routine = yield* promptFor("86-routine-digest-with-news");
      const watch = yield* promptFor("88-watch-match-items");

      expect(overlap.instructions).toContain("OpenSharedConversation");
      expect(overlap.message).toContain("<overlap>");
      expect(overlap.message).toContain(
        "https://app.reintersect.com/circles/platform-reliability/conversation/post-platform-jitter",
      );
      expect(
        Option.map(overlap.context.unprompted, ({ mentionable }) =>
          Array.map(mentionable, ({ memberId }) => memberId),
        ),
      ).toStrictEqual(Option.some(["member-tomasz", "member-lena"]));
      expect(routine.message).toContain("<routine>");
      expect(routine.message).toContain("Monday open questions");
      expect(watch.message).toContain("<watch>");
      expect(watch.message).toContain(
        "https://app.reintersect.com/circles/support/conversation/post-northwind-dispute",
      );
      expect(watch.message).not.toContain("signed delivery receipt");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect(
    "puts a fixture's hint under <hint> and under the anchor reply, as production does",
    () =>
      Effect.gen(function* () {
        const hinted = yield* promptFor("98-hint-partial-adds-the-rest");
        const plain = yield* promptFor("80-who-knows-mentions-candidate");

        expect(hinted.message).toContain(
          "<hint>\nMastercard gives 45 days from the chargeback date to submit evidence.\n\nSources:\n- Chargeback runbook review (https://app.reintersect.com/circles/circle-eval/conversation/post-chargeback-runbook)\n</hint>",
        );
        expect(hinted.message).toContain(
          "↳ Reintersect's hint under this message, not the author's words: \"Mastercard gives 45 days from the chargeback date to submit evidence.\"",
        );
        expect(plain.message).not.toContain("<hint>");
        expect(plain.message).not.toContain("Reintersect's hint under this message");
      }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("offers SetConversationStatus on a mention with the circle's own statuses", () =>
    Effect.gen(function* () {
      const mentioned = yield* promptFor("104-status-mentioned-to-doing");
      const current = yield* promptFor("103-status-current-to-done");

      expect(mentioned.instructions).toContain("change it with SetConversationStatus");
      expect(mentioned.message).toContain("<statuses>");
      expect(mentioned.message).toContain(
        "- Blocked on legal (id status-blocked-legal, a kind of Waiting on)",
      );
      expect(mentioned.message).toContain('id="post-pricing-page"');
      expect(current.instructions).toContain("change it with SetConversationStatus");
      expect(current.message).not.toContain("<statuses>");
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
