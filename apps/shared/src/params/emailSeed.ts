import type { ParamMatcher } from "@sveltejs/kit";
import { Schema } from "effect";
import { EmailSeed } from "$lib/emailImages";

export const match = ((param: string) => Schema.is(EmailSeed)(param)) satisfies ParamMatcher;
