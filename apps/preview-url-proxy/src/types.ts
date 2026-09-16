import type { PreviewAuthorizationResponse } from "@reintersect/effect/previewUrls";

export type AuthorizedPreview = Extract<PreviewAuthorizationResponse, { status: "authorized" }>;
