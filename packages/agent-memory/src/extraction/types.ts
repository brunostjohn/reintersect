import type { HandleRegistry } from "@reintersect/effect/utils/handleRegistry";
import type { MemoryRecordOperation } from "#schema/operations";
import type {
  MemoryCircleSource,
  MemoryExistingMemorySource,
  MemoryNewMessageSource,
  MemoryPersonSource,
  MemoryRepositorySource,
} from "#source/types";
import type { DecodedMemoryClarification } from "./clarifications";
import type { MemoryValidationIssue } from "./invariants";

export type MemoryHandleKind = "member" | "guest" | "circle" | "repository" | "memory" | "message";

export interface MemoryMemberHandleResolution {
  readonly kind: "member";
  readonly person: MemoryPersonSource;
}

export interface MemoryGuestHandleResolution {
  readonly kind: "guest";
  readonly person: MemoryPersonSource;
}

export interface MemoryCircleHandleResolution {
  readonly kind: "circle";
  readonly circle: MemoryCircleSource;
}

export interface MemoryRepositoryHandleResolution {
  readonly kind: "repository";
  readonly repository: MemoryRepositorySource;
}

export interface MemoryMemoryHandleResolution {
  readonly kind: "memory";
  readonly memory: MemoryExistingMemorySource;
}

export interface MemoryMessageHandleResolution {
  readonly kind: "message";
  readonly message: MemoryNewMessageSource;
}

export type MemoryHandleResolution =
  | MemoryMemberHandleResolution
  | MemoryGuestHandleResolution
  | MemoryCircleHandleResolution
  | MemoryRepositoryHandleResolution
  | MemoryMemoryHandleResolution
  | MemoryMessageHandleResolution;

export type MemoryExtractionHandleRegistry = HandleRegistry<
  MemoryHandleKind,
  MemoryHandleResolution
>;

export interface MemoryDropCounts {
  readonly secret: number;
  readonly invalid: number;
  readonly duplicate: number;
  readonly blockedByForget: number;
}

export interface DecodedMemoryExtraction {
  readonly operations: ReadonlyArray<MemoryRecordOperation>;
  readonly clarifications: ReadonlyArray<DecodedMemoryClarification>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
  readonly dropped: MemoryDropCounts;
  readonly repairable: boolean;
}
