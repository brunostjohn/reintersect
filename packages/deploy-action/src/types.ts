import type { Effect, Option, Redacted } from "effect";
import type {
  IssueCommentError,
  OidcTokenUnavailableError,
  ReintersectCliNotFoundError,
  ReintersectCliSpawnError,
} from "./errors";

export type DeployTarget = "preview" | "production";

export type PreviewMode = "auto" | "true" | "false";

export interface PullRequestContext {
  readonly number: number;
  readonly headSha: string;
  readonly headRepository: Option.Option<string>;
}

export interface WorkflowContext {
  readonly eventName: string;
  readonly ref: string;
  readonly sha: string;
  readonly repository: string;
  readonly workspace: string;
  readonly defaultBranch: Option.Option<string>;
  readonly pullRequest: Option.Option<PullRequestContext>;
}

export interface ActionInputs {
  readonly appId: string;
  readonly directory: string;
  readonly preview: PreviewMode;
  readonly baseUrl: string;
  readonly comment: boolean;
}

export interface Annotation {
  readonly title?: string;
  readonly file?: string;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly startColumn?: number;
  readonly endColumn?: number;
}

export interface ActionToolkitShape {
  readonly context: WorkflowContext;
  readonly input: (name: string) => Effect.Effect<string>;
  readonly idToken: (audience: string) => Effect.Effect<string, OidcTokenUnavailableError>;
  readonly setSecret: (value: string) => Effect.Effect<void>;
  readonly setOutput: (name: string, value: string) => Effect.Effect<void>;
  readonly info: (message: string) => Effect.Effect<void>;
  readonly notice: (message: string, annotation?: Annotation) => Effect.Effect<void>;
  readonly warning: (message: string, annotation?: Annotation) => Effect.Effect<void>;
  readonly error: (message: string, annotation?: Annotation) => Effect.Effect<void>;
  readonly fail: (message: string) => Effect.Effect<void>;
  readonly group: <A, E, R>(name: string, effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

export interface IssueComment {
  readonly id: number;
  readonly body: string;
  readonly url: string;
  readonly authorIsBot: boolean;
}

export interface IssueCommentsShape {
  readonly list: (
    issueNumber: number,
  ) => Effect.Effect<ReadonlyArray<IssueComment>, IssueCommentError>;
  readonly create: (options: {
    readonly issueNumber: number;
    readonly body: string;
  }) => Effect.Effect<IssueComment, IssueCommentError>;
  readonly update: (options: {
    readonly commentId: number;
    readonly body: string;
  }) => Effect.Effect<IssueComment, IssueCommentError>;
}

export interface CliRunOptions {
  readonly directory: string;
  readonly args: ReadonlyArray<string>;
  readonly env: Readonly<Record<string, string>>;
}

export interface CliCapture {
  readonly exitCode: number;
  readonly stdout: string;
}

export type CliRunError = ReintersectCliNotFoundError | ReintersectCliSpawnError;

export interface ReintersectCliShape {
  readonly capture: (options: CliRunOptions) => Effect.Effect<CliCapture, CliRunError>;
}

export interface ProjectSession {
  readonly directory: string;
  readonly appId: string;
  readonly baseUrl: string;
  readonly deployToken: Redacted.Redacted<string>;
}
