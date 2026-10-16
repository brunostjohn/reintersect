import type { Option } from "effect";

export type EventTriggerMode = "O" | "R" | "A";

export interface MigrationFolder {
  readonly name: string;
  readonly sql: string;
}

export interface AppliedMigrationRow {
  readonly name: string;
  readonly finished: boolean;
  readonly rolledBack: boolean;
}

export interface ZeroEventTrigger {
  readonly name: string;
  readonly mode: EventTriggerMode;
}

export interface ZeroDdlState {
  readonly triggers: ReadonlyArray<ZeroEventTrigger>;
  readonly snapshotShards: ReadonlyArray<string>;
  readonly slots: ReadonlyArray<string>;
}

export interface PlanMigrationsOptions {
  readonly migrations: ReadonlyArray<MigrationFolder>;
  readonly applied: Option.Option<ReadonlyArray<AppliedMigrationRow>>;
  readonly zero: ZeroDdlState;
}

export interface PrismaOnlyPlan {
  readonly _tag: "PrismaOnly";
  readonly reason: string;
}

export interface QuietPlan {
  readonly _tag: "Quiet";
  readonly migrations: ReadonlyArray<MigrationFolder>;
  readonly remaining: number;
}

export type MigrationPlan = PrismaOnlyPlan | QuietPlan;

export interface QuietScriptOptions {
  readonly sql: string;
  readonly zero: ZeroDdlState;
}
