import type { ParamMatcher } from "@sveltejs/kit";
import { Schema } from "effect";
import { ViewerSurface } from "$lib/workspaceBanner/viewerCallWire";

export const match = ((param: string): param is ViewerSurface =>
  Schema.is(ViewerSurface)(param)) satisfies ParamMatcher;
