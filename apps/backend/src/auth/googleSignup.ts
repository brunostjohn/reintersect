import type { AuthRouteContext } from "#auth/types";
import { APIError } from "better-auth";
import { Option } from "effect";
import { resolveSignInMethod } from "#auth/signInMethod";
import { addPendingWaitlistEmail, canCreateUserWithEmail } from "#auth/waitlist";

export const enforceGoogleSignup = async (
  user: { email: string; emailVerified: boolean },
  ctx?: AuthRouteContext | null,
) => {
  if (!Option.contains(resolveSignInMethod(ctx), "google")) return;

  if (!user.emailVerified) {
    throw new APIError("FORBIDDEN", { message: "unverified_google_email" });
  }

  if (await canCreateUserWithEmail(user.email)) return;

  await addPendingWaitlistEmail(user.email);
  throw new APIError("FORBIDDEN", { message: "waitlist_required" });
};
