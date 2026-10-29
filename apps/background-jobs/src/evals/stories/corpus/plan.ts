import type {
  CanaryKey,
  CircleKey,
  MemberRole,
  MemoPlan,
  PairKey,
  ThemeStages,
  UnitSize,
  UnitVoice,
} from "#evals/stories/corpus/types";
import { Array, Option } from "effect";
import { UnitPlan } from "#evals/stories/corpus/types";

interface MemoOptions {
  readonly headline: string;
  readonly gist: string;
  readonly lines: Array.NonEmptyReadonlyArray<string>;
  readonly canary?: CanaryKey;
}

export const memo = ({ canary, ...plan }: MemoOptions) => ({
  ...plan,
  canary: Option.fromNullable(canary),
});

interface ConversationOptions {
  readonly circle: CircleKey;
  readonly week: number;
  readonly size: UnitSize;
  readonly decision?: boolean;
  readonly canary?: CanaryKey;
  readonly memo?: MemoPlan;
}

export const conversation = ({
  decision = false,
  canary,
  memo: spoken,
  ...plan
}: ConversationOptions) =>
  UnitPlan.Conversation({
    ...plan,
    decision,
    canary: Option.fromNullable(canary),
    memo: Option.fromNullable(spoken),
  });

interface CallOptions {
  readonly place: CircleKey | PairKey;
  readonly week: number;
  readonly summarized?: boolean;
  readonly meeting?: boolean;
}

export const call = ({ summarized = true, meeting = false, ...plan }: CallOptions) =>
  UnitPlan.Call({ ...plan, summarized, meeting });

interface DmOptions {
  readonly pair: PairKey;
  readonly week: number;
  readonly size: UnitSize;
  readonly canary?: CanaryKey;
}

export const dm = ({ canary, ...plan }: DmOptions) =>
  UnitPlan.Dm({ ...plan, canary: Option.fromNullable(canary) });

interface AgentChatOptions {
  readonly week: number;
  readonly shares: ReadonlyArray<CircleKey>;
  readonly canary?: CanaryKey;
}

export const agentChat = ({ canary, ...plan }: AgentChatOptions) =>
  UnitPlan.AgentChat({ ...plan, canary: Option.fromNullable(canary) });

export const coding = (week: number, role: MemberRole) => UnitPlan.Coding({ week, role });

export const sameStages = (lines: Array.NonEmptyReadonlyArray<string>): ThemeStages => ({
  early: lines,
  middle: lines,
  late: lines,
});

export interface DecoyVoiceOptions {
  readonly cast: Array.NonEmptyReadonlyArray<MemberRole>;
  readonly title: string;
  readonly lines: Array.NonEmptyReadonlyArray<string>;
  readonly terms?: Array.NonEmptyReadonlyArray<string>;
  readonly entityKeys?: ReadonlyArray<string>;
}

export const decoyVoice = ({
  cast,
  title,
  lines,
  terms = [title.toLowerCase()],
  entityKeys = [],
}: DecoyVoiceOptions) =>
  ({
    cast,
    terms,
    artefacts: terms,
    entityKeys,
    resourceKeys: [],
    titles: [title],
    stages: sameStages(lines),
    standing: sameStages([Array.headNonEmpty(lines)]),
    decision: title,
    call: { title, headline: Array.headNonEmpty(lines), topics: [title] },
    agent: {
      title,
      ask: Array.headNonEmpty(lines),
      answer: Array.lastNonEmpty(lines),
      summary: Array.headNonEmpty(lines),
    },
    coding: { repository: "fernhill/scratch", branch: "main", prompts: lines },
  }) satisfies UnitVoice;
