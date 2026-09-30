import type { ParamMatcher } from "@sveltejs/kit";
import { Schema } from "effect";
import { EmailInitials } from "$lib/emailImages";

export const match = ((param: string) => Schema.is(EmailInitials)(param)) satisfies ParamMatcher;
