import type { CircleChatStatusRow } from "@reintersect/zero";
import type {
  CardContext,
  CardDetailSource,
  CardSummarySource,
  NudgeSource,
  RowContext,
  StatusChangeSource,
} from "./rowSources";
import type {
  AgreedNudge,
  ChatAuthor,
  CircleStatusOption,
  ConversationCard,
  ConversationKind,
  LoopStripCounts,
  LoopStripKind,
  StatusHistoryItem,
} from "./types";
import { conversationPath } from "@reintersect/effect/schema";
import { postCounts } from "@reintersect/zero/helpers";
import { Array, Option, pipe } from "effect";
import { showsLine, showsStatus } from "$lib/components/circleChat/primitives/statusLabel";
import { externalWaitViews, withExternalWaitAuthors } from "$lib/components/persons/personCardView";
import { linePending } from "./linePending";
import { chatAuthor, citedMessage, conversationTitle, membersWhere, statusChip } from "./rowLabels";

interface LoopStripOptions {
  readonly rows: ReadonlyArray<CardSummarySource>;
  readonly since: number;
  readonly viewerId: string;
}

const LOOP_KINDS: ReadonlyArray<LoopStripKind> = ["waitingOnYou", "agreed", "new", "done"];

interface HistoryOptions {
  readonly row: CardDetailSource;
  readonly context: RowContext;
  readonly current: boolean;
}

interface LoopRowOptions {
  readonly row: CardSummarySource;
  readonly since: number;
  readonly viewerId: string;
}

const conversationKind = (post: CardSummarySource["post"]): ConversationKind => {
  if (post?.currentDecisionId != null) return "decision";
  if (post?.liveCallId != null) return "call";

  return "message";
};

const startedBy = (row: CardSummarySource, viewerId: string): ChatAuthor =>
  chatAuthor({
    actor: row.post?.author,
    fallbackId: row.post?.authorId ?? row.id,
    viewerId,
  });

interface CardOptions extends CardContext {
  readonly latest?: StatusChangeSource | undefined;
}

export const conversationCard = (
  row: CardSummarySource,
  { latest, now, ...context }: CardOptions,
): ConversationCard => {
  const { viewerId } = context;
  const externalWaits = externalWaitViews(row.externalWaits ?? []);

  return {
    postId: row.id,
    kind: conversationKind(row.post),
    title: conversationTitle(row.titleText),
    titleSource: row.titleSource,
    whereStands: showsLine(row) ? row.whereStands : null,
    whereStandsWhy: null,
    linePending: row.engaged && linePending(row, now ?? Date.now()),
    status: statusChip({
      ...context,
      card: row,
      waitingOn: withExternalWaitAuthors(
        membersWhere({ members: row.members, keep: (member) => member.waitingOn, viewerId }),
        externalWaits,
      ),
      latest,
    }),
    startedBy: startedBy(row, viewerId),
    participants: membersWhere({
      members: row.members,
      keep: (member) => member.participant,
      viewerId,
    }),
    externalWaits,
    linked: [],
    messageCount: pipe(
      Option.fromNullable(row.post),
      Option.map((post) => postCounts(post).commentCount),
      Option.getOrElse(() => 0),
    ),
    lastMessageAt: row.lastMessageAt,
    unread: false,
    href: conversationPath({ postId: row.id, teamSlug: context.teamSlug }),
  };
};

const openWhenChanged = (change: StatusChangeSource) =>
  Array.filter(
    change.card?.externalWaits ?? [],
    ({ since, resolvedAt }) =>
      since <= change.createdAt && (resolvedAt == null || resolvedAt > change.createdAt),
  );

const externalWaitsFor = (change: StatusChangeSource, { row, current }: HistoryOptions) =>
  externalWaitViews(
    Array.dedupeWith(
      [...(current ? (row.externalWaits ?? []) : []), ...openWhenChanged(change)],
      (first, second) => first.id === second.id,
    ),
  );

const historyItem = (change: StatusChangeSource, options: HistoryOptions): StatusHistoryItem => {
  const { row, context } = options;
  const waiting = new Set(change.waitingOnMemberIds);
  const waitingMembers = membersWhere({
    members: row.members,
    keep: (member) => waiting.has(member.memberId),
    viewerId: context.viewerId,
  });

  return {
    id: change.id,
    previousPhase: change.fromPhase,
    status: statusChip({
      ...context,
      card: {
        ...row,
        phase: change.toPhase,
        circleStatusId: change.toStatusId,
        circleStatus: change.toStatus,
        phaseSource: change.source,
        phaseChangedAt: change.createdAt,
        waitingOnRoom: change.waitingOnRoom,
      },
      waitingOn: withExternalWaitAuthors(waitingMembers, externalWaitsFor(change, options)),
      latest: change,
    }),
  };
};

export const cardDetail = (row: CardDetailSource, { now, ...context }: CardContext) => ({
  card: conversationCard(row, {
    ...context,
    now,
    latest: Option.getOrUndefined(Array.head(row.statusChanges)),
  }),
  history: Array.filter(
    Array.map(row.statusChanges, (change, index) =>
      historyItem(change, { row, context, current: index === 0 }),
    ),
    ({ status }) => showsStatus(status),
  ),
});

export const agreedNudges = (rows: ReadonlyArray<NudgeSource>, viewerId: string) =>
  Array.filterMap(rows, (row) =>
    pipe(
      Option.fromNullable(row.agreedMessage),
      Option.filter(() => (row.post?.nudgeDismissals.length ?? 0) === 0),
      Option.map(
        (message): AgreedNudge => ({
          postId: row.id,
          title: conversationTitle(row.titleText),
          statement: row.agreedStatement,
          why: citedMessage(message, viewerId),
          anchorMessageId: message.id,
          agreedAt: row.agreedAt ?? row.phaseChangedAt,
        }),
      ),
    ),
  );

const inLoopStrip = (kind: LoopStripKind, { row, since, viewerId }: LoopRowOptions) => {
  if (kind === "waitingOnYou") {
    return Array.some(row.members, (member) => member.waitingOn && member.memberId === viewerId);
  }
  if (kind === "new") return row.createdAt > since;

  return row.phase === kind;
};

export const loopStripCounts = ({ rows, since, viewerId }: LoopStripOptions): LoopStripCounts => {
  const idsFor = (kind: LoopStripKind) =>
    Array.filterMap(rows, (row) =>
      inLoopStrip(kind, { row, since, viewerId }) ? Option.some(row.id) : Option.none(),
    );
  const conversationIds = {
    waitingOnYou: idsFor("waitingOnYou"),
    agreed: idsFor("agreed"),
    new: idsFor("new"),
    done: idsFor("done"),
  };

  return {
    since,
    conversationIds,
    counts: {
      waitingOnYou: conversationIds.waitingOnYou.length,
      agreed: conversationIds.agreed.length,
      new: conversationIds.new.length,
      done: conversationIds.done.length,
    },
  };
};

export const loopStripKinds = (counts: LoopStripCounts) =>
  Array.filter(LOOP_KINDS, (kind) => counts.counts[kind] > 0);

export const circleStatusOption = (
  row: Pick<
    CircleChatStatusRow,
    "id" | "phase" | "label" | "state" | "position" | "examplePostIds"
  >,
): CircleStatusOption => ({
  id: row.id,
  phase: row.phase,
  label: row.label,
  state: row.state,
  position: row.position,
  examplePostIds: row.examplePostIds,
});
