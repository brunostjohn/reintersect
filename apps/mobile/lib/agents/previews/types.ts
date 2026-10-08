import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type CodingPreviewRow = QueryResultType<typeof queries.ai.codingPreviews>[number];

export type AddressResolution =
  | { readonly type: "preview"; readonly previewId: string; readonly path: string }
  | { readonly type: "external"; readonly href: string }
  | { readonly type: "invalid" };

export type PreviewTone = "idle" | "live" | "working";

export type PreviewPresentationKind = "link" | "live" | "waiting" | "idle" | "unavailable";
