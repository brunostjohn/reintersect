import type { ParamMatcher } from "@sveltejs/kit";
import { Schema } from "effect";
import { ConnectItemId } from "$lib/connectOg";

export const match = ((param: string) => Schema.is(ConnectItemId)(param)) satisfies ParamMatcher;
