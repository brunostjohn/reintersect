import { Array, Number as Num, Option, Order, pipe, Schema } from "effect";

export const HomeBriefAgentKindSchema = Schema.Literal("reintersect", "claudeCode", "codex");

export type HomeBriefAgentKind = typeof HomeBriefAgentKindSchema.Type;

export const HOME_BRIEF_AGENT_NAMES: Readonly<Record<HomeBriefAgentKind, string>> = {
  reintersect: "Reintersect",
  claudeCode: "Claude Code",
  codex: "Codex",
};

export const HOME_BRIEF_PARTICIPANTS_MAX = 4;

export const HOME_BRIEF_MESSAGE_IDS_MAX = 20;

export const HomeBriefSourceFields = {
  participantIds: Schema.Array(Schema.String),
  messageCount: Schema.Number,
  messageIds: Schema.Array(Schema.String),
  agentKind: Schema.NullOr(HomeBriefAgentKindSchema),
};

export interface HomeBriefSources {
  readonly participantIds: ReadonlyArray<string>;
  readonly messageCount: number;
  readonly messageIds: ReadonlyArray<string>;
  readonly agentKind: HomeBriefAgentKind | null;
}

export const EMPTY_HOME_BRIEF_SOURCES: HomeBriefSources = {
  participantIds: [],
  messageCount: 0,
  messageIds: [],
  agentKind: null,
};

export interface HomeBriefMessageRef {
  readonly id: string;
  readonly memberId: string | null;
}

export interface HomeBriefMessageSourcesOptions {
  readonly newestFirst: ReadonlyArray<HomeBriefMessageRef>;
  readonly total: number;
  readonly lead: ReadonlyArray<string>;
}

export const homeBriefMessageSourcesOf = ({
  newestFirst,
  total,
  lead,
}: HomeBriefMessageSourcesOptions): Omit<HomeBriefSources, "agentKind"> => ({
  participantIds: pipe(
    [...lead, ...Array.filterMap(newestFirst, ({ memberId }) => Option.fromNullable(memberId))],
    Array.dedupe,
    Array.take(HOME_BRIEF_PARTICIPANTS_MAX),
  ),
  messageCount: total,
  messageIds: pipe(
    Array.take(newestFirst, HOME_BRIEF_MESSAGE_IDS_MAX),
    Array.map(({ id }) => id),
    Array.reverse,
  ),
});

interface TimedHomeBriefSources extends HomeBriefSources {
  readonly at: number;
}

const byNewest = Order.reverse(Order.mapInput(Order.number, ({ at }: TimedHomeBriefSources) => at));

const sharedAgentKind = (events: ReadonlyArray<HomeBriefSources>) => {
  const kinds = Array.dedupe(Array.map(events, ({ agentKind }) => agentKind));

  return kinds.length === 1 ? (kinds[0] ?? null) : null;
};

export const homeBriefSourcesOf = (
  events: ReadonlyArray<TimedHomeBriefSources>,
): HomeBriefSources => {
  const newestFirst = Array.sort(events, byNewest);

  return {
    participantIds: pipe(
      Array.flatMap(newestFirst, ({ participantIds }) => participantIds),
      Array.dedupe,
      Array.take(HOME_BRIEF_PARTICIPANTS_MAX),
    ),
    messageCount: Num.sumAll(Array.map(events, ({ messageCount }) => messageCount)),
    messageIds: pipe(
      Array.flatMap(Array.reverse(newestFirst), ({ messageIds }) => messageIds),
      Array.dedupe,
      Array.takeRight(HOME_BRIEF_MESSAGE_IDS_MAX),
    ),
    agentKind: sharedAgentKind(events),
  };
};
