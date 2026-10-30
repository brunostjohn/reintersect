import type { Option } from "effect";
import type { ScheduleImportBindReferencesOptions } from "#chatImport/types";

export interface BindReferencesPageOptions extends ScheduleImportBindReferencesOptions {
  readonly pageSize?: number;
}

export interface ReferencesPageQuery {
  readonly importId: string;
  readonly cursor: string | undefined;
  readonly pageSize: number;
}

export interface SourcedReferencesPageQuery extends ReferencesPageQuery {
  readonly source: ScheduleImportBindReferencesOptions["source"];
}

export interface ReferencesPage {
  readonly messageIds: ReadonlyArray<string>;
  readonly postIds: ReadonlyArray<string>;
  readonly next: Option.Option<string>;
}
