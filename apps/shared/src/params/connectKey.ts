import type { ParamMatcher } from "@sveltejs/kit";
import { Schema } from "effect";
import { ConnectKey } from "$lib/connectOg";

export const match = ((param: string) => Schema.is(ConnectKey)(param)) satisfies ParamMatcher;
