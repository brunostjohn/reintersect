import type { AuthRouteContext } from "#auth/types";
import { APIError } from "better-auth";
import { Option } from "effect";
import { resolveSignInMethod } from "#auth/signInMethod";

export const enforceGoogleSignup = (
  user: { email: string; emailVerified: boolean },
  ctx?: AuthRouteContext | null,
) => {
  if (!Option.contains(resolveSignInMethod(ctx), "google")) return;

  if (!user.emailVerified) {
    throw new APIError("FORBIDDEN", { message: "unverified_google_email" });
  }
};
