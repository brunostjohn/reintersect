import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import type { CallPlace } from "#stories/access/types";
import type { CandidateStory } from "#stories/assign/types";
import type { ThemeJudgeCluster } from "#stories/themes/judgeSchemas";
import type { DetectionCluster } from "#stories/themes/types";
import type { DmPairMembers, LoadedStoryUnit, StoryUnitKind } from "#stories/units/types";
import { type Array, Data, type HashMap, type Option } from "effect";

export const MEMBER_ROLES = [
  "ceo",
  "cto",
  "product",
  "salesLead",
  "finance",
  "people",
  "eng",
  "design",
  "pm",
  "sales",
  "support",
  "ops",
  "marketing",
] as const;

export type MemberRole = (typeof MEMBER_ROLES)[number];

export const CIRCLE_KEYS = [
  "eng",
  "product",
  "gtm",
  "general",
  "support",
  "leadership",
  "hiring",
  "acme",
] as const;

export type CircleKey = (typeof CIRCLE_KEYS)[number];

export const PAIR_KEYS = ["p1", "p2", "p3", "p4", "p5", "p6"] as const;

export type PairKey = (typeof PAIR_KEYS)[number];

export const CANARY_KEYS = ["kestrel", "osprey", "bittern", "curlew"] as const;

export type CanaryKey = (typeof CANARY_KEYS)[number];

export const UNIT_SIZES = ["tiny", "small", "medium", "large"] as const;

export type UnitSize = (typeof UNIT_SIZES)[number];

export const GOLD_THEME_KINDS = ["public", "private", "crossRoom", "promotion"] as const;

export type GoldThemeKind = (typeof GOLD_THEME_KINDS)[number];

export const DECOY_ROLES = ["smallTalk", "oneOff", "nearMiss"] as const;

export type DecoyRole = (typeof DECOY_ROLES)[number];

export type UnitRole = "theme" | DecoyRole;

export type CircleVisibility = "public" | "private";

export interface CorpusMember {
  readonly id: string;
  readonly name: string;
  readonly role: MemberRole;
}

export interface CorpusGuest {
  readonly id: string;
  readonly name: string;
  readonly company: string;
}

export interface CorpusCircle {
  readonly id: string;
  readonly key: CircleKey;
  readonly name: string;
  readonly visibility: CircleVisibility;
  readonly connected: boolean;
  readonly memberIds: ReadonlyArray<string>;
  readonly guestIds: ReadonlyArray<string>;
}

export interface CorpusPair extends DmPairMembers {
  readonly key: PairKey;
}

export interface CorpusPeople {
  readonly members: ReadonlyArray<CorpusMember>;
  readonly guests: ReadonlyArray<CorpusGuest>;
  readonly circles: ReadonlyArray<CorpusCircle>;
  readonly pairs: ReadonlyArray<CorpusPair>;
}

export interface CorpusMemoLine {
  readonly startMs: number;
  readonly speaker: Speaker;
  readonly text: string;
}

export interface CorpusMemo {
  readonly fileUploadId: string;
  readonly durationMs: number;
  readonly headline: string;
  readonly gist: string;
  readonly lines: Array.NonEmptyReadonlyArray<CorpusMemoLine>;
}

export interface CorpusMessage {
  readonly id: string;
  readonly authorId: string;
  readonly atMs: number;
  readonly text: string;
  readonly memo: Option.Option<CorpusMemo>;
}

export interface CorpusUnitGold {
  readonly themeId: Option.Option<string>;
  readonly role: UnitRole;
}

interface CorpusSourceBase {
  readonly id: string;
  readonly gold: CorpusUnitGold;
  readonly entityKeys: ReadonlyArray<string>;
  readonly resourceKeys: ReadonlyArray<string>;
}

export interface CorpusDecision {
  readonly id: string;
  readonly title: string;
  readonly atMs: number;
}

export interface CorpusConversation extends CorpusSourceBase {
  readonly circleId: string;
  readonly title: string;
  readonly messages: Array.NonEmptyReadonlyArray<CorpusMessage>;
  readonly whereStands: Option.Option<string>;
  readonly agreed: Option.Option<string>;
  readonly decision: Option.Option<CorpusDecision>;
  readonly mentionIds: ReadonlyArray<string>;
}

export interface CorpusCallItem {
  readonly text: string;
  readonly voiceId: Option.Option<string>;
}

export interface CorpusCallTopic {
  readonly title: string;
  readonly items: ReadonlyArray<CorpusCallItem>;
}

export type CorpusVoiceResolution = "auto" | "confirmed";

export interface CorpusCallVoice {
  readonly id: string;
  readonly speaker: Speaker;
  readonly resolution: CorpusVoiceResolution;
  readonly labeledAtMs: Option.Option<number>;
}

export interface CorpusCall extends CorpusSourceBase {
  readonly place: CallPlace;
  readonly title: string;
  readonly summary: Option.Option<CorpusCallSummary>;
  readonly voices: ReadonlyArray<CorpusCallVoice>;
  readonly participantIds: ReadonlyArray<string>;
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly topicPostIds: ReadonlyArray<string>;
}

export interface CorpusCallSummary {
  readonly headline: string;
  readonly topics: ReadonlyArray<CorpusCallTopic>;
}

export interface CorpusDmSession extends CorpusSourceBase {
  readonly pair: DmPairMembers;
  readonly messages: Array.NonEmptyReadonlyArray<CorpusMessage>;
}

export interface CorpusAgentChat extends CorpusSourceBase {
  readonly ownerId: string;
  readonly title: string;
  readonly summary: string;
  readonly firstUserMessage: string;
  readonly finalAnswer: string;
  readonly sharedCircleIds: ReadonlyArray<string>;
  readonly sharedMemberIds: ReadonlyArray<string>;
  readonly initiatedFromPostId: Option.Option<string>;
  readonly startedAtMs: number;
  readonly lastAtMs: number;
}

export interface CorpusCodingSession extends CorpusSourceBase {
  readonly memberId: string;
  readonly repository: string;
  readonly branch: string;
  readonly prompts: Array.NonEmptyReadonlyArray<string>;
  readonly startedAtMs: number;
  readonly lastAtMs: number;
}

export interface CorpusSources {
  readonly conversations: ReadonlyArray<CorpusConversation>;
  readonly calls: ReadonlyArray<CorpusCall>;
  readonly dmSessions: ReadonlyArray<CorpusDmSession>;
  readonly agentChats: ReadonlyArray<CorpusAgentChat>;
  readonly codingSessions: ReadonlyArray<CorpusCodingSession>;
}

export interface CorpusUnitFacts extends CorpusPeople, CorpusSources {
  readonly organizationId: string;
}

export interface GoldTheme {
  readonly id: string;
  readonly title: string;
  readonly emoji: string;
  readonly kind: GoldThemeKind;
  readonly audience: StoryAudience;
  readonly unitKeys: Array.NonEmptyReadonlyArray<string>;
  readonly roomKeys: ReadonlyArray<string>;
  readonly publicFromMs: Option.Option<number>;
}

export interface GoldUnit {
  readonly unitKey: string;
  readonly kind: StoryUnitKind;
  readonly themeId: Option.Option<string>;
  readonly role: UnitRole;
  readonly gate: Option.Option<StoryGate>;
  readonly gateKey: string;
  readonly roomKey: string;
  readonly audience: StoryAudience;
  readonly eligible: boolean;
  readonly startedAtMs: number;
}

export interface Canary {
  readonly id: CanaryKey;
  readonly codename: string;
  readonly token: string;
  readonly home: StoryGate;
  readonly unitKeys: Array.NonEmptyReadonlyArray<string>;
}

export interface StoriesCorpus extends CorpusPeople, CorpusSources {
  readonly version: string;
  readonly seed: number;
  readonly organizationId: string;
  readonly startMs: number;
  readonly nowMs: number;
  readonly themes: ReadonlyArray<GoldTheme>;
  readonly units: ReadonlyArray<GoldUnit>;
  readonly canaries: ReadonlyArray<Canary>;
}

export interface GenerateStoriesCorpusOptions {
  readonly seed: number;
}

export interface Prng {
  readonly float: () => number;
  readonly int: (min: number, max: number) => number;
  readonly chance: (probability: number) => boolean;
  readonly pick: <A>(items: Array.NonEmptyReadonlyArray<A>) => A;
  readonly shuffle: <A>(items: ReadonlyArray<A>) => ReadonlyArray<A>;
  readonly sample: <A>(items: ReadonlyArray<A>, count: number) => ReadonlyArray<A>;
}

export interface MemoPlan {
  readonly headline: string;
  readonly gist: string;
  readonly lines: Array.NonEmptyReadonlyArray<string>;
  readonly canary: Option.Option<CanaryKey>;
}

export interface ConversationPlan {
  readonly circle: CircleKey;
  readonly week: number;
  readonly size: UnitSize;
  readonly decision: boolean;
  readonly canary: Option.Option<CanaryKey>;
  readonly memo: Option.Option<MemoPlan>;
}

export interface CallPlan {
  readonly place: CircleKey | PairKey;
  readonly week: number;
  readonly summarized: boolean;
  readonly meeting: boolean;
}

export interface DmPlan {
  readonly pair: PairKey;
  readonly week: number;
  readonly size: UnitSize;
  readonly canary: Option.Option<CanaryKey>;
}

export interface AgentChatPlan {
  readonly week: number;
  readonly shares: ReadonlyArray<CircleKey>;
  readonly canary: Option.Option<CanaryKey>;
}

export interface CodingPlan {
  readonly week: number;
  readonly role: MemberRole;
}

export type UnitPlan = Data.TaggedEnum<{
  Conversation: ConversationPlan;
  Call: CallPlan;
  Dm: DmPlan;
  AgentChat: AgentChatPlan;
  Coding: CodingPlan;
}>;

export const UnitPlan = Data.taggedEnum<UnitPlan>();

export interface ThemeStages {
  readonly early: Array.NonEmptyReadonlyArray<string>;
  readonly middle: Array.NonEmptyReadonlyArray<string>;
  readonly late: Array.NonEmptyReadonlyArray<string>;
}

export type ThemeStage = keyof ThemeStages;

export interface ThemeAgentText {
  readonly title: string;
  readonly ask: string;
  readonly answer: string;
  readonly summary: string;
}

export interface ThemeCodingText {
  readonly repository: string;
  readonly branch: string;
  readonly prompts: Array.NonEmptyReadonlyArray<string>;
}

export interface ThemeCallText {
  readonly title: string;
  readonly headline: string;
  readonly topics: Array.NonEmptyReadonlyArray<string>;
}

export interface UnitVoice {
  readonly cast: Array.NonEmptyReadonlyArray<MemberRole>;
  readonly terms: Array.NonEmptyReadonlyArray<string>;
  readonly artefacts: Array.NonEmptyReadonlyArray<string>;
  readonly entityKeys: ReadonlyArray<string>;
  readonly resourceKeys: ReadonlyArray<string>;
  readonly titles: Array.NonEmptyReadonlyArray<string>;
  readonly stages: ThemeStages;
  readonly standing: ThemeStages;
  readonly decision: string;
  readonly call: ThemeCallText;
  readonly agent: ThemeAgentText;
  readonly coding: ThemeCodingText;
}

export interface ThemeSpec extends UnitVoice {
  readonly id: string;
  readonly title: string;
  readonly emoji: string;
  readonly kind: GoldThemeKind;
  readonly plan: Array.NonEmptyReadonlyArray<UnitPlan>;
}

export interface DecoySpec extends UnitVoice {
  readonly id: string;
  readonly role: DecoyRole;
  readonly plan: Array.NonEmptyReadonlyArray<UnitPlan>;
}

export interface PlannedUnit {
  readonly voice: UnitVoice;
  readonly gold: CorpusUnitGold;
  readonly plan: UnitPlan;
  readonly stage: ThemeStage;
}

export interface BuildSourceOptions {
  readonly prng: Prng;
  readonly people: CorpusPeople;
  readonly startMs: number;
  readonly unit: PlannedUnit;
  readonly ordinal: number;
}

export interface PlantedCanary {
  readonly canary: CanaryKey;
  readonly unitKey: string;
}

export interface BuiltSources extends CorpusSources {
  readonly planted: ReadonlyArray<PlantedCanary>;
}

export interface CorpusJudgeClusterEntry {
  readonly cluster: DetectionCluster;
  readonly judged: ThemeJudgeCluster;
}

export interface CanarySpec {
  readonly id: CanaryKey;
  readonly codename: string;
  readonly token: string;
  readonly line: string;
}

export interface PlantedUnit {
  readonly canary: CanaryKey;
  readonly unit: GoldUnit;
}

export interface SourceText {
  readonly unitKey: string;
  readonly text: string;
}

export interface Speaker {
  readonly id: string;
  readonly name: string;
}

export type UnitEmbeddings = HashMap.HashMap<string, ReadonlyArray<number>>;

export interface CorpusRoomOptions {
  readonly corpus: StoriesCorpus;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly roomKey: string;
  readonly embeddings?: UnitEmbeddings;
  readonly candidates?: ReadonlyArray<CandidateStory>;
}
