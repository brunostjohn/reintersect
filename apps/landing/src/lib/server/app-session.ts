interface AuthData {
  _tag?: string;
  user?: { firstName?: string | null; lastName?: string | null };
  session?: { activeOrganizationId?: string | null };
  member?: { id?: string };
  domainJoinOffer?: unknown;
  activeSubscription?: unknown;
}

interface ReadAppSessionOptions {
  cookieHeader: string | null;
  apiOrigin: string;
}

const AUTH_DATA_TIMEOUT_MS = 3000;

const AUTH_COOKIE = /^(?:__Secure-)?reintersect[\w-]*\.session_(?:token|data)$/u;

const SESSION_TOKEN = /\.session_token=/u;

const named = (value: string | null | undefined) => !!value && value !== "null";

export const isPastOnboarding = (data: AuthData) =>
  data._tag === "Full" &&
  named(data.user?.firstName) &&
  named(data.user?.lastName) &&
  !data.domainJoinOffer &&
  !!data.session?.activeOrganizationId &&
  !!data.member?.id &&
  !!data.activeSubscription;

export const readAppSession = async ({ cookieHeader, apiOrigin }: ReadAppSessionOptions) => {
  const cookies = (cookieHeader ?? "")
    .split(/;\s*/u)
    .filter((pair) => AUTH_COOKIE.test(pair.split("=", 1)[0] ?? ""));

  if (!cookies.some((pair) => SESSION_TOKEN.test(pair))) return false;

  try {
    const response = await fetch(`${apiOrigin}/user/auth-data`, {
      headers: { accept: "application/json", cookie: cookies.join("; ") },
      signal: AbortSignal.timeout(AUTH_DATA_TIMEOUT_MS),
    });
    if (!response.ok) return false;

    const data: AuthData = await response.json();
    return isPastOnboarding(data);
  } catch {
    return false;
  }
};
