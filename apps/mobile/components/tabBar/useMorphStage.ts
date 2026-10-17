import type { TabEntryId } from "@/lib/tabBar/types";
import { useState } from "react";

export interface MorphStageOptions {
  readonly idle: boolean;
  readonly liveId: TabEntryId | undefined;
  readonly returnId: TabEntryId;
}

export const useMorphStage = ({ idle, liveId, returnId }: MorphStageOptions) => {
  const [held, setHeld] = useState({ liveId, returnId });
  const stale = held.liveId !== liveId || held.returnId !== returnId;

  if (idle) return held;
  if (stale) setHeld({ liveId, returnId });

  return { liveId, returnId };
};
