import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { AgentPreviewSource } from "$lib/analytics/types";
import type { PanelTabRow } from "$lib/components/agents/panel/types";

export type CodingPreviewRow = QueryResultType<typeof queries.ai.codingPreviews>[number];

export type BrowserTabRow = Pick<PanelTabRow, "id" | "targetId" | "path" | "title">;

export interface PreviewOpenRequest {
  readonly previewId: string;
  readonly path?: string;
  readonly source: AgentPreviewSource;
}

export interface PreviewOpener {
  readonly available: boolean;
  readonly canOpen: (previewId: string) => boolean;
  readonly open: (request: PreviewOpenRequest) => boolean;
}

export interface ShowPreviewRequest {
  readonly toolCallId: string;
  readonly previewId: string;
  readonly path?: string;
}

export type AddressResolution =
  | { readonly type: "preview"; readonly previewId: string; readonly path: string }
  | { readonly type: "external"; readonly href: string }
  | { readonly type: "invalid" };
