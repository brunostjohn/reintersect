import type { ChatRow } from "@/components/chat/model/types";
import { useMemo, useState } from "react";
import { MATERIALISE_MS, MATERIALISE_SPREAD_MS } from "@/components/chat/model/chatArrival";
import { chipSnapshot, createArrivalLedger, hintSnapshot } from "./machineArrivals";
import { REVEAL_MS } from "./machineMotion";

const CHIP_PLAY_MS = MATERIALISE_MS + MATERIALISE_SPREAD_MS;
const HINT_PLAY_MS = REVEAL_MS + MATERIALISE_SPREAD_MS;

export const useMachineArrivals = (rows: ReadonlyArray<ChatRow>) => {
  const [chips] = useState(() => createArrivalLedger({ stagger: true, playMs: CHIP_PLAY_MS }));
  const [hints] = useState(() => createArrivalLedger({ stagger: false, playMs: HINT_PLAY_MS }));

  useMemo(() => {
    const now = Date.now();

    chips.observe(chipSnapshot(rows), now);
    hints.observe(hintSnapshot(rows), now);
  }, [chips, hints, rows]);

  return useMemo(() => ({ chips, hints }), [chips, hints]);
};
