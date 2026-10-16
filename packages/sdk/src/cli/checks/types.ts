import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { Option } from "effect";
import type { AppSpec, BlockSpec } from "#app/specTypes";
import type { CheckFinding } from "#cli/ui/types";
import type { ActionTable, BlockTree } from "#testing/types";

export type { CheckFinding, CheckReport, FindingSeverity } from "#cli/ui/types";

export type Findings = ReadonlyArray<CheckFinding>;

export interface SourceFile {
  readonly path: string;
  readonly text: string;
}

export interface CheckedApp {
  readonly entry: string;
  readonly exportName: "app" | "default";
  readonly spec: AppSpec;
  readonly manifest: Option.Option<ReintersectAppManifest>;
  readonly manifestError: Option.Option<string>;
}

export interface CheckInput {
  readonly app: CheckedApp;
  readonly sources: ReadonlyArray<SourceFile>;
  readonly devVars: Readonly<Record<string, string>>;
  readonly appId: Option.Option<string>;
}

export type SampleMode = "minimal" | "full";

export interface RenderCase {
  readonly mode: SampleMode;
  readonly props: unknown;
  readonly state: unknown;
}

export interface RenderedBlock {
  readonly block: BlockSpec;
  readonly mode: SampleMode;
  readonly tree: BlockTree;
  readonly actions: ActionTable;
}

export interface RenderOutcome {
  readonly findings: Findings;
  readonly rendered: ReadonlyArray<RenderedBlock>;
}
