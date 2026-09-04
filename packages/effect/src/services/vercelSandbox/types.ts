import type { NetworkPolicy } from "@vercel/sandbox";

export type { NetworkPolicy as VercelSandboxNetworkPolicy } from "@vercel/sandbox";

export type VercelSandboxCreateOptions =
  | VercelSandboxRuntimeCreateOptions
  | VercelSandboxImageCreateOptions;

interface VercelSandboxBaseCreateOptions {
  readonly environment?: Readonly<Record<string, string>>;
  readonly name: string;
  readonly networkPolicy?: NetworkPolicy;
  readonly ports?: ReadonlyArray<number>;
  readonly tags?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly vcpus?: number;
}

interface VercelSandboxRuntimeCreateOptions extends VercelSandboxBaseCreateOptions {
  readonly image?: never;
  readonly runtime?: string;
}

interface VercelSandboxImageCreateOptions extends VercelSandboxBaseCreateOptions {
  readonly image: string;
  readonly runtime?: never;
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

export interface VercelSandboxCommandLogs {
  readonly output: string;
  readonly stderr: string;
  readonly stdout: string;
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

export interface VercelSandboxGitCloneOptions {
  readonly branch?: string;
  readonly commitId?: string;
  readonly depth?: number;
  readonly password?: string;
  readonly path: string;
  readonly url: string;
  readonly username?: string;
}
