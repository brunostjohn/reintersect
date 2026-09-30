export interface SegmentStartRow {
  readonly id: string;
  readonly startMs: number;
  readonly seq: number;
}

export interface MessageStartRow {
  readonly id: string;
  readonly createdAt: number;
}

export type RecapDecisionMode = "make" | "update";

export interface RecapDecisionLink {
  readonly title: string;
  readonly href: string;
}

export type RecapDecisionRowModel =
  | ({ readonly state: "open" } & RecapDecisionLink)
  | ({ readonly state: "update"; readonly pending: boolean } & RecapDecisionLink)
  | { readonly state: "make"; readonly pending: boolean };

export interface RecapDecisionRecord {
  readonly id: string;
  readonly titleText: string;
  readonly createdAt: number;
}
