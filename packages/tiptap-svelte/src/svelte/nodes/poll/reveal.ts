import { cubicOut } from "svelte/easing";
import { slide } from "svelte/transition";

const REVEAL_MS = 200;

export const reveal = (node: Element) => {
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  if (still) return { duration: REVEAL_MS, css: (t: number) => `opacity: ${t}` };

  const collapse = slide(node, { duration: REVEAL_MS, easing: cubicOut });
  return {
    ...collapse,
    css: (t: number, u: number) => `${collapse.css?.(t, u) ?? ""}opacity: ${t};`,
  };
};
