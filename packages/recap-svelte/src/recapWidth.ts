import { readThenWrite } from "./recapFrame";

export const trackWidth = (onWidth: (width: number) => void) => (node: HTMLElement) => {
  const cancel = readThenWrite(() => {
    const next = node.clientWidth;

    return () => onWidth(next);
  });
  const observer = new ResizeObserver(([entry]) => {
    if (entry) onWidth(entry.contentRect.width);
  });

  observer.observe(node);

  return () => {
    cancel();
    observer.disconnect();
  };
};
