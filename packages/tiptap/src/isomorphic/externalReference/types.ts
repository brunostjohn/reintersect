import type { ExternalReferenceAttrs } from "./attrs.ts";

export interface ExternalReferenceOptions {
  contexts?: Map<unknown, unknown>;
}

export interface ReferenceBlockOptions {
  contexts?: Map<unknown, unknown>;
}

export type ReferenceDisplay = "link" | "chip" | "block";

export type ReferenceNodeForm = Exclude<ReferenceDisplay, "link">;

export interface ReferenceNodeOccurrence {
  readonly provider: ExternalReferenceAttrs["provider"];
  readonly identifier: string;
  readonly url: string;
  readonly title: string | null;
  readonly form: ReferenceNodeForm;
}

export interface ReplaceRangeWithReferenceOptions {
  from: number;
  to: number;
  attrs: ExternalReferenceAttrs;
  display: ReferenceDisplay;
}

export interface SetReferenceDisplayOptions {
  pos: number;
  display: ReferenceDisplay;
}

export interface RemoveReferenceOptions {
  pos: number;
}

export type LinkRangeToReferenceOptions = ReplaceRangeWithReferenceOptions;

export interface ParseReferenceUrlOptions {
  readonly appOrigins: ReadonlyArray<string>;
  readonly shareOrigins?: ReadonlyArray<string>;
}
