import type {
  StoryAudience,
  StoryGate,
  StoryGuidanceKind,
  StorySteerKind,
} from "@reintersect/effect/schema";
import type { Array, DateTime, HashSet, Option } from "effect";
import type { StoryWriteRefreshCauseName } from "#stories/jobs/types";
import type { StoryPassApplied } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryHistoryPeriod } from "#stories/write/historyLead";
import type { StoryBlockView, StoryEvidenceEntry, StoryPass } from "#stories/write/types";
import type { DistillStoryPayload } from "./contract.ts";
import type { StoryGuidanceRetireReason } from "./schema.ts";

export type DistillStoryInput = typeof DistillStoryPayload.Type;

export type StoryDistillTrigger = DistillStoryInput["trigger"];

export interface DistillStory {
  readonly organizationId: string;
  readonly storyId: string;
  readonly audience: StoryAudience;
  readonly title: string;
  readonly circleId: Option.Option<string>;
}

export interface StoriesContentOptions {
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
}

export interface DistillLine {
  readonly id: string;
  readonly key: string;
  readonly kind: StoryGuidanceKind;
  readonly text: string;
  readonly byPerson: boolean;
  readonly assertedAt: Option.Option<DateTime.Utc>;
  readonly createdAt: DateTime.Utc;
  readonly updatedAt: Date;
  readonly steerIds: ReadonlyArray<string>;
}

export interface DistillSteer {
  readonly id: string;
  readonly key: string;
  readonly kind: StorySteerKind;
  readonly name: string;
  readonly region: Option.Option<string>;
  readonly instruction: Option.Option<string>;
  readonly before: Option.Option<string>;
  readonly after: Option.Option<string>;
  readonly at: DateTime.Utc;
}

export interface GuidanceGate {
  readonly gate: StoryGate | null;
  readonly lines: ReadonlyArray<DistillLine>;
  readonly steers: ReadonlyArray<DistillSteer>;
}

export interface GuidanceAdd {
  readonly kind: StoryGuidanceKind;
  readonly text: string;
  readonly steerIds: ReadonlyArray<string>;
  readonly assertedAt: Option.Option<DateTime.Utc>;
}

export interface GuidanceUpdate {
  readonly id: string;
  readonly text: string;
  readonly steerIds: ReadonlyArray<string>;
  readonly assertedAt: Option.Option<DateTime.Utc>;
  readonly expectedUpdatedAt: Date;
  readonly contradictedBy: Option.Option<string>;
}

export interface GuidanceMemoryFact {
  readonly steerId: string;
  readonly text: string;
}

export interface GuidanceRetire {
  readonly id: string;
  readonly reason: StoryGuidanceRetireReason;
  readonly expectedUpdatedAt: Date;
}

export interface GuidancePlan {
  readonly adds: ReadonlyArray<GuidanceAdd>;
  readonly updates: ReadonlyArray<GuidanceUpdate>;
  readonly retires: ReadonlyArray<GuidanceRetire>;
  readonly memoryFacts: ReadonlyArray<GuidanceMemoryFact>;
}

export interface GuidanceWritten {
  readonly added: number;
  readonly updatedIds: ReadonlyArray<string>;
  readonly retiredIds: ReadonlyArray<string>;
  readonly steersDistilled: number;
}

export interface LineMemoryChanges {
  readonly retractSteerIds: ReadonlyArray<string>;
  readonly requests: ReadonlyArray<GuidanceMemoryFact>;
}

export interface GuidanceBackoffKey {
  readonly storyId: string;
  readonly gateKey: string;
}

export interface GuidanceBackoff {
  readonly failures: number;
  readonly retryAt: number;
}

export interface BackOffGuidanceOptions {
  readonly key: GuidanceBackoffKey;
  readonly previous: Option.Option<GuidanceBackoff>;
}

export interface GuidanceTally {
  readonly added: number;
  readonly updated: number;
  readonly retired: number;
  readonly steersDistilled: number;
  readonly costUsd: number | null;
}

export interface HistoryEntry {
  readonly blockId: string;
  readonly gate: StoryGate | null;
  readonly at: DateTime.Utc;
  readonly period: StoryHistoryPeriod;
  readonly text: string;
  readonly cites: ReadonlyArray<string>;
}

export interface HistoryEra {
  readonly key: string;
  readonly label: string;
  readonly entries: Array.NonEmptyReadonlyArray<HistoryEntry>;
  readonly cites: ReadonlyArray<string>;
}

export interface CleanupOp {
  readonly op: StoryOp;
  readonly removed: number;
}

export interface DeadCitesOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly evidence: ReadonlyMap<string, StoryEvidenceEntry>;
}

export type DeadCites = HashSet.HashSet<string>;

export interface DistillPassReport {
  readonly pass: StoryPass;
  readonly before: ReadonlyArray<StoryBlockView>;
  readonly after: ReadonlyArray<StoryBlockView>;
  readonly applied: StoryPassApplied;
  readonly erasFolded: number;
  readonly citationsRemoved: number;
  readonly costUsd: number | null;
  readonly lastActivityAt: DateTime.Utc;
}

export interface NowCheck {
  readonly overBudget: boolean;
  readonly stale: boolean;
  readonly cleaned: boolean;
}

export interface NowRefreshMarkOptions {
  readonly cause: StoryWriteRefreshCauseName;
  readonly lastActivityAt: DateTime.Utc;
  readonly nowChangedAt: Option.Option<DateTime.Utc>;
}

export interface WriteNowRefreshMarkOptions {
  readonly storyId: string;
  readonly mark: string;
}
