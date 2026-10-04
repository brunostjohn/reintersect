import type { ConnectInviteDestination } from "$lib/components/auth/types";
import type { AuthGuardData } from "$lib/components/authGuard/types";
import { Match, Option, Schema } from "effect";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { CONNECT_INVITE_PARAM } from "$lib/analytics/bearerUrls";
import { hasCompletedOnboarding } from "$lib/components/authGuard/decision";

export { CONNECT_INVITE_PARAM } from "$lib/analytics/bearerUrls";

export const PENDING_CONNECT_INVITE_STORAGE_KEY = "reintersect::pendingConnectInvite";

const ConnectInviteToken = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

const parseConnectInvite = (value: string | null) =>
  Option.fromNullable(value).pipe(Option.filter(Schema.is(ConnectInviteToken)));

export const connectInviteFromUrl = (url: URL) =>
  parseConnectInvite(url.searchParams.get(CONNECT_INVITE_PARAM));

export const connectInviteDestination = (
  data: AuthGuardData | undefined,
): ConnectInviteDestination => {
  if (!data?.user?.id) return "sign_in";
  if (!hasCompletedOnboarding(data.user)) return "profile";
  if (data.member?.id) return "join";
  if (data.hasOrganizations) return "pick_org";

  return "workspace";
};

export const pendingConnectInvite = () =>
  parseConnectInvite(sessionStorage.getItem(PENDING_CONNECT_INVITE_STORAGE_KEY));

export const clearPendingConnectInvite = () =>
  sessionStorage.removeItem(PENDING_CONNECT_INVITE_STORAGE_KEY);

export interface FollowConnectInviteOptions {
  readonly token: string;
  readonly destination: Exclude<ConnectInviteDestination, "sign_in">;
}

export const followConnectInvite = ({ token, destination }: FollowConnectInviteOptions) => {
  if (destination === "profile" || destination === "workspace") {
    sessionStorage.setItem(PENDING_CONNECT_INVITE_STORAGE_KEY, token);
  } else clearPendingConnectInvite();

  return goto(
    Match.value(destination).pipe(
      Match.when("join", () => resolve("/connect/join/[token]/reintersect", { token })),
      Match.when("profile", () => resolve("/onboarding/you")),
      Match.when("workspace", () => resolve("/onboarding/workspace")),
      Match.when("pick_org", () => resolve("/auth/pick-org")),
      Match.exhaustive,
    ),
  );
};
