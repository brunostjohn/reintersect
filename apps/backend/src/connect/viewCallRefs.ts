import type { CallStatus, Prisma } from "@reintersect/database/generatedClient";
import type { ViewConversationScope, ViewVisibility } from "./viewVisibility";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { Array, Effect, Option, Order, pipe } from "effect";
import { DbError } from "#errors/index";
import { VIEW_CALL_PARTICIPANTS } from "./viewCallPeople";
import { visibleCallWhere } from "./viewVisibility";

const CALL_FACT_SELECT = {
  postId: true,
  title: true,
  status: true,
  scheduledFor: true,
  durationMinutes: true,
  timeZone: true,
  startedAt: true,
  endedAt: true,
  durationSeconds: true,
  presentCount: true,
  processingStatus: true,
  recapDeletedAt: true,
  summary: true,
} satisfies Prisma.CallSelect & Prisma.ConnectCallMirrorSelect;

const VIEW_HOST_CALL_SELECT = {
  ...CALL_FACT_SELECT,
  id: true,
  shareToken: true,
  transcriptVersion: true,
  participants: VIEW_CALL_PARTICIPANTS,
} satisfies Prisma.CallSelect;

const VIEW_MIRROR_SELECT = {
  ...CALL_FACT_SELECT,
  id: true,
  originCallId: true,
  originWorkspaceName: true,
  people: true,
  originPeer: { select: { status: true } },
} satisfies Prisma.ConnectCallMirrorSelect;

type CallFactsPayload = Prisma.CallGetPayload<{ select: typeof CALL_FACT_SELECT }>;

type HostCallPayload = Prisma.CallGetPayload<{ select: typeof VIEW_HOST_CALL_SELECT }>;

export interface ViewCallFacts extends Omit<CallFactsPayload, "postId"> {
  readonly postId: string;
}

export interface ViewHostCallRow extends Omit<HostCallPayload, "postId"> {
  readonly postId: string;
}

const conversationCall = ({ postId, ...row }: HostCallPayload) =>
  Option.map(
    Option.fromNullable(postId),
    (conversationId): ViewHostCallRow => ({ ...row, postId: conversationId }),
  );

export type ViewMirrorRow = Prisma.ConnectCallMirrorGetPayload<{
  select: typeof VIEW_MIRROR_SELECT;
}>;

export interface ViewCallRef {
  readonly kind: "call" | "mirror";
  readonly id: string;
  readonly originCallId: string;
  readonly postId: string;
  readonly title: string | null;
  readonly summaryReady: boolean;
}

interface ViewCallRefRow {
  readonly status: CallStatus;
  readonly processingStatus: string;
  readonly recapDeletedAt: Date | null;
}

export const hasReadySummary = ({ status, processingStatus, recapDeletedAt }: ViewCallRefRow) =>
  status === "ended" && processingStatus === "ready" && recapDeletedAt === null;

export const callsFailure = () => new DbError({ message: "Failed to load the shared calls" });

export const callNotFound = () =>
  new NotFoundError({ message: "The call is not part of this conversation" });

export interface LoadViewCallRowsOptions {
  readonly visibility: ViewVisibility;
  readonly ids: ReadonlyArray<string>;
}

export const loadViewCallRows = Effect.fn("connect.view.callRows")(function* ({
  visibility,
  ids,
}: LoadViewCallRowsOptions) {
  const db = yield* PrismaService;

  const unique = Array.dedupe(ids);

  if (!Array.isNonEmptyArray(unique)) {
    return { calls: Array.empty<ViewHostCallRow>(), mirrors: Array.empty<ViewMirrorRow>() };
  }

  const [calls, mirrors] = yield* Effect.all(
    [
      db.call.findMany({
        where: { id: { in: unique }, ...visibleCallWhere(visibility) },
        select: VIEW_HOST_CALL_SELECT,
      }),
      db.connectCallMirror.findMany({
        where: {
          OR: [{ id: { in: unique } }, { originCallId: { in: unique } }],
          ...visibleCallWhere(visibility),
        },
        select: VIEW_MIRROR_SELECT,
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(callsFailure));

  return { calls: Array.filterMap(calls, conversationCall), mirrors };
});

export const findViewCallRefs = (options: LoadViewCallRowsOptions) =>
  Effect.map(loadViewCallRows(options), ({ calls, mirrors }) => [
    ...Array.map(
      calls,
      (call): ViewCallRef => ({
        kind: "call",
        id: call.id,
        originCallId: call.id,
        postId: call.postId,
        title: call.title,
        summaryReady: hasReadySummary(call),
      }),
    ),
    ...Array.map(
      mirrors,
      (mirror): ViewCallRef => ({
        kind: "mirror",
        id: mirror.id,
        originCallId: mirror.originCallId,
        postId: mirror.postId,
        title: mirror.title,
        summaryReady: hasReadySummary(mirror),
      }),
    ),
  ]);

export interface FindViewCallRefOptions extends ViewConversationScope {
  readonly callId: string;
}

export const findViewCallRef = ({ visibility, postId, callId }: FindViewCallRefOptions) =>
  findViewCallRefs({ visibility, ids: [callId] }).pipe(
    Effect.andThen((refs) => Array.findFirst(refs, (ref) => ref.postId === postId)),
    Effect.catchTag("NoSuchElementException", () => Effect.fail(callNotFound())),
  );

interface PostCallRow {
  readonly originCallId: string;
  readonly createdAt: Date;
}

const newestFirst = Order.reverse(
  Order.combine(
    Order.mapInput(Order.Date, ({ createdAt }: PostCallRow) => createdAt),
    Order.mapInput(Order.string, ({ originCallId }: PostCallRow) => originCallId),
  ),
);

export const loadViewPostCallIds = Effect.fn("connect.view.postCallIds")(function* ({
  visibility,
  postId,
}: ViewConversationScope) {
  const db = yield* PrismaService;

  const where = { ...visibleCallWhere(visibility), postId, status: { not: "cancelled" as const } };

  const [calls, mirrors] = yield* Effect.all(
    [
      db.call.findMany({ where, select: { id: true, createdAt: true } }),
      db.connectCallMirror.findMany({ where, select: { originCallId: true, createdAt: true } }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(callsFailure));

  return pipe(
    [...Array.map(calls, ({ id, createdAt }) => ({ originCallId: id, createdAt })), ...mirrors],
    Array.sort(newestFirst),
    Array.map(({ originCallId }) => originCallId),
  );
});
