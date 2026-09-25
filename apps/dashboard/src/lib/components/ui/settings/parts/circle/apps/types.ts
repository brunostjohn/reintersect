import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type AppStreamSettingsRowData = QueryResultType<typeof queries.appStreams.forCircle>[number];

export interface AppStreamRowActions {
  readonly onedit?: (stream: AppStreamSettingsRowData) => void;
  readonly onregenerate?: (stream: AppStreamSettingsRowData) => void;
  readonly onrevoke?: (stream: AppStreamSettingsRowData) => void;
}
