import { Array } from "effect";

export const REINTERSECT_APP_RESERVED_SLUGS = [
  "account",
  "accounts",
  "admin",
  "api",
  "app",
  "apps",
  "assets",
  "auth",
  "billing",
  "blog",
  "cdn",
  "dashboard",
  "dev",
  "dispatch",
  "docs",
  "download",
  "help",
  "login",
  "logout",
  "mail",
  "oauth",
  "pay",
  "payments",
  "preview",
  "security",
  "settings",
  "signin",
  "signup",
  "sso",
  "staging",
  "static",
  "status",
  "support",
  "verify",
  "www",
] as const;

export const REINTERSECT_APP_RESERVED_NAMES = [
  "admin",
  "administrator",
  "moderator",
  "owner",
  "security",
  "support",
  "system",
] as const;

export const REINTERSECT_APP_RESERVED_PREFIX = "reintersect";

export const isReservedAppSlug = (slug: string) =>
  Array.contains<string>(REINTERSECT_APP_RESERVED_SLUGS, slug) ||
  slug.startsWith(REINTERSECT_APP_RESERVED_PREFIX);

export const isReservedAppName = (name: string) => {
  const folded = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

  return (
    Array.contains<string>(REINTERSECT_APP_RESERVED_NAMES, folded) ||
    folded.startsWith(REINTERSECT_APP_RESERVED_PREFIX)
  );
};
