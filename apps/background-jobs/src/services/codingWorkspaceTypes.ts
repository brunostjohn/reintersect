import type { MemberAgentConversationCodingSandbox } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { Effect, Option, Ref } from "effect";
import { Context } from "effect";

export const SANDBOX_WORKSPACE_DIR = "/vercel/sandbox";
export const SANDBOX_DISPLAY_DIR = "/reintersect/sandbox";
export const SANDBOX_BASE_ENVIRONMENT: Readonly<Record<string, string>> = { REINTERSECT: "1" };
export const OUTPUT_LIMIT = 64 * 1024;
export const SETUP_STEP_RESULT_OUTPUT_LIMIT = 8 * 1024;

export interface SandboxGithubCredential {
  readonly accessToken: string;
  readonly expiresAt: Date;
}

export interface CodingSandboxLease {
  readonly row: MemberAgentConversationCodingSandbox;
  readonly wrapper: VercelSandboxInstance;
  readonly githubCredential: (
    repositoryIds: ReadonlyArray<string>,
  ) => Effect.Effect<Option.Option<SandboxGithubCredential>>;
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
  readonly branchName: string;
}

export interface FileOptions {
  readonly path: string;
}

export interface CommandOptions {
  readonly command: string;
  readonly displayCommand?: string;
  readonly cwd?: string;
  readonly env?: Record<string, string>;
  readonly background: boolean;
}
