import type { BlockUiDocument, BlockUiNode } from "#isomorphic/blockUi/types.ts";
import type {
  BlockUiAttribution,
  IntegrationBlockTally,
  IntegrationBlockViewerValue,
} from "#isomorphic/blockUiView/types.ts";

export type FuzzMode = "realistic" | "chaos";

export type FuzzProfile = "plain" | "wide" | "deep" | "long" | "dense" | "mixed" | "table";

export type FuzzTheme = "deploy" | "incident" | "poll" | "ticket" | "metrics";

export interface FuzzOptions {
  readonly seed: number;
  readonly mode: FuzzMode;
}

export interface FuzzAudienceSlot {
  readonly slot: string;
  readonly tree: BlockUiDocument;
  readonly visible: boolean;
}

export interface FuzzedBlock {
  readonly seed: number;
  readonly mode: FuzzMode;
  readonly profile: FuzzProfile;
  readonly document: BlockUiDocument;
  readonly slots: ReadonlyArray<FuzzAudienceSlot>;
  readonly tallies: ReadonlyArray<IntegrationBlockTally>;
  readonly viewerValues: ReadonlyArray<IntegrationBlockViewerValue>;
  readonly attribution: BlockUiAttribution;
}

export type FuzzAttrs = { readonly [key: string]: unknown };

export interface ProseBudget {
  left: number;
}

export interface LabelGroup {
  readonly taken: Set<string>;
}

export interface NestingFlags {
  readonly form: boolean;
  readonly audience: boolean;
  readonly tabs: boolean;
  readonly section: boolean;
  readonly column: boolean;
  readonly stack: boolean;
  readonly quoted: boolean;
  readonly lists: number;
}

export interface Placement extends NestingFlags {
  readonly parent: string;
  readonly parentAttrs: FuzzAttrs | undefined;
  readonly depth: number;
  readonly allowance: number;
  readonly labels: LabelGroup | undefined;
  readonly prose: ProseBudget | undefined;
}

export interface FuzzField {
  readonly type: string;
  readonly attrs: FuzzAttrs;
  readonly values: ReadonlyArray<string>;
}

export type FuzzNode = BlockUiNode;
