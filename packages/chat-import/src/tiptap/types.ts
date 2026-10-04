import type { ConvertContext, JSONContent, JSONMark } from "#types";

export interface InlineScope {
  readonly context: ConvertContext;
  readonly marks: ReadonlyArray<JSONMark>;
}

export interface ListItemInput {
  readonly ordered: boolean;
  readonly indent: number;
  readonly content: ReadonlyArray<JSONContent>;
}
