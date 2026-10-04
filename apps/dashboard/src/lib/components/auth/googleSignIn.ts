import type { GoogleSignInContext } from "$lib/components/auth/types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const GOOGLE_INVITE_ID_STORAGE_KEY = "reintersect::googleInviteId";

export const GOOGLE_CONTINUE_TO_STORAGE_KEY = "reintersect::googleContinueTo";

export const GOOGLE_CONNECT_INVITE_STORAGE_KEY = "reintersect::googleConnectInvite";

export type GoogleCallbackOutcome =
  | "proceed"
  | "waitlist_required"
  | "unverified_google_email"
  | "failed";

export const GOOGLE_SIGN_IN_ERROR_COPY = {
  unverified_google_email: m.auth_google_unverified_email(),
  failed: m.auth_google_sign_in_failed(),
} as const;

export const stashGoogleSignInContext = ({
  inviteId,
  continueTo,
  connectInvite,
}: GoogleSignInContext) => {
  sessionStorage.removeItem(GOOGLE_INVITE_ID_STORAGE_KEY);
  sessionStorage.removeItem(GOOGLE_CONTINUE_TO_STORAGE_KEY);
  sessionStorage.removeItem(GOOGLE_CONNECT_INVITE_STORAGE_KEY);
  if (inviteId) sessionStorage.setItem(GOOGLE_INVITE_ID_STORAGE_KEY, inviteId);
  if (continueTo) sessionStorage.setItem(GOOGLE_CONTINUE_TO_STORAGE_KEY, continueTo);
  if (connectInvite) sessionStorage.setItem(GOOGLE_CONNECT_INVITE_STORAGE_KEY, connectInvite);
};

export const takeGoogleSignInContext = () => {
  const inviteId = sessionStorage.getItem(GOOGLE_INVITE_ID_STORAGE_KEY);
  const continueTo = sessionStorage.getItem(GOOGLE_CONTINUE_TO_STORAGE_KEY);
  const connectInvite = sessionStorage.getItem(GOOGLE_CONNECT_INVITE_STORAGE_KEY);

  sessionStorage.removeItem(GOOGLE_INVITE_ID_STORAGE_KEY);
  sessionStorage.removeItem(GOOGLE_CONTINUE_TO_STORAGE_KEY);
  sessionStorage.removeItem(GOOGLE_CONNECT_INVITE_STORAGE_KEY);

  return { inviteId, continueTo, connectInvite };
};

export const resolveGoogleCallbackOutcome = (code: string | null) =>
  Match.value(code).pipe(
    Match.withReturnType<GoogleCallbackOutcome>(),
    Match.when(null, () => "proceed"),
    Match.when("waitlist_required", () => "waitlist_required"),
    Match.when("unverified_google_email", () => "unverified_google_email"),
    Match.orElse(() => "failed"),
  );
