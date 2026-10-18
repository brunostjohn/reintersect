import type { ReintersectRosterPageRow } from "@reintersect/zero";
import type { ZeroVirtualListController } from "$lib/components/zero";

export interface ReintersectRosterPeer {
  readonly id: string;
  readonly displayName: string;
}

export interface ReintersectRosterOptions {
  readonly teamId: string;
  readonly peer: ReintersectRosterPeer;
}

export type ReintersectRosterStartRow = Pick<ReintersectRosterPageRow, "id" | "displayName">;

export type ReintersectRosterRun = Pick<
  ZeroVirtualListController<ReintersectRosterPageRow, ReintersectRosterStartRow>,
  "loadedRows" | "provenStart" | "provenEnd"
>;
