import { hydratedTimeFormat } from "#svelte/nodes/hydratedTime.ts";

export const deadlineLabel = hydratedTimeFormat(
  { dateStyle: "medium", timeStyle: "short" },
  { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
);
