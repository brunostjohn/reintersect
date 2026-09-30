import type { AgendaCall } from "./agendaBuild";
import type { EchoCitation, EchoGateReads } from "./echoReads";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import {
  formatDecisionPermalinkHash,
  getCallRecapPermalink,
  getConversationPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Option } from "effect";
import {
  AGENDA_ITEM_LIMIT,
  AGENDA_POINT_LIMIT,
  AGENDA_PROMISE_LIMIT,
  AGENDA_QUESTION_LIMIT,
  buildAgenda,
  citedSeq,
} from "./agendaBuild";

const NOW = new Date("2026-09-24T10:00:00.000Z");
const ENDED_AT = new Date("2026-09-03T15:00:00.000Z");

const CALL: AgendaCall = {
  callId: "call_now",
  organizationId: "org_1",
  postId: "post_1",
  teamId: "team_1",
  teamSlug: "all-hands",
};

const question = (text: string, cite = "s7") => ({
  _tag: "question",
  text,
  askedBy: null,
  answer: null,
  cites: [cite],
});

const summaryWith = (openQuestions: ReadonlyArray<ReturnType<typeof question>>) => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Billing moves in October",
  overview: { text: "The team agreed to move billing.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Billing move",
      purpose: "decide",
      items: [
        { _tag: "agreement", text: "Billing moves in October.", cites: ["s1"] },
        {
          ...question("Does finance sign off?", "s2"),
          answer: { text: "Yes, on Friday.", by: null },
        },
        ...openQuestions,
      ],
    },
  ],
});

const LAST_CALL = {
  id: "call_last",
  title: "Kickoff",
  endedAt: ENDED_AT,
  summary: summaryWith([question("Who owns the billing migration?"), question("Legal?", "s12")]),
  timeZone: null,
  transcriptVersion: 0,
  summaryTranscriptVersion: 0,
  createdBy: { timeZone: "Europe/Dublin" },
};

const unresolved = (id: string, statement: string) => ({
  id,
  statement,
  sources: [{ messageId: "msg_1", quote: "not sure yet" }],
  contributors: [],
});

const extractionWith = (unresolvedQuestions: ReadonlyArray<ReturnType<typeof unresolved>>) => ({
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "mem_fabia", displayName: "Fabia" }],
  decision: {
    id: "d",
    statement: "Move billing to the platform circle in October.",
    sources: [{ messageId: "msg_1", quote: "move billing" }],
    contributors: [],
    category: "architecture",
    impactDomains: ["operations"],
    evidenceIds: [],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions,
  relatedMembers: [],
});

interface PromiseRow {
  readonly id: string;
  readonly text: string;
  readonly aboutMemberId: string | null;
  readonly tag?: string;
  readonly entities?: ReadonlyArray<{ readonly name: string; readonly type: string }>;
}

interface PrismaFixture {
  readonly lastCall?: unknown;
  readonly promises?: ReadonlyArray<PromiseRow>;
  readonly extraction?: unknown;
  readonly promiseQueries?: Array<unknown>;
}

const prisma = ({
  lastCall = LAST_CALL,
  promises = [],
  extraction,
  promiseQueries,
}: PrismaFixture) =>
  Layer.succeed(PrismaService, {
    call: {
      findUnique: () => Effect.succeed({ startedAt: NOW }),
      findFirst: () => Effect.succeed(lastCall),
    },
    agentMemory: {
      findMany: (args: unknown) =>
        Effect.sync(() => {
          promiseQueries?.push(args);

          return promises;
        }),
    },
    member: {
      findMany: () =>
        Effect.succeed([{ id: "mem_grace", user: { firstName: "Grace", name: "Grace Hopper" } }]),
    },
    teamMessageBoardPost: {
      findUnique: () =>
        Effect.succeed(
          extraction === undefined
            ? { currentDecision: null }
            : {
                currentDecision: {
                  id: "decision_1",
                  sourceRun: { privateData: { extraction } },
                },
              },
        ),
    },
  } as never);

const CITATION: EchoCitation = {
  observedAt: ENDED_AT,
  permalink: "https://app.example/recap?segment=4",
  quote: "I'll book the vendor call.",
  sourceLabel: "Call · Kickoff · 0:42",
};

const reads: EchoGateReads = {
  confirmEntities: ({ text }) =>
    Effect.succeed(text.includes("billing") ? ["Billing"] : Array.of<string>()),
  retrieveMemories: () => Effect.dieMessage("unused"),
  searchPastCalls: () => Effect.dieMessage("unused"),
  openCommitmentsFor: () => Effect.dieMessage("unused"),
  newestProvenance: ({ memoryId }) =>
    Effect.succeed(memoryId === "mem_vendor" ? Option.some(CITATION) : Option.none()),
  pastCallMinutes: () => Effect.dieMessage("unused"),
};

const recap = (segment: number) =>
  getCallRecapPermalink({
    origin: appUrl,
    callId: "call_last",
    postId: "post_1",
    teamSlug: "all-hands",
    segment,
    source: "citation",
  });

const OPEN = { coveredAt: null, coveredQuote: null, coveredSeq: null };

describe("citedSeq", () => {
  it("reads the first cite's segment and ignores malformed cites", () => {
    expect(citedSeq(["s12", "s3"])).toStrictEqual(Option.some(12));
    expect(citedSeq(["sx"])).toStrictEqual(Option.none());
    expect(citedSeq([])).toStrictEqual(Option.none());
  });
});

describe("buildAgenda", () => {
  it.effect(
    "gathers the last call's open questions, this conversation's promises, a guest's by company, and the decision's points",
    () => {
      const promiseQueries: Array<unknown> = [];

      return Effect.gen(function* () {
        const { agenda, index } = yield* buildAgenda({
          call: CALL,
          now: NOW,
          reads,
          remembering: true,
        });

        expect(agenda).toStrictEqual({
          builtAt: NOW,
          items: [
            {
              id: "question_call_last_0",
              kind: "question",
              text: "Who owns the billing migration?",
              sourceLabel: "Last call · Sep 3",
              permalink: recap(7),
              memberId: null,
              ...OPEN,
            },
            {
              id: "question_call_last_1",
              kind: "question",
              text: "Legal?",
              sourceLabel: "Last call · Sep 3",
              permalink: recap(12),
              memberId: null,
              ...OPEN,
            },
            {
              id: "promise_mem_vendor",
              kind: "promise",
              text: "Book the vendor call.",
              sourceLabel: "Grace promised",
              permalink: CITATION.permalink,
              memberId: "mem_grace",
              ...OPEN,
            },
            {
              id: "promise_mem_unowned",
              kind: "promise",
              text: "Send the billing plan.",
              sourceLabel: "Someone promised",
              permalink: null,
              memberId: null,
              ...OPEN,
            },
            {
              id: "promise_mem_soc2",
              kind: "promise",
              text: "Priya Shah (Northwind) will send the SOC 2 report.",
              sourceLabel: "Northwind promised",
              permalink: null,
              memberId: null,
              ...OPEN,
            },
            {
              id: "point_decision_1_q1",
              kind: "point",
              text: "Which tier gets the annual discount?",
              sourceLabel: "Open in the decision",
              permalink: `${getConversationPermalink({
                origin: appUrl,
                postId: "post_1",
                teamSlug: "all-hands",
              })}${formatDecisionPermalinkHash("decision_1")}`,
              memberId: null,
              ...OPEN,
            },
          ],
        });
        expect(index).toStrictEqual({
          question_call_last_0: ["Billing"],
          question_call_last_1: [],
          promise_mem_vendor: [],
          promise_mem_unowned: ["Billing"],
          promise_mem_soc2: [],
          point_decision_1_q1: [],
        });
        expect(promiseQueries).toStrictEqual([
          expect.objectContaining({
            where: expect.objectContaining({
              organizationId: "org_1",
              scopeKind: "circle",
              teamId: "team_1",
              kind: "commitment",
              keptAt: null,
              AND: [
                { OR: [{ validUntil: null }, { validUntil: { gt: NOW } }] },
                {
                  provenance: {
                    some: { OR: [{ postId: "post_1" }, { call: { postId: "post_1" } }] },
                  },
                },
              ],
            }),
            take: AGENDA_PROMISE_LIMIT,
          }),
        ]);
      }).pipe(
        Effect.provide(
          prisma({
            promiseQueries,
            promises: [
              {
                id: "mem_vendor",
                text: "Grace: Book the vendor call.",
                aboutMemberId: "mem_grace",
              },
              { id: "mem_unowned", text: "Send the billing plan.", aboutMemberId: null },
              {
                id: "mem_soc2",
                text: "Priya Shah (Northwind) will send the SOC 2 report.",
                aboutMemberId: null,
                tag: "counterpart_promise",
                entities: [
                  { name: "Priya Shah", type: "person" },
                  { name: "Northwind", type: "organisation" },
                ],
              },
            ],
            extraction: extractionWith([unresolved("q1", "Which tier gets the annual discount?")]),
          }),
        ),
      );
    },
  );

  it.effect("caps each source and the whole list", () =>
    Effect.gen(function* () {
      const { agenda } = yield* buildAgenda({ call: CALL, now: NOW, reads, remembering: true });
      const kinds = agenda.items.map(({ kind }) => kind);

      expect(agenda.items).toHaveLength(AGENDA_ITEM_LIMIT);
      expect(kinds.filter((kind) => kind === "question")).toHaveLength(AGENDA_QUESTION_LIMIT);
      expect(kinds.filter((kind) => kind === "promise")).toHaveLength(AGENDA_PROMISE_LIMIT);
      expect(kinds.filter((kind) => kind === "point")).toHaveLength(
        AGENDA_ITEM_LIMIT - AGENDA_QUESTION_LIMIT - AGENDA_PROMISE_LIMIT,
      );
      expect(AGENDA_POINT_LIMIT).toBe(3);
    }).pipe(
      Effect.provide(
        prisma({
          lastCall: {
            ...LAST_CALL,
            summary: summaryWith(Array.from({ length: 8 }, (_, i) => question(`Question ${i}?`))),
          },
          promises: Array.from({ length: AGENDA_PROMISE_LIMIT }, (_, i) => ({
            id: `mem_${i}`,
            text: `Promise ${i}`,
            aboutMemberId: null,
          })),
          extraction: extractionWith(
            Array.from({ length: 5 }, (_, i) => unresolved(`q${i}`, `Point ${i}?`)),
          ),
        }),
      ),
    ),
  );

  it.effect("reads no promises and no entities while agent memory is off", () => {
    const promiseQueries: Array<unknown> = [];
    const entityReads: Array<string> = [];
    const counting: EchoGateReads = {
      ...reads,
      confirmEntities: (options) =>
        Effect.sync(() => entityReads.push(options.text)).pipe(
          Effect.zipRight(reads.confirmEntities(options)),
        ),
    };

    return Effect.gen(function* () {
      const { agenda, index } = yield* buildAgenda({
        call: CALL,
        now: NOW,
        reads: counting,
        remembering: false,
      });

      expect(agenda.items.map(({ kind }) => kind)).toStrictEqual(["question", "question"]);
      expect(promiseQueries).toStrictEqual([]);
      expect(entityReads).toStrictEqual([]);
      expect(Object.values(index)).toStrictEqual([[], []]);
    }).pipe(
      Effect.provide(
        prisma({
          promiseQueries,
          promises: [{ id: "mem_vendor", text: "Book it.", aboutMemberId: null }],
        }),
      ),
    );
  });

  it.effect("builds an empty list without a last call, a readable summary or a decision", () =>
    Effect.gen(function* () {
      const none = yield* buildAgenda({ call: CALL, now: NOW, reads, remembering: false }).pipe(
        Effect.provide(prisma({ lastCall: null })),
      );
      const unreadable = yield* buildAgenda({
        call: CALL,
        now: NOW,
        reads,
        remembering: false,
      }).pipe(
        Effect.provide(
          prisma({
            lastCall: { ...LAST_CALL, summary: { headline: "old shape" } },
            extraction: { outcome: "insufficient" },
          }),
        ),
      );

      expect(none.agenda.items).toStrictEqual([]);
      expect(unreadable.agenda.items).toStrictEqual([]);
      expect(unreadable.index).toStrictEqual({});
    }),
  );
});
