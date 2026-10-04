import type { ParamMatcher } from "@sveltejs/kit";
import { Schema } from "effect";
import { ConnectId } from "$lib/connectOg";

export const match = ((param: string) => Schema.is(ConnectId)(param)) satisfies ParamMatcher;
