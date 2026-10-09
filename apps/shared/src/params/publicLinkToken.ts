import type { ParamMatcher } from "@sveltejs/kit";
import { isPublicLinkTokenShape } from "@reintersect/effect/schema/permalinkUrls";

export const match = isPublicLinkTokenShape satisfies ParamMatcher;
