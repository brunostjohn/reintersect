import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CallNotFoundError } from "#ai/calls/index";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { GetCallLive } from "#ai/tools/getCall";
import { GetCallsLive } from "#ai/tools/getCalls";
import { ReadCallChatLive } from "#ai/tools/readCallChat";
import { ReadCallTranscriptLive } from "#ai/tools/readCallTranscript";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import {
  BROKEN_CHAT_BODY,
  chatBody,
  MENTION_LINK_CHAT_BODY,
  MENTION_LINK_CHAT_TEXT,
} from "#calls/chatTextFixtures";

const TEST_TIMEOUT = { timeout: 30_000 };

const CALL_ID = "agent-read-call";

const POST_ID = `${CALL_ID}-post`;

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const seedSummarisedCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedCall({ callId: CALL_ID, processingStatus: "ready" });

  const session = yield* seedListenSession({
    callId: CALL_ID,
    startedAt: new Date("2026-09-22T10:00:00.000Z"),
  });

  yield* seedSegments({
    callId: CALL_ID,
    listenSessionId: session.id,
    transcriptVersion: 0,
    participantId: `${CALL_ID}-fabia`,
    trackSid: "track-fabia",
    lines: [
      { startMs: 61_000, endMs: 64_000, text: "Friday is too early for the search rewrite." },
      { startMs: 65_000, endMs: 68_000, text: "Let's ship it on the sixth instead." },
      { startMs: 70_000, endMs: 72_000, text: "I'll tell support." },
    ],
  });
  yield* db.callChatMessage.createMany({
    data: [
      {
        callId: CALL_ID,
        participantId: `${CALL_ID}-guest`,
        body: chatBody("Works for us."),
        createdAt: new Date("2026-09-22T10:02:00.000Z"),
      },
      {
        callId: CALL_ID,
        participantId: `${CALL_ID}-guest`,
        body: MENTION_LINK_CHAT_BODY,
        createdAt: new Date("2026-09-22T10:03:00.000Z"),
      },
      {
        callId: CALL_ID,
        participantId: `${CALL_ID}-guest`,
        body: BROKEN_CHAT_BODY,
        createdAt: new Date("2026-09-22T10:04:00.000Z"),
      },
    ],
  });
  yield* db.call.update({
    where: { id: CALL_ID },
    data: {
      summaryTranscriptVersion: 0,
      summary: {
        schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
        headline: "The search rewrite ships on the sixth.",
        overview: { text: "They moved the ship date.", cites: ["s0", "s1"] },
        purposes: ["decide"],
        counterpart: null,
        nextSteps: [{ owner: "m2", text: "Tell support", due: null, cites: ["s2"] }],
        topics: [
          {
            title: "Ship date",
            purpose: "decide",
            items: [
              { _tag: "agreement", text: "Ship the search rewrite on the sixth.", cites: ["s1"] },
            ],
          },
        ],
      },
    },
  });
});

const asBruno = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provideService(CurrentUser, BRUNO));

describe("call read tools", () => {
  it.live(
    "list, open and read a call in a circle the member belongs to",
    () =>
      Effect.gen(function* () {
        yield* seedSummarisedCall;

        const listed = yield* asBruno(GetCallsLive({ conversationId: POST_ID }));
        const opened = yield* asBruno(GetCallLive({ callId: CALL_ID }));
        const page = yield* asBruno(ReadCallTranscriptLive({ callId: CALL_ID, limit: 2 }));
        const around = yield* asBruno(ReadCallTranscriptLive({ callId: CALL_ID, aroundSeq: 2 }));
        const chat = yield* asBruno(ReadCallChatLive({ callId: CALL_ID }));

        expect(listed.text).toContain(`(call id ${CALL_ID}): ended, held 2026-09-22 10:00 UTC`);
        expect(listed.text).toContain("Greta Guest (guest)");
        expect(listed.text).toContain("Summary: The search rewrite ships on the sixth.");
        expect(opened.text).toContain(
          "### Agreed on the call (not a Decision)\n- Ship the search rewrite on the sixth. [s1]",
        );
        expect(opened.text).toMatch(/### Next steps\n- Fabia[^:]*: Tell support \[s2\]/u);
        expect(opened.text).toContain("Transcript: 3 segments, s0 to s2.");
        expect(page.text).toMatch(/Fabia[^(]*\(1:01\) \[s0\]: Friday is too early/u);
        expect(page.text).not.toContain("I'll tell support.");
        expect(page.nextFromSeq).toBe(2);
        expect(around.text).toContain("[s2]: I'll tell support.");
        expect(chat.text).toContain("Greta Guest");
        expect(chat.text).toContain("Works for us.");
        expect(chat.text).toContain(MENTION_LINK_CHAT_TEXT);
        expect(chat.text).not.toContain('"type":"doc"');
        expect(chat.text).not.toContain(BROKEN_CHAT_BODY);
        expect(chat.nextCursor).toBeUndefined();
      }).pipe(Effect.provide(CallTestLayer)),
    TEST_TIMEOUT,
  );

  it.live(
    "hides a call from a circle agent whose audience does not include its circle",
    () =>
      Effect.gen(function* () {
        yield* seedSummarisedCall;

        const exit = yield* asBruno(GetCallLive({ callId: CALL_ID })).pipe(
          Effect.provideService(
            ToolAudience,
            Audience.Circle({
              circleId: FRENS_TEAM_ID,
              allowedCircleIds: [FRENS_TEAM_ID],
              sourcePostId: "post-elsewhere",
              sourceReplyId: Option.none(),
            }),
          ),
          Effect.flip,
        );
        const inAudience = yield* asBruno(GetCallLive({ callId: CALL_ID })).pipe(
          Effect.provideService(
            ToolAudience,
            Audience.Circle({
              circleId: ALL_HANDS_TEAM_ID,
              allowedCircleIds: [ALL_HANDS_TEAM_ID],
              sourcePostId: POST_ID,
              sourceReplyId: Option.none(),
            }),
          ),
        );

        expect(exit).toBeInstanceOf(CallNotFoundError);
        expect(inAudience.text).toContain("## Search rewrite ship date");
      }).pipe(Effect.provide(CallTestLayer)),
    TEST_TIMEOUT,
  );
});
