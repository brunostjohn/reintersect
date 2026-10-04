import type { ParamMatcher } from "@sveltejs/kit";
import { Schema } from "effect";
import { ConnectInviteToken } from "$lib/connectOg";

export const match = ((param: string) =>
  Schema.is(ConnectInviteToken)(param)) satisfies ParamMatcher;
