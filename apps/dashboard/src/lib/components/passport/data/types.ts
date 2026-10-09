import type { PassportScene } from "@reintersect/passport-svelte";
import type { AuthContext } from "$lib/components/authGuard/types";

export type PassportQueryScope = Pick<AuthContext, "memberId" | "orgId">;

export type PassportState =
  | { readonly status: "loading" }
  | { readonly status: "error" }
  | { readonly status: "unavailable" }
  | { readonly status: "ready"; readonly scene: PassportScene };
