import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Array, Effect } from "effect";
import { createAllDbsLayer, queryJoins, runZQL } from "#__test__/index";
import { type CallRecapSegmentRow, callRecapQueries } from "#queries/callRecap";

type CallStatus = "live" | "ended";

interface RecapContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const SEGMENTS = 5;

const SPOKEN_AT_MS = [0, 1000, 3000, 2000, 2000];

const STARTED_AT = Date.UTC(2026, 8, 22, 15, 0);

interface SeedRecapOptions {
  postId: string;
  teamId: string;
  status: CallStatus;
}

const seedRecap = Effect.fn("test.seedRecap")(function* ({
  postId,
  teamId,
  status,
}: SeedRecapOptions) {
  const db = yield* PrismaService;
  const callId = createId();

  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status,
      transcriptVersion: 1,
      shareToken: callId,
      roomName: `call_${callId}`,
    },
  });

  const participant = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "member",
      identity: `member:${BRUNO_MEMBER_ID}`,
      memberId: BRUNO_MEMBER_ID,
    },
  });
  const guest = yield* db.callParticipant.create({
    data: { callId, kind: "guest", identity: "guest:visitor", guestName: "Priya" },
  });
  const session = yield* db.callListenSession.create({
    data: { callId, runId: createId(), startedAt: new Date(STARTED_AT) },
  });

  const segment = (transcriptVersion: number, seq: number) => ({
    callId,
    transcriptVersion,
    seq,
    participantId: participant.id,
    listenSessionId: session.id,
    trackSid: "TR_audio",
    startMs: SPOKEN_AT_MS[seq] ?? seq * 1000,
    endMs: (SPOKEN_AT_MS[seq] ?? seq * 1000) + 900,
    text: `v${transcriptVersion} line ${seq}`,
    wordCount: 3,
  });

  yield* db.callTranscriptSegment.createMany({
    data: [...Array.makeBy(SEGMENTS, (seq) => segment(1, SEGMENTS - 1 - seq)), segment(0, 0)],
  });

  const first = yield* db.callChatMessage.create({
    data: {
      callId,
      participantId: guest.id,
      body: "{}",
      createdAt: new Date(STARTED_AT + 60_000),
    },
  });
  const second = yield* db.callChatMessage.create({
    data: {
      callId,
      participantId: participant.id,
      body: "{}",
      createdAt: new Date(STARTED_AT + 30_000),
    },
  });

  yield* db.callChatReaction.createMany({
    data: [
      { callId, messageId: first.id, participantId: participant.id, emoji: "👍" },
      { callId, messageId: first.id, participantId: guest.id, emoji: "🎉" },
    ],
  });

  return { callId, firstMessageId: first.id, secondMessageId: second.id };
});

interface TranscriptOptions {
  ctx: RecapContext;
  callId: string;
  teamId?: string;
  transcriptVersion?: number;
}

const transcriptFor = ({
  ctx,
  callId,
  teamId = ALL_HANDS_TEAM_ID,
  transcriptVersion = 1,
}: TranscriptOptions) =>
  runZQL(
    callRecapQueries.transcriptSegments.fn({
      args: { callId, teamId, transcriptVersion, dir: "forward", limit: 50, start: null },
      ctx,
    }),
  );

interface PageFromOptions {
  readonly callId: string;
  readonly from: CallRecapSegmentRow;
  readonly dir: "forward" | "backward";
  readonly inclusive?: boolean;
}

const pageFrom = ({ callId, from, dir, inclusive }: PageFromOptions) =>
  runZQL(
    callRecapQueries.transcriptSegments.fn({
      args: {
        callId,
        teamId: ALL_HANDS_TEAM_ID,
        transcriptVersion: 1,
        dir,
        limit: 2,
        start: { id: from.id, startMs: from.startMs, seq: from.seq },
        ...(inclusive === undefined ? {} : { inclusive }),
      },
      ctx: fabiaCtx,
    }),
  );

const chatFor = (ctx: RecapContext, callId: string, teamId = ALL_HANDS_TEAM_ID) =>
  runZQL(
    callRecapQueries.chatMessages.fn({
      args: { callId, teamId, dir: "forward", limit: 50, start: null },
      ctx,
    }),
  );

const sandboxContextFor = Effect.fn("test.sandboxContextFor")(function* (userId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId };
});

const seedAllHandsRecap = () =>
  seedRecap({ postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID, status: "ended" });

describe("callRecap.transcriptSegments", () => {
  it.effect(
    "returns a circle member the served version's segments in spoken order",
    Effect.fn(
      function* () {
        const { callId } = yield* seedAllHandsRecap();

        const segments = yield* transcriptFor({ ctx: fabiaCtx, callId });
        const earlier = yield* transcriptFor({ ctx: fabiaCtx, callId, transcriptVersion: 0 });

        expect(segments.map(({ seq }) => seq)).toStrictEqual([0, 1, 3, 4, 2]);
        expect(segments.every(({ transcriptVersion }) => transcriptVersion === 1)).toBe(true);
        expect(earlier.map(({ text }) => text)).toStrictEqual(["v0 line 0"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "pages forward and backward across segments spoken at the same moment",
    Effect.fn(
      function* () {
        const { callId } = yield* seedAllHandsRecap();
        const all = yield* transcriptFor({ ctx: fabiaCtx, callId });
        const third = all.find(({ seq }) => seq === 3);
        const fourth = all.find(({ seq }) => seq === 4);

        expect(third?.startMs).toBe(fourth?.startMs);
        if (third === undefined || fourth === undefined) return;

        const forward = yield* pageFrom({ callId, from: third, dir: "forward" });
        const backward = yield* pageFrom({ callId, from: fourth, dir: "backward" });
        const inclusive = yield* pageFrom({ callId, from: third, dir: "forward", inclusive: true });

        expect(forward.map(({ seq }) => seq)).toStrictEqual([4, 2]);
        expect(backward.map(({ seq }) => seq)).toStrictEqual([3, 1]);
        expect(inclusive.map(({ seq }) => seq)).toStrictEqual([3, 4]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "resolves one segment by seq and the cited seqs only",
    Effect.fn(
      function* () {
        const { callId } = yield* seedAllHandsRecap();
        const args = { callId, teamId: ALL_HANDS_TEAM_ID, transcriptVersion: 1 };

        const one = yield* runZQL(
          callRecapQueries.transcriptSegment.fn({ args: { ...args, seq: 3 }, ctx: fabiaCtx }),
        );
        const missing = yield* runZQL(
          callRecapQueries.transcriptSegment.fn({ args: { ...args, seq: 99 }, ctx: fabiaCtx }),
        );
        const cited = yield* runZQL(
          callRecapQueries.citedSegments.fn({
            args: { ...args, seqs: [4, 0, 99] },
            ctx: fabiaCtx,
          }),
        );

        expect(one?.text).toBe("v1 line 3");
        expect(missing).toBeUndefined();
        expect(cited.map(({ seq, startMs }) => [seq, startMs])).toStrictEqual([
          [0, 0],
          [4, 2000],
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns the asked voices' segments in transcript order and nothing outside the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId } = yield* seedAllHandsRecap();
        const { callId: frensCallId } = yield* seedRecap({
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "ended",
        });

        const seedVoiceLines = Effect.fn("test.seedVoiceLines")(function* (forCallId: string) {
          const device = yield* db.callParticipant.findFirstOrThrow({
            where: { callId: forCallId, kind: "member" },
            select: { id: true },
          });
          const voice = yield* db.callParticipant.create({
            data: {
              callId: forCallId,
              kind: "voice",
              identity: `voice:${device.id}:0`,
              deviceParticipantId: device.id,
              voiceIndex: 0,
              voiceResolution: "unknown",
            },
            select: { id: true },
          });
          const session = yield* db.callListenSession.create({
            data: { callId: forCallId, runId: createId(), startedAt: new Date(STARTED_AT) },
          });

          yield* db.callTranscriptSegment.createMany({
            data: Array.map([12, 10], (seq) => ({
              callId: forCallId,
              transcriptVersion: 1,
              seq,
              participantId: voice.id,
              listenSessionId: session.id,
              trackSid: "TR_room",
              startMs: seq * 1000,
              endMs: seq * 1000 + 900,
              text: `voice line ${seq}`,
              wordCount: 3,
            })),
          });

          return voice.id;
        });

        const voiceId = yield* seedVoiceLines(callId);
        const frensVoiceId = yield* seedVoiceLines(frensCallId);

        const heard = yield* runZQL(
          callRecapQueries.voiceSegments.fn({
            args: {
              callId,
              teamId: ALL_HANDS_TEAM_ID,
              transcriptVersion: 1,
              participantIds: [voiceId],
            },
            ctx: fabiaCtx,
          }),
        );
        const outsider = yield* runZQL(
          callRecapQueries.voiceSegments.fn({
            args: {
              callId: frensCallId,
              teamId: FRENS_TEAM_ID,
              transcriptVersion: 1,
              participantIds: [frensVoiceId],
            },
            ctx: fabiaCtx,
          }),
        );

        expect(
          heard.map(({ participantId, seq, text }) => [participantId, seq, text]),
        ).toStrictEqual([
          [voiceId, 10, "voice line 10"],
          [voiceId, 12, "voice line 12"],
        ]);
        expect(outsider).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing outside the circle, in another workspace or with the wrong circle",
    Effect.fn(
      function* () {
        const { callId: frensCallId } = yield* seedRecap({
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "ended",
        });
        const { callId } = yield* seedAllHandsRecap();
        const sandboxCtx = yield* sandboxContextFor(BRUNO_USER_ID);

        const frens = { callId: frensCallId, teamId: FRENS_TEAM_ID };

        const member = yield* transcriptFor({ ctx: brunoCtx, ...frens });
        const outsider = yield* transcriptFor({ ctx: fabiaCtx, ...frens });
        const otherWorkspace = yield* transcriptFor({ ctx: sandboxCtx, callId });
        const wrongCircle = yield* transcriptFor({ ctx: brunoCtx, callId, teamId: FRENS_TEAM_ID });

        expect(member).toHaveLength(SEGMENTS);
        expect(outsider).toStrictEqual([]);
        expect(otherWorkspace).toStrictEqual([]);
        expect(wrongCircle).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing once the member is deactivated or leaves the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId } = yield* seedAllHandsRecap();

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const leftCircle = yield* transcriptFor({ ctx: fabiaCtx, callId });

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        const deactivated = yield* transcriptFor({ ctx: brunoCtx, callId });

        expect(leftCircle).toStrictEqual([]);
        expect(deactivated).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing while the call is still live",
    Effect.fn(
      function* () {
        const { callId } = yield* seedRecap({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
          status: "live",
        });

        expect(yield* transcriptFor({ ctx: fabiaCtx, callId })).toStrictEqual([]);
        expect(yield* chatFor(fabiaCtx, callId)).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("callRecap.chatMessages", () => {
  it.effect(
    "returns a circle member the chat in time order with whole-message reactions",
    Effect.fn(
      function* () {
        const { callId, firstMessageId, secondMessageId } = yield* seedAllHandsRecap();

        const chat = yield* chatFor(fabiaCtx, callId);
        const one = yield* runZQL(
          callRecapQueries.chatMessage.fn({
            args: { callId, teamId: ALL_HANDS_TEAM_ID, messageId: firstMessageId },
            ctx: fabiaCtx,
          }),
        );

        expect(chat.map(({ id }) => id)).toStrictEqual([secondMessageId, firstMessageId]);
        expect(chat[1]?.reactions.map(({ emoji }) => emoji)).toStrictEqual(["👍", "🎉"]);
        expect(one?.id).toBe(firstMessageId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "pages from a createdAt cursor",
    Effect.fn(
      function* () {
        const { callId, firstMessageId, secondMessageId } = yield* seedAllHandsRecap();
        const db = yield* PrismaService;
        const second = yield* db.callChatMessage.findUniqueOrThrow({
          where: { id: secondMessageId },
        });

        const next = yield* runZQL(
          callRecapQueries.chatMessages.fn({
            args: {
              callId,
              teamId: ALL_HANDS_TEAM_ID,
              dir: "forward",
              limit: 1,
              start: { id: second.id, createdAt: second.createdAt.getTime() },
            },
            ctx: fabiaCtx,
          }),
        );

        expect(next.map(({ id }) => id)).toStrictEqual([firstMessageId]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing outside the circle or in another workspace",
    Effect.fn(
      function* () {
        const { callId: frensCallId } = yield* seedRecap({
          postId: testPostId(0),
          teamId: FRENS_TEAM_ID,
          status: "ended",
        });
        const { callId, firstMessageId } = yield* seedAllHandsRecap();
        const sandboxCtx = yield* sandboxContextFor(BRUNO_USER_ID);

        const outsider = yield* chatFor(fabiaCtx, frensCallId, FRENS_TEAM_ID);
        const otherWorkspace = yield* chatFor(sandboxCtx, callId);
        const hiddenOne = yield* runZQL(
          callRecapQueries.chatMessage.fn({
            args: { callId, teamId: ALL_HANDS_TEAM_ID, messageId: firstMessageId },
            ctx: sandboxCtx,
          }),
        );

        expect(outsider).toStrictEqual([]);
        expect(otherWorkspace).toStrictEqual([]);
        expect(hiddenOne).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("callRecap plan", () => {
  it("gates segments and chat on the call with a plain exists pinned by id, never a scalar", () => {
    const call = { callId: "call-1", teamId: ALL_HANDS_TEAM_ID };
    const page = { dir: "forward", limit: 50, start: null } as const;
    const gates = [
      [
        queryJoins(
          callRecapQueries.transcriptSegments.fn({
            args: { ...call, transcriptVersion: 1, ...page },
            ctx: brunoCtx,
          }),
        ),
        "callTranscriptSegment>call",
      ],
      [
        queryJoins(callRecapQueries.chatMessages.fn({ args: { ...call, ...page }, ctx: brunoCtx })),
        "callChatMessage>call",
      ],
    ] as const;

    for (const [joins, path] of gates) {
      const gate = joins.find((join) => join.path === path);

      expect(gate?.scalar).toBeUndefined();
      expect(gate?.pins).toContain("id");
    }
  });
});
