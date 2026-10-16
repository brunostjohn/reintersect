import type { NodeRendererOptions } from "#svelte/staticRenderer/types.ts";
import {
  planRenderSegments,
  sanitizeRenderConfigs,
} from "#svelte/staticRenderer/renderSegments.ts";

export const slotChildren = (children: NodeRendererOptions["children"]) =>
  planRenderSegments(sanitizeRenderConfigs(children)).collapsedChildren;
