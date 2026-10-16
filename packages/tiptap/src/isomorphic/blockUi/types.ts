import type { BlockRootAttrs } from "./attrs";

export interface BlockUiMark {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: unknown };
}

export interface BlockUiNode {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: unknown };
  readonly content?: ReadonlyArray<BlockUiNode>;
  readonly marks?: ReadonlyArray<BlockUiMark>;
  readonly text?: string;
}

export interface BlockUiDocument {
  readonly type: "uiBlock";
  readonly attrs: BlockRootAttrs;
  readonly content: ReadonlyArray<BlockUiNode>;
}

export type BlockUiPath = ReadonlyArray<string | number>;

export interface BlockUiValidationOptions {
  readonly stored?: boolean;
}

export interface BlockUiTallies {
  readonly [input: string]: { readonly [value: string]: number };
}

export interface BlockUiTextContext {
  readonly viewerless: true;
  readonly tallies?: BlockUiTallies;
}
