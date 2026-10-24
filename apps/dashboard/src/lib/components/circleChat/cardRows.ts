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
      waitingOn: membersWhere({
        members: row.members,
        keep: (member) => member.waitingOn,
        viewerId,
      }),
      latest,
    }),
    startedBy: startedBy(row, viewerId),
    participants: membersWhere({
      members: row.members,
      keep: (member) => member.participant,
      viewerId,
    }),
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

const historyItem = (
  change: StatusChangeSource,
  { row, context }: HistoryOptions,
): StatusHistoryItem => {
  const waiting = new Set(change.waitingOnMemberIds);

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
      waitingOn: membersWhere({
        members: row.members,
        keep: (member) => waiting.has(member.memberId),
        viewerId: context.viewerId,
      }),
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
    Array.map(row.statusChanges, (change) => historyItem(change, { row, context })),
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
