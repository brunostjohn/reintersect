import type { ChatScript, FakeStructuringEvent, ScriptEvent } from "@reintersect/chat-structuring";
import type { SessionContext } from "@reintersect/zero";
import type { Array, HashMap, HashSet, Option, Ref } from "effect";

export type ReplaySpeed = "instant" | "1x" | "4x";

export type ReplayStructurer = "scripted" | "none" | "real";

export type ReplayDeferred = "run" | "skip";

export interface ReplayOptions {
  readonly scriptId: string;
  readonly speed: ReplaySpeed;
  readonly structurer: ReplayStructurer;
  readonly circleSlug: Option.Option<string>;
  readonly fresh: boolean;
  readonly asPersonId: Option.Option<string>;
  readonly seed: number;
  readonly deferred: ReplayDeferred;
}

export type ReplayRequest =
  | { readonly kind: "help" }
  | { readonly kind: "run"; readonly options: ReplayOptions };

export type ReplayIdentity =
  | { readonly kind: "admin" }
  | { readonly kind: "replay"; readonly email: string }
  | { readonly kind: "agent" };

export interface ReplayPerson {
  readonly personId: string;
  readonly name: string;
  readonly identity: ReplayIdentity;
}

export interface ReplayCirclePlan {
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly description: string;
}

export type ReplayStep =
  | { readonly kind: "script"; readonly atMs: number; readonly event: ScriptEvent }
  | {
      readonly kind: "structure";
      readonly atMs: number;
      readonly events: Array.NonEmptyReadonlyArray<FakeStructuringEvent>;
    };

export interface ReplayStepsOptions {
  readonly script: ChatScript;
  readonly structure: ReadonlyArray<FakeStructuringEvent>;
}

export interface ReplayClockOptions {
  readonly speed: ReplaySpeed;
  readonly startedAtMs: number;
  readonly lastAtMs: number;
}

export interface ReplayMention {
  readonly name: string;
  readonly memberId: string;
}

export interface ReplayMember {
  readonly ctx: SessionContext;
  readonly name: string;
}

export interface ReplayWorld {
  readonly script: ChatScript;
  readonly options: ReplayOptions;
  readonly teamId: string;
  readonly slug: string;
  readonly admin: SessionContext;
  readonly members: ReadonlyMap<string, ReplayMember>;
  readonly authors: ReadonlyMap<string, string>;
}

export interface ReplayStepContext {
  readonly world: ReplayWorld;
  readonly state: Ref.Ref<ReplayState>;
  readonly atMs: number;
}

export interface ReplayState {
  readonly messages: HashMap.HashMap<string, string>;
  readonly filedOnSend: HashSet.HashSet<string>;
  readonly deleted: HashSet.HashSet<string>;
  readonly conversations: HashMap.HashMap<string, string>;
  readonly revisions: HashMap.HashMap<string, number>;
  readonly skipped: ReadonlyArray<string>;
  readonly failed: ReadonlyArray<string>;
}

export interface ReplaySummary {
  readonly path: string;
  readonly url: string;
  readonly messages: number;
  readonly conversations: number;
  readonly corrections: number;
  readonly exactMatchF1: number;
  readonly skipped: ReadonlyArray<string>;
  readonly failed: ReadonlyArray<string>;
}
