import type { Duration, Effect, HashSet, Option } from "effect";
import type {
  ActResult,
  CandidateCard,
  CandidateSource,
  ChatMessage,
  ConversationCard,
} from "#contract/index";
import type { MessageAnchor, MessageLabel, Placement } from "#rules/index";
import type { SimilarityModel } from "#scorer/index";
import type { ChatScript, ScriptCorrection, ScriptMessage } from "#script/index";
import type { QuietWindowConfig } from "#window/index";

export type SimulationPass = "place" | "batch" | "recheck";

export type ChangeSource = SimulationPass | "explicit" | "person";

export interface PlacementRequest {
  readonly scriptId: string;
  readonly circleId: string;
  readonly batchId: string;
  readonly pass: SimulationPass;
  readonly atMs: number;
  readonly targets: ReadonlyArray<ChatMessage>;
  readonly stream: ReadonlyArray<ChatMessage>;
  readonly lookahead: ReadonlyArray<ChatMessage>;
  readonly cards: ReadonlyArray<CandidateCard>;
  readonly labels: ReadonlyMap<string, MessageLabel>;
  readonly anchors: ReadonlyMap<string, MessageAnchor>;
}

export interface PassResult {
  readonly placements: ReadonlyArray<Placement>;
  readonly escalated: ReadonlyArray<string>;
}

export interface RetrievalRequest {
  readonly targets: ReadonlyArray<ChatMessage>;
  readonly live: ReadonlyArray<ConversationCard>;
  readonly dormant: ReadonlyArray<ConversationCard>;
}

export type Retriever = (request: RetrievalRequest) => ReadonlyArray<CandidateCard>;

export interface SimilarityInput {
  readonly cards: ReadonlyArray<CandidateCard>;
  readonly stream: ReadonlyArray<ChatMessage>;
  readonly labels: ReadonlyMap<string, MessageLabel>;
}

export type SimilarityFactory = (input: SimilarityInput) => SimilarityModel;

export type Placer<E, R> = (request: PlacementRequest) => Effect.Effect<PassResult, E, R>;

export type PlaceSchedule =
  | { readonly _tag: "LinkBatch" }
  | { readonly _tag: "QuietWindow"; readonly window: QuietWindowConfig };

export interface SimulationConfig {
  readonly place: PlaceSchedule;
  readonly batch: QuietWindowConfig;
  readonly recheckDelay: Duration.Duration;
  readonly freezeAfter: Duration.Duration;
  readonly liveWindow: Duration.Duration;
  readonly hysteresisMargin: number;
  readonly hysteresisMinimum: number;
  readonly streamWindow: number;
  readonly lookahead: number;
  readonly maxTargets: number;
}

export interface SimulateOptions<E, R> {
  readonly script: ChatScript;
  readonly place: Placer<E, R>;
  readonly retrieve?: Retriever;
  readonly config?: SimulationConfig;
}

export interface LabelChange {
  readonly messageId: string;
  readonly atMs: number;
  readonly source: ChangeSource;
  readonly conversation: Option.Option<string>;
  readonly confidence: number;
  readonly provisional: boolean;
  readonly origin: string;
  readonly batchId: Option.Option<string>;
  readonly batchPosition: Option.Option<number>;
  readonly inBatchRef: Option.Option<string>;
}

export interface CandidateLog {
  readonly id: string;
  readonly source: CandidateSource;
  readonly retrievalRank: Option.Option<number>;
  readonly gold: Option.Option<string>;
}

export interface BatchLog {
  readonly batchId: string;
  readonly circleId: string;
  readonly pass: SimulationPass;
  readonly atMs: number;
  readonly targetIds: ReadonlyArray<string>;
  readonly candidates: ReadonlyArray<CandidateLog>;
  readonly dormantGold: ReadonlyArray<string>;
  readonly dormantSearch: boolean;
  readonly escalated: ReadonlyArray<string>;
  readonly ignored: number;
}

export interface PassTimes {
  readonly place: Option.Option<number>;
  readonly batch: Option.Option<number>;
  readonly recheck: Option.Option<number>;
}

export interface MessageTimeline {
  readonly messageId: string;
  readonly circleId: string;
  readonly arrivedAtMs: number;
  readonly gold: string;
  readonly passes: PassTimes;
  readonly changes: ReadonlyArray<LabelChange>;
}

export interface SimulationResult {
  readonly scriptId: string;
  readonly timelines: ReadonlyArray<MessageTimeline>;
  readonly batches: ReadonlyArray<BatchLog>;
  readonly violations: number;
  readonly escalated: ReadonlyArray<string>;
}

export interface LabelEntry {
  readonly conversation: Option.Option<string>;
  readonly confidence: number;
  readonly provisional: boolean;
  readonly pinned: boolean;
  readonly overridable: boolean;
  readonly arrivedAtMs: number;
}

export interface Pending {
  readonly id: string;
  readonly order: number;
  readonly atMs: number;
}

export interface Recheck {
  readonly atMs: number;
  readonly ids: ReadonlyArray<string>;
}

export interface CircleScript {
  readonly script: ChatScript;
  readonly circleId: string;
  readonly startMs: number;
  readonly memberIds: HashSet.HashSet<string>;
  readonly arrivals: ReadonlyMap<string, number>;
  readonly order: ReadonlyMap<string, number>;
  readonly acts: ReadonlyMap<string, ActResult>;
  readonly messages: ReadonlyArray<ScriptMessage>;
  readonly corrections: ReadonlyArray<ScriptCorrection>;
  readonly gold: ReadonlyMap<string, string>;
}

export interface CircleState {
  readonly arrived: number;
  readonly corrected: number;
  readonly pendingPlace: ReadonlyArray<Pending>;
  readonly pendingBatch: ReadonlyArray<Pending>;
  readonly rechecks: ReadonlyArray<Recheck>;
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly anchors: ReadonlyMap<string, MessageAnchor>;
  readonly changes: ReadonlyArray<LabelChange>;
  readonly batches: ReadonlyArray<BatchLog>;
  readonly passTimes: ReadonlyMap<string, PassTimes>;
  readonly counter: number;
  readonly violations: number;
  readonly escalated: HashSet.HashSet<string>;
}
