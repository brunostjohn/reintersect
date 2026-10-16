import type { Effect, Scope } from "effect";

export type OutputMode = "ink" | "plain" | "json";

export type Tone = "info" | "success" | "warning" | "error";

export interface LoginPrompt {
  readonly userCode: string;
  readonly verificationUri: string;
}

export interface SignedIn {
  readonly workspace: string;
  readonly email: string;
  readonly file: string;
}

export interface TaskSpec {
  readonly id: string;
  readonly label: string;
  readonly running: string;
  readonly done: string;
}

export type TaskState = "pending" | "running" | "done" | "skipped" | "failed";

export interface TaskView extends TaskSpec {
  readonly state: TaskState;
  readonly detail?: string;
}

export interface TaskListSpec {
  readonly title: string;
  readonly tasks: ReadonlyArray<TaskSpec>;
}

export interface TaskControls {
  readonly run: <A, E, R>(
    id: string,
    effect: Effect.Effect<A, E, R>,
    detail?: (value: A) => string,
  ) => Effect.Effect<A, E, R>;
  readonly skip: (id: string, detail: string) => Effect.Effect<void>;
}

export interface ReportField {
  readonly label: string;
  readonly value: string;
}

export interface ResultReport {
  readonly title: string;
  readonly fields: ReadonlyArray<ReportField>;
  readonly notes: ReadonlyArray<string>;
  readonly json: unknown;
}

export interface TableColumn {
  readonly key: string;
  readonly title: string;
}

export interface TableView {
  readonly columns: ReadonlyArray<TableColumn>;
  readonly rows: ReadonlyArray<Readonly<Record<string, string>>>;
  readonly empty: string;
}

export interface LogLineView {
  readonly level: string;
  readonly message: string;
}

export interface LogEntryView {
  readonly receivedAt: Date;
  readonly outcome: string;
  readonly deliveryId: string | null;
  readonly cpuTimeMs: number;
  readonly logs: ReadonlyArray<LogLineView>;
  readonly exceptions: ReadonlyArray<{ readonly name: string; readonly message: string }>;
  readonly droppedLogs: number;
  readonly truncated: boolean;
}

export interface LogStream {
  readonly push: (entries: ReadonlyArray<LogEntryView>) => Effect.Effect<void>;
  readonly follow: Effect.Effect<void>;
}

export type RelayState = "starting" | "connected" | "reconnecting";

export interface DevApp {
  readonly name: string;
  readonly slug: string;
  readonly created: boolean;
  readonly playgroundUrl: string;
}

export interface DeliveryView {
  readonly type: string;
  readonly status: number;
  readonly durationMs: number;
  readonly failure?: string;
}

export interface DevPanel {
  readonly building: Effect.Effect<void>;
  readonly buildFailed: (messages: ReadonlyArray<string>) => Effect.Effect<void>;
  readonly synced: (app: DevApp, first: boolean) => Effect.Effect<void>;
  readonly localServer: (origin: string) => Effect.Effect<void>;
  readonly relay: (state: RelayState) => Effect.Effect<void>;
  readonly delivery: (delivery: DeliveryView) => Effect.Effect<void>;
  readonly notice: (text: string, tone: Tone) => Effect.Effect<void>;
}

export type FindingSeverity = "error" | "warning" | "info";

export interface CheckFinding {
  readonly severity: FindingSeverity;
  readonly code: string;
  readonly message: string;
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly endLine?: number;
  readonly endColumn?: number;
  readonly hint?: string;
}

export interface CheckReport {
  readonly findings: ReadonlyArray<CheckFinding>;
}

export interface CliOutputShape {
  readonly mode: OutputMode;
  readonly message: (text: string, tone?: Tone) => Effect.Effect<void>;
  readonly login: <A, E, R>(
    prompt: LoginPrompt,
    awaiting: Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, R>;
  readonly signedIn: (summary: SignedIn) => Effect.Effect<void>;
  readonly tasks: <A, E, R>(
    spec: TaskListSpec,
    run: (controls: TaskControls) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, R>;
  readonly report: (report: ResultReport) => Effect.Effect<void>;
  readonly table: (table: TableView) => Effect.Effect<void>;
  readonly logs: Effect.Effect<LogStream, never, Scope.Scope>;
  readonly dev: Effect.Effect<DevPanel, never, Scope.Scope>;
  readonly findings: (report: CheckReport) => Effect.Effect<void>;
  readonly failure: (text: string, tag: string) => Effect.Effect<void>;
}
