import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { Option } from "effect";

export interface PushCommitIdentity {
  readonly name: string;
  readonly email: string;
  readonly date: string;
}

export interface PushedCommit {
  readonly sha: string;
  readonly parents: ReadonlyArray<string>;
  readonly message: string;
  readonly author: PushCommitIdentity;
  readonly committer: PushCommitIdentity;
}

export interface PushIdentity {
  readonly name: string;
  readonly email: string;
}

export interface PushAttribution {
  readonly participants: ReadonlyArray<PushIdentity>;
  readonly agent: PushIdentity;
}

export interface PushDecisionInput {
  readonly head: string;
  readonly remoteHead: Option.Option<string>;
  readonly remoteHeadIsAncestor: boolean;
  readonly publishedHeadSha: string | null;
}

export type PushDecision =
  | { readonly _tag: "UpToDate" }
  | { readonly _tag: "Push"; readonly expected: string; readonly adopted: boolean }
  | { readonly _tag: "Moved"; readonly remoteHead: string };

export interface PushRepository {
  readonly sandbox: VercelSandboxInstance;
  readonly localPath: string;
}
