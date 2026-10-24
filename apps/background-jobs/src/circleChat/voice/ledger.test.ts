import { describe, expect, it } from "@effect/vitest";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Duration, Effect, Option } from "effect";
import { VOICE_QUIET, voiceSince, voiceTakenBy } from "./ledger.ts";
import {
  minutesBefore,
  seedVoiceConversation,
  seedVoiceHint,
  seedVoiceMessage,
  seedVoiceProactive,
  seedVoiceTurn,
  seedVoiceWhyNote,
  VOICE_MESSAGE_ID,
  VOICE_NOW,
  VOICE_POST_ID,
} from "./testFixtures.ts";
import { VoiceUnit } from "./types.ts";

const dbLayer = createAllDbsLayer({ seed: true });

const CONVERSATION = VoiceUnit.Conversation({ postId: VOICE_POST_ID });
const MESSAGE = VoiceUnit.Message({ messageId: VOICE_MESSAGE_ID });
const OTHER_MESSAGE_ID = "voice-other-message";
const OTHER_MESSAGE = VoiceUnit.Message({ messageId: OTHER_MESSAGE_ID });
const QUIET_SINCE = voiceSince(CONVERSATION, VOICE_NOW);
const EVER = voiceSince(MESSAGE, VOICE_NOW);

const takenBy = (unit: VoiceUnit) =>
  voiceTakenBy({ speaker: "ambient", unit, since: voiceSince(unit, VOICE_NOW) }).pipe(
    Effect.map((held) => Option.map(held, ({ by }) => by)),
  );

describe("voiceSince", () => {
  it("opens a thirty minute window on a conversation and covers all time on a message", () => {
    expect(Duration.toMillis(VOICE_QUIET)).toBe(30 * 60_000);
    expect(VOICE_NOW.getTime() - QUIET_SINCE.getTime()).toBe(Duration.toMillis(VOICE_QUIET));
    expect(EVER).toStrictEqual(new Date(0));
  });
});

describe("voiceTakenBy", () => {
  it.effect(
    "holds the conversation for an in-flight agent turn",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceTurn({
          id: "voice-turn-acting",
          postId: VOICE_POST_ID,
          status: "acting",
          createdAt: minutesBefore(2),
        });

        expect(
          yield* voiceTakenBy({ speaker: "ambient", unit: CONVERSATION, since: QUIET_SINCE }),
        ).toStrictEqual(Option.some({ by: "agent_turn", at: minutesBefore(2) }));
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts completed agent turns only when they posted something",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceTurn({
          id: "voice-turn-quiet",
          postId: VOICE_POST_ID,
          status: "completed",
          outcome: "quiet",
          createdAt: minutesBefore(6),
          completedAt: minutesBefore(5),
        });
        yield* seedVoiceTurn({
          id: "voice-turn-superseded",
          postId: VOICE_POST_ID,
          status: "completed",
          outcome: "superseded",
          createdAt: minutesBefore(6),
          completedAt: minutesBefore(5),
        });
        yield* seedVoiceTurn({
          id: "voice-turn-silent-failure",
          postId: VOICE_POST_ID,
          status: "completed",
          trigger: "implicit",
          outcome: "failed",
          createdAt: minutesBefore(6),
          completedAt: minutesBefore(5),
        });

        expect(yield* takenBy(CONVERSATION)).toStrictEqual(Option.none());

        yield* seedVoiceTurn({
          id: "voice-turn-failed-reply",
          postId: VOICE_POST_ID,
          status: "completed",
          trigger: "explicit",
          outcome: "failed",
          createdAt: minutesBefore(5),
          completedAt: minutesBefore(4),
        });

        expect(
          yield* voiceTakenBy({ speaker: "ambient", unit: CONVERSATION, since: QUIET_SINCE }),
        ).toStrictEqual(Option.some({ by: "agent_turn", at: minutesBefore(4) }));

        yield* seedVoiceTurn({
          id: "voice-turn-answer",
          postId: VOICE_POST_ID,
          status: "completed",
          trigger: "implicit",
          outcome: "answer",
          createdAt: minutesBefore(3),
          completedAt: minutesBefore(1),
        });

        expect(
          yield* voiceTakenBy({ speaker: "ambient", unit: CONVERSATION, since: QUIET_SINCE }),
        ).toStrictEqual(Option.some({ by: "agent_turn", at: minutesBefore(1) }));
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds a message an agent turn was asked about, and not its neighbour",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceMessage({ id: OTHER_MESSAGE_ID, postId: VOICE_POST_ID });
        yield* seedVoiceTurn({
          id: "voice-turn-mention",
          postId: VOICE_POST_ID,
          status: "completed",
          outcome: "reaction",
          sourceReplyId: VOICE_MESSAGE_ID,
          createdAt: minutesBefore(90),
          completedAt: minutesBefore(89),
        });

        expect(yield* takenBy(MESSAGE)).toStrictEqual(Option.some("agent_turn"));
        expect(yield* takenBy(OTHER_MESSAGE)).toStrictEqual(Option.none());
        expect(yield* takenBy(CONVERSATION)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds a conversation for a proactive post and a message for one anchored on it",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceMessage({ id: OTHER_MESSAGE_ID, postId: VOICE_POST_ID });
        yield* seedVoiceProactive({
          id: "voice-proactive-anchored",
          anchorMessageId: VOICE_MESSAGE_ID,
          createdAt: minutesBefore(120),
        });

        expect(yield* takenBy(MESSAGE)).toStrictEqual(Option.some("proactive"));
        expect(yield* takenBy(OTHER_MESSAGE)).toStrictEqual(Option.none());
        expect(yield* takenBy(CONVERSATION)).toStrictEqual(Option.none());

        yield* seedVoiceProactive({
          id: "voice-proactive-conversation",
          postId: VOICE_POST_ID,
          createdAt: minutesBefore(10),
        });

        expect(
          yield* voiceTakenBy({ speaker: "ambient", unit: CONVERSATION, since: QUIET_SINCE }),
        ).toStrictEqual(Option.some({ by: "proactive", at: minutesBefore(10) }));
        expect(
          yield* takenBy(VoiceUnit.Message({ messageId: "voice-proactive-conversation-message" })),
        ).toStrictEqual(Option.some("proactive"));
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds only the message a run steer note sits under, never its conversation",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceProactive({
          id: "voice-proactive-run-steer",
          kind: "run_steer",
          postId: VOICE_POST_ID,
          anchorMessageId: VOICE_MESSAGE_ID,
          createdAt: minutesBefore(2),
        });

        expect(yield* takenBy(CONVERSATION)).toStrictEqual(Option.none());
        expect(
          yield* voiceTakenBy({ speaker: "hint", unit: CONVERSATION, since: QUIET_SINCE }),
        ).toStrictEqual(Option.none());
        expect(yield* takenBy(MESSAGE)).toStrictEqual(Option.some("proactive"));
        expect(yield* voiceTakenBy({ speaker: "hint", unit: MESSAGE, since: EVER })).toStrictEqual(
          Option.some({ by: "proactive", at: minutesBefore(2) }),
        );
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds a message and its conversation for an answered hint only",
    () =>
      Effect.gen(function* () {
        const overlapTakenBy = (unit: VoiceUnit) =>
          voiceTakenBy({ speaker: "overlap", unit, since: voiceSince(unit, VOICE_NOW) });

        yield* seedVoiceConversation;
        yield* seedVoiceMessage({ id: OTHER_MESSAGE_ID, postId: VOICE_POST_ID });
        yield* seedVoiceHint({ replyId: OTHER_MESSAGE_ID, status: "failed" });
        yield* seedVoiceHint({
          replyId: VOICE_MESSAGE_ID,
          status: "none",
          updatedAt: minutesBefore(1),
        });

        expect(yield* overlapTakenBy(MESSAGE)).toStrictEqual(Option.none());
        expect(yield* overlapTakenBy(OTHER_MESSAGE)).toStrictEqual(Option.none());
        expect(yield* overlapTakenBy(CONVERSATION)).toStrictEqual(Option.none());

        yield* seedVoiceMessage({ id: "voice-answered-message", postId: VOICE_POST_ID });
        yield* seedVoiceHint({
          replyId: "voice-answered-message",
          status: "answered",
          updatedAt: minutesBefore(7),
        });

        expect(
          yield* overlapTakenBy(VoiceUnit.Message({ messageId: "voice-answered-message" })),
        ).toStrictEqual(Option.some({ by: "hint", at: minutesBefore(7) }));
        expect(yield* overlapTakenBy(CONVERSATION)).toStrictEqual(
          Option.some({ by: "hint", at: minutesBefore(7) }),
        );
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "lets the agent's own chime-in past an answered hint it has seen, and nobody else",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceHint({
          replyId: VOICE_MESSAGE_ID,
          status: "answered",
          updatedAt: minutesBefore(3),
        });

        expect(yield* takenBy(MESSAGE)).toStrictEqual(Option.none());
        expect(yield* takenBy(CONVERSATION)).toStrictEqual(Option.none());
        expect(
          yield* voiceTakenBy({ speaker: "why_note", unit: MESSAGE, since: EVER }),
        ).toStrictEqual(Option.some({ by: "hint", at: minutesBefore(3) }));
        expect(
          yield* voiceTakenBy({ speaker: "overlap", unit: CONVERSATION, since: QUIET_SINCE }),
        ).toStrictEqual(Option.some({ by: "hint", at: minutesBefore(3) }));
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a hint through while an unprompted turn is still deciding, not past a person's turn",
    () =>
      Effect.gen(function* () {
        const hintTakenBy = voiceTakenBy({
          speaker: "hint",
          unit: CONVERSATION,
          since: QUIET_SINCE,
        });

        yield* seedVoiceConversation;
        yield* seedVoiceTurn({
          id: "voice-turn-proactive-deciding",
          postId: VOICE_POST_ID,
          status: "pending",
          trigger: "proactive",
          createdAt: minutesBefore(1),
        });

        expect(yield* hintTakenBy).toStrictEqual(Option.none());
        expect(yield* takenBy(CONVERSATION)).toStrictEqual(Option.some("agent_turn"));

        yield* seedVoiceTurn({
          id: "voice-turn-person-deciding",
          postId: VOICE_POST_ID,
          status: "pending",
          trigger: "implicit",
          createdAt: minutesBefore(2),
        });

        expect(yield* hintTakenBy).toStrictEqual(
          Option.some({ by: "agent_turn", at: minutesBefore(2) }),
        );
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds a hint once an unprompted turn acts",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceTurn({
          id: "voice-turn-proactive-acting",
          postId: VOICE_POST_ID,
          status: "acting",
          trigger: "proactive",
          createdAt: minutesBefore(1),
        });

        expect(
          yield* voiceTakenBy({ speaker: "hint", unit: CONVERSATION, since: QUIET_SINCE }),
        ).toStrictEqual(Option.some({ by: "agent_turn", at: minutesBefore(1) }));
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds a message for a ready why note, never its conversation",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceMessage({ id: OTHER_MESSAGE_ID, postId: VOICE_POST_ID });
        yield* seedVoiceWhyNote({
          commentId: OTHER_MESSAGE_ID,
          url: "https://docs.bullmq.io/guide/skipped",
          status: "skipped",
        });
        yield* seedVoiceWhyNote({
          commentId: VOICE_MESSAGE_ID,
          url: "https://docs.bullmq.io/guide/ready",
          status: "ready",
          generatedAt: minutesBefore(3),
        });

        expect(
          yield* voiceTakenBy({ speaker: "ambient", unit: MESSAGE, since: EVER }),
        ).toStrictEqual(Option.some({ by: "why_note", at: minutesBefore(3) }));
        expect(yield* takenBy(OTHER_MESSAGE)).toStrictEqual(Option.none());
        expect(yield* takenBy(CONVERSATION)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a why-note through while a turn on the message is still deciding, but not once it acts",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceTurn({
          id: "voice-turn-deciding",
          postId: VOICE_POST_ID,
          status: "pending",
          sourceReplyId: VOICE_MESSAGE_ID,
          createdAt: minutesBefore(1),
        });

        expect(
          yield* voiceTakenBy({ speaker: "ambient", unit: MESSAGE, since: EVER }),
        ).toStrictEqual(Option.some({ by: "agent_turn", at: minutesBefore(1) }));
        expect(
          yield* voiceTakenBy({ speaker: "why_note", unit: MESSAGE, since: EVER }),
        ).toStrictEqual(Option.none());

        yield* seedVoiceTurn({
          id: "voice-turn-acting-on-message",
          postId: VOICE_POST_ID,
          status: "acting",
          sourceReplyId: VOICE_MESSAGE_ID,
          createdAt: minutesBefore(2),
        });

        expect(
          yield* voiceTakenBy({ speaker: "why_note", unit: MESSAGE, since: EVER }),
        ).toStrictEqual(Option.some({ by: "agent_turn", at: minutesBefore(2) }));
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores the caller's own row",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;

        const hint = yield* seedVoiceHint({
          replyId: VOICE_MESSAGE_ID,
          status: "answered",
          updatedAt: minutesBefore(2),
        });
        const turn = yield* seedVoiceTurn({
          id: "voice-turn-own",
          postId: VOICE_POST_ID,
          status: "acting",
          createdAt: minutesBefore(1),
        });

        expect(
          yield* voiceTakenBy({
            speaker: "overlap",
            unit: MESSAGE,
            since: EVER,
            own: { by: "hint", id: hint.id },
          }),
        ).toStrictEqual(Option.none());
        expect(
          yield* voiceTakenBy({
            speaker: "overlap",
            unit: CONVERSATION,
            since: QUIET_SINCE,
            own: { by: "agent_turn", id: turn.id },
          }),
        ).toStrictEqual(Option.some({ by: "hint", at: minutesBefore(2) }));
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );
});
