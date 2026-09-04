import type { RecentActivityEntry } from "./schema";

export interface RecentActivityRecord {
  readonly memberId: string;
  readonly entry: RecentActivityEntry;
}
