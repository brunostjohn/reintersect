import type { CallSummary, CallSummaryItem, CallSummaryQuestion } from "@reintersect/calls";
import type { LastCall } from "@reintersect/effect/calls";
import type { CallAgendaItemWire } from "@reintersect/effect/schema";
import type { EchoGateReads } from "./echoReads";
import type { ListenerCall } from "./types";
import { COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import { CallSummarySchema } from "@reintersect/calls";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { DecidedDecisionExtractionFieldsSchema } from "@reintersect/decisions";
import { findLastCall, lastCallTimeZone } from "@reintersect/effect/calls";
import {
  formatDecisionPermalinkHash,
  getCallRecapPermalink,
  getConversationPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { safeText } from "#memory/callTurns";
import { circleFirstName } from "./circleMembers";
import { shortLocalDate, withoutCommitmentOwner } from "./echoCopy";

export const AGENDA_QUESTION_LIMIT = 5;
export const AGENDA_PROMISE_LIMIT = 5;
export const AGENDA_POINT_LIMIT = 3;
export const AGENDA_ITEM_LIMIT = 12;

const AGENDA_LINK_SOURCE = "citation";
const POINT_SOURCE_LABEL = "Open in the decision";
const UNNAMED_PROMISER = "Someone";

export type AgendaCall = Pick<
  ListenerCall,
  "callId" | "organizationId" | "postId" | "teamId" | "teamSlug"
>;

type OpenAgendaItem = Omit<CallAgendaItemWire, "coveredAt" | "coveredQuote" | "coveredSeq">;

const openItem = (item: OpenAgendaItem): CallAgendaItemWire => ({
  ...item,
  coveredAt: null,
  coveredQuote: null,
  coveredSeq: null,
});

export const citedSeq = (cites: ReadonlyArray<string>) =>
  pipe(
    Array.head(cites),
    Option.map((cite) => Number(cite.slice(1))),
    Option.filter(Number.isInteger),
  );

const isOpenQuestion = (item: CallSummaryItem): item is CallSummaryQuestion =>
  item._tag === "question" && item.answer === null;

export interface QuestionItemsOptions {
  readonly call: AgendaCall;
  readonly lastCall: Pick<LastCall, "id" | "endedAt" | "timeZone" | "createdBy">;
  readonly summary: Pick<CallSummary, "topics">;
}

export const questionItems = ({ call, lastCall, summary }: QuestionItemsOptions) => {
  const sourceLabel = `Last call · ${shortLocalDate(lastCall.endedAt, lastCallTimeZone(lastCall))}`;

  return pipe(
    Array.flatMap(summary.topics, ({ items }) => Array.filter(items, isOpenQuestion)),
    Array.take(AGENDA_QUESTION_LIMIT),
    Array.map(({ cites, text }, index) =>
      openItem({
        id: `question_${lastCall.id}_${index}`,
        kind: "question",
        text: safeText(text),
        sourceLabel,
        permalink: getCallRecapPermalink({
          origin: appUrl,
          callId: lastCall.id,
          postId: call.postId,
          teamSlug: call.teamSlug,
          segment: Option.getOrNull(citedSeq(cites)),
          source: AGENDA_LINK_SOURCE,
        }),
        memberId: null,
      }),
    ),
  );
};

const lastCallQuestions = Effect.fn("calls.live.agenda.questions")(function* (call: AgendaCall) {
  const db = yield* PrismaService;

  const current = yield* db.call.findUnique({
    where: { id: call.callId },
    select: { startedAt: true },
  });
  const lastCall = yield* findLastCall({
    id: call.callId,
    postId: call.postId,
    startedAt: current?.startedAt ?? null,
  });

  if (Option.isNone(lastCall)) return Array.empty<CallAgendaItemWire>();

  const summary = yield* Schema.decodeUnknown(CallSummarySchema)(lastCall.value.summary).pipe(
    Effect.option,
  );

  return Option.match(summary, {
    onNone: () => Array.empty<CallAgendaItemWire>(),
    onSome: (decoded) => questionItems({ call, lastCall: lastCall.value, summary: decoded }),
  });
});

interface PromiserEntity {
  readonly name: string;
  readonly type: string;
}

const counterpartPromiser = (entities: ReadonlyArray<PromiserEntity>) =>
  pipe(
    Array.findFirst(entities, ({ type }) => type === "organisation"),
    Option.orElse(() => Array.findFirst(entities, ({ type }) => type === "person")),
    Option.map(({ name }) => name),
  );

interface PromisesOptions {
  readonly call: AgendaCall;
  readonly now: Date;
  readonly reads: EchoGateReads;
}

const conversationPromises = Effect.fn("calls.live.agenda.promises")(function* ({
  call,
  now,
  reads,
}: PromisesOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemory.findMany({
    where: {
      organizationId: call.organizationId,
      scopeKind: "circle",
      teamId: call.teamId,
      kind: "commitment",
      keptAt: null,
      ...AGENT_MEMORY_CURRENT_WHERE,
      AND: [
        { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
        {
          provenance: {
            some: { OR: [{ postId: call.postId }, { call: { postId: call.postId } }] },
          },
        },
      ],
    },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" }],
    take: AGENDA_PROMISE_LIMIT,
    select: {
      id: true,
      text: true,
      aboutMemberId: true,
      tag: true,
      entities: {
        where: { type: { in: ["organisation", "person"] } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { name: true, type: true },
      },
    },
  });
  const memberIds = pipe(
    rows,
    Array.filterMap(({ aboutMemberId }) => Option.fromNullable(aboutMemberId)),
    Array.dedupe,
  );
  const members = yield* db.member.findMany({
    where: { id: { in: memberIds } },
    select: { id: true, user: { select: { firstName: true, name: true } } },
  });
  const names = HashMap.fromIterable(
    Array.filterMap(members, ({ id, user }) =>
      Option.map(circleFirstName(user), (name) => [id, name] as const),
    ),
  );

  return yield* Effect.forEach(
    rows,
    (row) =>
      reads.newestProvenance({ memoryId: row.id, teamId: call.teamId }).pipe(
        Effect.map((citation) => {
          const name = pipe(
            row.tag === COUNTERPART_PROMISE_TAG
              ? counterpartPromiser(row.entities)
              : Option.flatMap(Option.fromNullable(row.aboutMemberId), (memberId) =>
                  HashMap.get(names, memberId),
                ),
            Option.getOrElse(() => UNNAMED_PROMISER),
          );

          return openItem({
            id: `promise_${row.id}`,
            kind: "promise",
            text: safeText(withoutCommitmentOwner(row.text)),
            sourceLabel: `${name} promised`,
            permalink: pipe(
              citation,
              Option.flatMap(({ permalink }) => Option.fromNullable(permalink)),
              Option.getOrNull,
            ),
            memberId: row.aboutMemberId,
          });
        }),
      ),
    { concurrency: "unbounded" },
  );
});

const decisionPoints = Effect.fn("calls.live.agenda.points")(function* (call: AgendaCall) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: call.postId },
    select: {
      currentDecision: {
        select: {
          id: true,
          sourceRun: { select: { privateData: { select: { extraction: true } } } },
        },
      },
    },
  });
  const decision = Option.fromNullable(post?.currentDecision);

  if (Option.isNone(decision)) return Array.empty<CallAgendaItemWire>();

  const { id: decisionId, sourceRun } = decision.value;
  const extraction = Schema.decodeUnknownOption(DecidedDecisionExtractionFieldsSchema)(
    sourceRun.privateData?.extraction,
  );
  const permalink = `${getConversationPermalink({
    origin: appUrl,
    postId: call.postId,
    teamSlug: call.teamSlug,
  })}${formatDecisionPermalinkHash(decisionId)}`;

  return pipe(
    extraction,
    Option.map(({ unresolvedQuestions }) => unresolvedQuestions),
    Option.getOrElse(() => []),
    Array.take(AGENDA_POINT_LIMIT),
    Array.map(({ id, statement }) =>
      openItem({
        id: `point_${decisionId}_${id}`,
        kind: "point",
        text: safeText(statement),
        sourceLabel: POINT_SOURCE_LABEL,
        permalink,
        memberId: null,
      }),
    ),
  );
});

export interface BuildAgendaOptions {
  readonly call: AgendaCall;
  readonly now: Date;
  readonly reads: EchoGateReads;
  readonly remembering: boolean;
}

export const buildAgenda = Effect.fn("calls.live.agenda.build")(function* ({
  call,
  now,
  reads,
  remembering,
}: BuildAgendaOptions) {
  const [questions, promises, points] = yield* Effect.all(
    [
      lastCallQuestions(call),
      remembering
        ? conversationPromises({ call, now, reads })
        : Effect.succeed(Array.empty<CallAgendaItemWire>()),
      decisionPoints(call),
    ],
    { concurrency: "unbounded" },
  );
  const items = pipe(
    [...questions, ...promises, ...points],
    Array.filter(({ text }) => text !== ""),
    Array.take(AGENDA_ITEM_LIMIT),
  );
  const entities = yield* Effect.forEach(
    items,
    ({ id, text }) =>
      remembering
        ? reads
            .confirmEntities({ organizationId: call.organizationId, teamId: call.teamId, text })
            .pipe(Effect.map((names) => [id, [...names]] as const))
        : Effect.succeed([id, Array.empty<string>()] as const),
    { concurrency: "unbounded" },
  );

  return { agenda: { builtAt: now, items }, index: Object.fromEntries(entities) };
});
