import type { ParamMatcher } from "@sveltejs/kit";
import type { PublicLinkSegment } from "$lib/publicLinks/types";
import { kindOfSegment } from "@reintersect/effect/schema/permalinkUrls";
import { Option } from "effect";

export const match = ((param: string): param is PublicLinkSegment =>
  Option.isSome(kindOfSegment(param))) satisfies ParamMatcher;
