import { Match } from "effect";

export const GOOGLE_INVITE_ID_STORAGE_KEY = "reintersect::googleInviteId";

export const GOOGLE_CONTINUE_TO_STORAGE_KEY = "reintersect::googleContinueTo";

export type GoogleCallbackOutcome =
  | "proceed"
  | "waitlist_required"
  | "unverified_google_email"
  | "failed";

export const GOOGLE_SIGN_IN_ERROR_COPY = {
  unverified_google_email:
    "Google hasn't verified that email address. Verify it with Google, or sign in with a one-time code instead.",
  failed: "Couldn't sign in with Google. Please try again.",
} as const;

interface GoogleSignInContext {
  readonly inviteId?: string;
  readonly continueTo?: string;
}

export const stashGoogleSignInContext = ({ inviteId, continueTo }: GoogleSignInContext) => {
  sessionStorage.removeItem(GOOGLE_INVITE_ID_STORAGE_KEY);
  sessionStorage.removeItem(GOOGLE_CONTINUE_TO_STORAGE_KEY);
  if (inviteId) sessionStorage.setItem(GOOGLE_INVITE_ID_STORAGE_KEY, inviteId);
  if (continueTo) sessionStorage.setItem(GOOGLE_CONTINUE_TO_STORAGE_KEY, continueTo);
};

export const takeGoogleSignInContext = () => {
  const inviteId = sessionStorage.getItem(GOOGLE_INVITE_ID_STORAGE_KEY);
  const continueTo = sessionStorage.getItem(GOOGLE_CONTINUE_TO_STORAGE_KEY);

  sessionStorage.removeItem(GOOGLE_INVITE_ID_STORAGE_KEY);
  sessionStorage.removeItem(GOOGLE_CONTINUE_TO_STORAGE_KEY);

  return { inviteId, continueTo };
};

export const resolveGoogleCallbackOutcome = (code: string | null) =>
  Match.value(code).pipe(
    Match.withReturnType<GoogleCallbackOutcome>(),
    Match.when(null, () => "proceed"),
    Match.when("waitlist_required", () => "waitlist_required"),
    Match.when("unverified_google_email", () => "unverified_google_email"),
    Match.orElse(() => "failed"),
  );
