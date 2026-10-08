import type { Href } from "expo-router";

const AUTH_ROUTES: Record<string, Href> = {
  "/auth": "/login",
  "/auth/otp": "/login",
  "/auth/pick-org": "/pick-org",
  "/auth/no-subscription": "/subscription",
  "/auth/google/complete": "/",
  "/onboarding": "/onboarding",
  "/onboarding/you": "/onboarding",
  "/onboarding/workspace": "/onboarding",
  "/onboarding/join-workspace": "/onboarding",
  "/onboarding/join-offer": "/domain-join",
  "/onboarding/domain": "/setup",
  "/onboarding/import": "/setup",
  "/onboarding/slack": "/setup",
  "/onboarding/discord": "/setup",
  "/onboarding/team": "/setup",
  "/onboarding/plan": "/setup",
  "/onboarding/tools": "/setup",
};

export const authRedirectRoute = (pathname: string) =>
  AUTH_ROUTES[pathname.replace(/(.)\/$/, "$1")] ?? null;
