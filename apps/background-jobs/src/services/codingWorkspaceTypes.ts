import type { MemberAgentConversationCodingSandbox, PrismaService } from "@reintersect/database";
import type { CurrentUser, VercelSandboxInstance } from "@reintersect/effect/services";
import type { Effect, Option, Ref } from "effect";
import type { CodingConversationContext } from "#ai/tools/coding/context";
import type { SandboxImageManifest } from "#services/codingSandboxImage";
import type { GithubCoding } from "#services/githubCoding";
import type { GithubPullRequest } from "./githubCodingPullRequestSchemas";
import { Context } from "effect";

export const SANDBOX_WORKSPACE_DIR = "/reintersect/sandbox";
export const OUTPUT_LIMIT = 64 * 1024;
export const SETUP_STEP_RESULT_OUTPUT_LIMIT = 8 * 1024;

export interface SandboxGithubCredential {
  readonly accessToken: string;
  readonly expiresAt: Date;
}

export interface HandedBranch {
  readonly branch: string;
  readonly tip: string;
  readonly pullRequest: Option.Option<GithubPullRequest>;
}

export interface CodingSandboxLease {
  readonly row: MemberAgentConversationCodingSandbox;
  readonly wrapper: VercelSandboxInstance;
  readonly image: SandboxImageManifest;
  readonly githubCredential: (
    repositoryIds: ReadonlyArray<string>,
  ) => Effect.Effect<Option.Option<SandboxGithubCredential>>;
  readonly shellGit: Effect.Effect<
    Readonly<Record<string, string>>,
    never,
    PrismaService | GithubCoding | CurrentUser | CodingConversationContext
  >;
}

export class CodingSandboxLeaseCache extends Context.Tag(
  "@reintersect/background-jobs/CodingSandboxLeaseCache",
)<CodingSandboxLeaseCache, Ref.Ref<ReadonlyMap<string, CodingSandboxLease>>>() {}

export class CodingRepositoryAccessCache extends Context.Tag(
  "@reintersect/background-jobs/CodingRepositoryAccessCache",
)<CodingRepositoryAccessCache, Ref.Ref<ReadonlyMap<string, ReadonlySet<string>>>>() {}

export class CodingTouchedRepositories extends Context.Tag(
  "@reintersect/background-jobs/CodingTouchedRepositories",
)<CodingTouchedRepositories, Ref.Ref<ReadonlyMap<string, ReadonlySet<string>>>>() {}

export interface RepositoryOptions {
  readonly repositoryId?: string;
}

export interface OpenRepositoryOptions extends RepositoryOptions {
  readonly repositoryId: string;
  readonly bypassCache?: boolean;
  readonly branchName?: string;
  readonly startNewBranch?: boolean;
  readonly continueBranch?: string;
  readonly pullRequest?: string;
  readonly async?: boolean;
}

export interface FileOptions {
  readonly path: string;
}

export interface CommandOptions {
  readonly command: string;
  readonly displayCommand?: string;
  readonly cwd?: string;
  readonly env?: Record<string, string>;
  readonly interactive?: boolean;
  readonly background: boolean;
}
