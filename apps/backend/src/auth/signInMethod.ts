import type { SignInMethod } from "@reintersect/effect/services";
import type { AuthRouteContext } from "#auth/types";
import { Match, Option } from "effect";

export const resolveSignInMethod = (ctx?: AuthRouteContext | null) =>
  Match.value<AuthRouteContext>(ctx ?? {}).pipe(
    Match.when({ path: Match.is("/sign-in/email-otp", "/email-otp/verify-email") }, () =>
      Option.some<SignInMethod>("email_otp"),
    ),
    Match.when({ path: "/oauth-proxy-callback" }, () => Option.some<SignInMethod>("google")),
    Match.when({ path: "/callback/:id", params: { id: "google" } }, () =>
      Option.some<SignInMethod>("google"),
    ),
    Match.when({ path: "/callback/:id", params: { id: "discord" } }, () =>
      Option.some<SignInMethod>("discord"),
    ),
    Match.orElse(() => Option.none<SignInMethod>()),
  );
