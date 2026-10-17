import type { ChatComposerDraftTarget, ChatComposerLayout } from "./ChatComposer";
import { useLayoutEffect, useRef, useState } from "react";
import { chatComposerKey } from "./ChatComposer";

const restingHeights = new Map<string, number>();

export const useComposerHeight = (draft: ChatComposerDraftTarget, restHeight: number) => {
  const key = chatComposerKey(draft);
  const [height, setHeight] = useState(() => restingHeights.get(key) ?? restHeight);
  const latest = useRef({ key, restHeight });

  useLayoutEffect(() => {
    latest.current = { key, restHeight };
  });

  const [onHeightChange] = useState(() => (layout: ChatComposerLayout) => {
    const { key: current, restHeight: floor } = latest.current;
    if (layout.resting && layout.height >= floor) restingHeights.set(current, layout.height);

    setHeight(layout.height);
  });

  return { height, onHeightChange };
};
