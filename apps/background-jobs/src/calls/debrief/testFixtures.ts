import type { CallSummary } from "@reintersect/calls";
import { normalizeEntityName } from "@reintersect/agent-memory";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, pipe } from "effect";
import { circleDebriefCall, DEBRIEF_CALL_SELECT } from "./reads";

export const DEBRIEF_CALL_ID = "debriefcall";
const DEBRIEF_POST_ID = "debriefcall-post";
export const EARLIER_CALL_ID = "debriefearlier";
const EARLIER_POST_ID = "debriefearlier-post";
const HELD_AT = new Date("2026-09-29T14:00:00.000Z");
export const SUMMARY_AT = new Date("2026-09-29T15:00:00.000Z");
export const EARLIER_AT = new Date("2026-09-02T15:00:00.000Z");
const GUEST_EMAIL = "alex@northwind.example";

export const vendorSummary = (overrides: Partial<CallSummary> = {}): CallSummary => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Northwind pricing and the SOC 2 report",
  overview: {
    text: "Northwind shared the new seat price and the SOC 2 timeline.",
    cites: ["s1"],
  },
  purposes: ["assess"],
  counterpart: { name: "Northwind" },
  nextSteps: [
    { text: "Share the pilot scope with Northwind.", owner: "m1", due: null, cites: ["s3"] },
  ],
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        {
          _tag: "figure",
          label: "Seat price",
          value: "$18 per seat per month",
          statedBy: "g1",
          cites: ["s2"],
        },
        {
          _tag: "figure",
          label: "Monthly churn",
          value: "2%",
          statedBy: "m1",
          cites: ["s4"],
        },
      ],
    },
  ],
  ...overrides,
});

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const SEGMENTS = [
  "Thanks for making time, Alex.",
  "The seat price is now eighteen dollars per seat per month.",
  "We'll share the pilot scope with you this week.",
  "Our monthly churn is two percent.",
];

interface SeedDebriefCallOptions {
  readonly summary: CallSummary;
  readonly guest?: boolean;
  readonly consistencyChecks?: boolean;
  readonly registry?: boolean;
}

export const seedDebriefCall = Effect.fn("test.seedDebriefCall")(function* ({
  summary,
  guest = true,
  consistencyChecks = false,
  registry = true,
}: SeedDebriefCallOptions) {
  const db = yield* PrismaService;

  yield* db.organization.update({
    where: { id: REINTERSECT_ORG_ID },
    data: { callConsistencyChecks: consistencyChecks },
  });

  yield* Effect.forEach(
    [
      { id: EARLIER_POST_ID, title: "Northwind intro" },
      { id: DEBRIEF_POST_ID, title: "Northwind pricing" },
    ],
    ({ id, title }) =>
      db.teamMessageBoardPost.create({
        data: {
          id,
          authorId: BRUNO_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          title: doc(title),
          content: doc(`Notes for ${title}. Budget is fixed for this quarter.`),
        },
      }),
    { discard: true },
  );

  yield* db.call.create({
    data: {
      id: EARLIER_CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: EARLIER_POST_ID,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      processingStatus: "ready",
      title: "Northwind intro",
      shareToken: `${EARLIER_CALL_ID}-share`,
      roomName: `call_${EARLIER_CALL_ID}`,
      startedAt: EARLIER_AT,
      participants: {
        create: {
          id: `${EARLIER_CALL_ID}-alex`,
          kind: "guest",
          identity: "guest:alex-earlier",
          guestName: "Alex Kim",
          guestEmail: "Alex@Northwind.example",
          firstJoinedAt: EARLIER_AT,
        },
      },
    },
  });
  yield* db.call.create({
    data: {
      id: DEBRIEF_CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: DEBRIEF_POST_ID,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      processingStatus: "ready",
      title: "Northwind pricing",
      shareToken: `${DEBRIEF_CALL_ID}-share`,
      roomName: `call_${DEBRIEF_CALL_ID}`,
      startedAt: HELD_AT,
      timelineOriginMs: BigInt(HELD_AT.getTime()),
      transcriptVersion: 1,
      summary,
      summaryAt: SUMMARY_AT,
      summaryTranscriptVersion: 1,
      participants: {
        create: [
          {
            id: `${DEBRIEF_CALL_ID}-bruno`,
            kind: "member",
            identity: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
            firstJoinedAt: HELD_AT,
          },
          ...(guest
            ? [
                {
                  id: `${DEBRIEF_CALL_ID}-alex`,
                  kind: "guest" as const,
                  identity: "guest:alex",
                  guestName: "Alex Kim",
                  guestEmail: GUEST_EMAIL,
                  firstJoinedAt: new Date(HELD_AT.getTime() + 30_000),
                },
              ]
            : []),
        ],
      },
    },
  });
  yield* db.callListenSession.create({
    data: {
      id: `${DEBRIEF_CALL_ID}-listen`,
      callId: DEBRIEF_CALL_ID,
      runId: `${DEBRIEF_CALL_ID}-run`,
      startedAt: HELD_AT,
    },
  });
  yield* db.callTranscriptSegment.createMany({
    data: Array.map(SEGMENTS, (text, index) => ({
      callId: DEBRIEF_CALL_ID,
      transcriptVersion: 1,
      seq: index + 1,
      participantId: index === 1 && guest ? `${DEBRIEF_CALL_ID}-alex` : `${DEBRIEF_CALL_ID}-bruno`,
      listenSessionId: `${DEBRIEF_CALL_ID}-listen`,
      trackSid: `track-${index}`,
      startMs: index * 5000,
      endMs: index * 5000 + 4000,
      text,
      wordCount: text.split(" ").length,
    })),
  });

  if (!(guest && registry)) return;

  yield* db.callCounterpart.create({
    data: {
      id: "northwindcounterpart",
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      domain: "northwind.example",
      name: "Northwind",
      normalizedName: "northwind",
      firstCallAt: EARLIER_AT,
      lastCallAt: HELD_AT,
      callCount: 2,
      contacts: {
        create: {
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          email: GUEST_EMAIL,
          name: "Alex Kim",
          lastCallAt: HELD_AT,
        },
      },
    },
  });
});

type MemorySourceFixture = "earlier" | "this" | "both";

interface SeedMemoryOptions {
  readonly id: string;
  readonly kind: "commitment" | "decision" | "work_state" | "knowledge";
  readonly text: string;
  readonly tag?: string | null;
  readonly organisations?: readonly string[];
  readonly others?: readonly string[];
  readonly source?: MemorySourceFixture;
  readonly teamId?: string;
  readonly dueAt?: Date | null;
  readonly keptAt?: Date | null;
  readonly forgottenAt?: Date | null;
  readonly supersededById?: string | null;
}

const provenanceFor = (id: string, source: MemorySourceFixture) =>
  pipe(
    [
      {
        included: source !== "this",
        callId: EARLIER_CALL_ID,
        postId: EARLIER_POST_ID,
        at: EARLIER_AT,
      },
      {
        included: source !== "earlier",
        callId: DEBRIEF_CALL_ID,
        postId: DEBRIEF_POST_ID,
        at: HELD_AT,
      },
    ],
    Array.filter(({ included }) => included),
    Array.map(({ callId, postId, at }) => ({
      sourceKind: "call" as const,
      sourceKey: `call:${callId}:v1:${id}`,
      callId,
      postId,
      callTranscriptVersion: 1,
      observedAt: at,
    })),
  );

export const seedMemory = Effect.fn("test.seedMemory")(function* ({
  id,
  kind,
  text,
  tag = null,
  organisations = [],
  others = [],
  source = "earlier",
  teamId = ALL_HANDS_TEAM_ID,
  dueAt = null,
  keptAt = null,
  forgottenAt = null,
  supersededById = null,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  const scopeKey = `circle:${teamId}`;
  const entity = (name: string, type: "organisation" | "other") => ({
    organizationId: REINTERSECT_ORG_ID,
    scopeKey,
    name,
    normalizedName: normalizeEntityName(name),
    type,
  });

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey,
      teamId,
      kind,
      text,
      contentHash: id,
      tag,
      dueAt,
      keptAt,
      forgottenAt,
      supersededById,
      supersededAt: supersededById === null ? null : SUMMARY_AT,
      createdAt: source === "this" ? SUMMARY_AT : EARLIER_AT,
      entities: {
        create: [
          ...Array.map(organisations, (name) => entity(name, "organisation")),
          ...Array.map(others, (name) => entity(name, "other")),
        ],
      },
      provenance: { create: [...provenanceFor(id, source)] },
    },
  });
});

export const debriefCallRow = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.call
    .findUniqueOrThrow({ where: { id: DEBRIEF_CALL_ID }, select: DEBRIEF_CALL_SELECT })
    .pipe(Effect.flatMap(circleDebriefCall));
});
