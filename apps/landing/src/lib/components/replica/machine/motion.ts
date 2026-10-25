import { clamp01, EASE_OUT } from "$lib/components/replica/base/motion";

export const easeOut = (value: number) => EASE_OUT(clamp01(value));

interface RevealOptions {
  progress: number;
  rise?: number;
  blur?: number;
  scale?: number;
  shiftX?: number;
}

export const revealStyle = ({
  progress,
  rise = 0,
  blur = 0,
  scale = 1,
  shiftX = 0,
}: RevealOptions) => {
  const shown = easeOut(progress);
  const hidden = 1 - shown;

  if (hidden === 0) return undefined;

  return [
    `opacity: ${shown}`,
    `transform: translate3d(${hidden * shiftX}px, ${hidden * rise}px, 0) scale(${1 - hidden * (1 - scale)})`,
    `filter: blur(${hidden * blur}px)`,
  ].join("; ");
};

export const growRows = (progress: number) => `${easeOut(progress)}fr`;
