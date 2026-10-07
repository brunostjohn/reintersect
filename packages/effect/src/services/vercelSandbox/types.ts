import type {
  HarnessV1NetworkSandboxSession,
  HarnessV1RequestTransformation,
} from "@ai-sdk/harness";
import type { NetworkPolicy } from "@vercel/sandbox";
import type { Effect, Predicate, Redacted } from "effect";
import type { HarnessCredentialBrokerError } from "./errors";

export type { NetworkPolicy as VercelSandboxNetworkPolicy } from "@vercel/sandbox";

export interface VercelSandboxCreateOptions {
  readonly environment?: Readonly<Record<string, string>>;
  readonly image: string;
  readonly name: string;
  readonly networkPolicy?: NetworkPolicy;
  readonly ports?: ReadonlyArray<number>;
  readonly tags?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly vcpus?: number;
}

export interface VercelSandboxCommandOptions {
  readonly args?: ReadonlyArray<string>;
  readonly command: string;
  readonly cwd?: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly ownership?: "background" | "foreground";
  readonly sudo?: boolean;
  readonly timeoutMs?: number;
}

export interface VercelSandboxCredentials {
  readonly projectId: string;
  readonly teamId: string;
  readonly token: string;
}

export interface VercelSandboxShellCommandOptions {
  readonly command: string;
  readonly cwd?: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly sudo?: boolean;
  readonly timeoutMs?: number;
}

export interface VercelSandboxCommandResult {
  readonly commandId: string;
  readonly exitCode: number;
  readonly output: string;
  readonly stderr: string;
  readonly stdout: string;
}

export interface VercelSandboxInteractiveSession {
  readonly token: Redacted.Redacted<string>;
  readonly url: string;
}

export interface VercelSandboxCommandLogs {
  readonly output: string;
  readonly stderr: string;
  readonly stdout: string;
}

export interface VercelSandboxCommandLog {
  readonly stream: "stdout" | "stderr";
  readonly data: string;
}

export interface VercelSandboxFileInfo {
  readonly isDirectory: boolean;
  readonly isSymbolicLink: boolean;
  readonly mode: number;
  readonly name: string;
  readonly path: string;
  readonly size: number;
}

export interface VercelSandboxListFilesOptions {
  readonly respectGitIgnore?: boolean;
  readonly depth?: number;
  readonly path: string;
  readonly prune?: ReadonlyArray<string>;
  readonly include?: ReadonlyArray<string>;
  readonly exclude?: ReadonlyArray<string>;
  readonly limit?: number;
}

export interface VercelSandboxFileListing {
  readonly entries: ReadonlyArray<VercelSandboxFileInfo>;
  readonly truncated: boolean;
}

export interface VercelSandboxReadFileOptions {
  readonly path: string;
}

export interface VercelSandboxWriteFileOptions {
  readonly content: string | Uint8Array;
  readonly mode?: number;
  readonly path: string;
}

export interface VercelSandboxDeleteFileOptions {
  readonly path: string;
  readonly recursive?: boolean;
}

export interface HarnessSandboxSessionOptions {
  readonly credential: Redacted.Redacted<string>;
  readonly environment: Readonly<Record<string, string>>;
  readonly workingDirectory: string;
  readonly logAnnotations?: Readonly<Record<string, string>>;
  readonly sensitiveValues?: ReadonlyArray<string>;
}

export interface HarnessSandboxSession {
  readonly installedTransformations: Effect.Effect<ReadonlyArray<HarnessV1RequestTransformation>>;
  readonly reissueCredential: (
    next: Redacted.Redacted<string>,
  ) => Effect.Effect<void, HarnessCredentialBrokerError>;
  readonly withdrawRequestTransformations: (
    predicate: Predicate.Predicate<HarnessV1RequestTransformation>,
  ) => Effect.Effect<void, HarnessCredentialBrokerError>;
  readonly session: HarnessV1NetworkSandboxSession;
}

export interface VercelSandboxGitCloneOptions {
  readonly branch?: string;
  readonly commitId?: string;
  readonly depth?: number;
  readonly password?: string;
  readonly path: string;
  readonly url: string;
  readonly username?: string;
}
