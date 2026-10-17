import { m } from "@reintersect/copy/messages";
import { useEffect, useLayoutEffect, useRef } from "react";
import { showToast } from "@/lib/toast";

interface PaneLandingsOptions {
  readonly ready: boolean;
  readonly permalinked: boolean;
  readonly decisionJump: (() => void) | null;
  readonly revealTop: boolean;
  readonly toTop: (() => void) | null;
  readonly missingKey: string | null;
}

export const usePaneLandings = ({
  ready,
  permalinked,
  decisionJump,
  revealTop,
  toTop,
  missingKey,
}: PaneLandingsOptions) => {
  const latest = useRef({ decisionJump, toTop });
  const free = ready && !permalinked;
  const decisionReady = free && decisionJump !== null;
  const topReady = free && revealTop && toTop !== null && !decisionReady;

  useLayoutEffect(() => {
    latest.current = { decisionJump, toTop };
  });

  useEffect(() => {
    if (decisionReady) latest.current.decisionJump?.();
  }, [decisionReady]);

  useEffect(() => {
    if (topReady) latest.current.toTop?.();
  }, [topReady]);

  useEffect(() => {
    if (missingKey === null) return;

    showToast({ kind: "error", title: m.circle_chat_pane_permalink_missing() });
  }, [missingKey]);
};
