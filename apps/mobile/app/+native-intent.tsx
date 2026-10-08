import { Link } from "expo-router";
import { savePendingInviteCode, savePendingInviteId } from "@/lib/pendingInvite";
import { redirectUrlToRoute, trustedRedirectUrl } from "@/lib/routes";

const APP_SCHEME_PROTOCOL = "com.reintersect.mobile:";

interface RedirectSystemPathOptions {
  path: string;
  initial: boolean;
}

const appSchemeToLocalPath = (path: string) => {
  if (!path.startsWith(APP_SCHEME_PROTOCOL)) return path;
  const url = new URL(path);
  const host = url.host ? `/${url.host}` : "";
  return `${host}${url.pathname}${url.search}${url.hash}` || "/";
};

export function redirectSystemPath({ path }: RedirectSystemPathOptions): string {
  try {
    const localPath = appSchemeToLocalPath(path);
    const url = trustedRedirectUrl(localPath);
    const pathname = url?.pathname.replace(/\/$/, "");
    if (pathname === "/auth/accept-invite") {
      const inviteId = url?.searchParams.get("id");
      if (inviteId) savePendingInviteId(inviteId);
      return "/onboarding";
    }
    const inviteCode = pathname === "/auth" ? url?.searchParams.get("code")?.trim() : undefined;
    if (inviteCode) savePendingInviteCode(inviteCode);
    const route = redirectUrlToRoute(localPath);
    return route ? Link.resolveHref(route) : path;
  } catch {
    return path;
  }
}
