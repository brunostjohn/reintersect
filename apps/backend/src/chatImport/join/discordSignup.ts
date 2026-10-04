import type { AuthRouteContext } from "#auth/types";
import { APIError } from "better-auth";
import { getOAuthState } from "better-auth/api";
import { Option, String } from "effect";
import { addPendingWaitlistEmail, canCreateUserWithEmail } from "#auth/waitlist";
import { ReintersectRuntime } from "#effects";
import { discordJoinIntentAllows } from "./intent";

const DISCORD_JOIN_SCOPES = ["identify", "email"];

interface DiscordProviderEnv {
  readonly DISCORD_IMPORT_CLIENT_ID?: string;
  readonly DISCORD_IMPORT_CLIENT_SECRET?: string;
}

const configured = (value: string | undefined) =>
  Option.filter(Option.fromNullable(value), String.isNonEmpty);

export const discordSocialProvider = (env: DiscordProviderEnv) =>
  Option.all({
    clientId: configured(env.DISCORD_IMPORT_CLIENT_ID),
    clientSecret: configured(env.DISCORD_IMPORT_CLIENT_SECRET),
  }).pipe(
    Option.map(({ clientId, clientSecret }) => ({
      discord: {
        clientId,
        clientSecret,
        disableDefaultScope: true,
        scope: DISCORD_JOIN_SCOPES,
        mapProfileToUser: (profile: { readonly id: string }) => ({ discordUserId: profile.id }),
      },
    })),
    Option.getOrElse(() => ({})),
  );

interface DiscordSignupUser {
  readonly email: string;
  readonly emailVerified: boolean;
  readonly discordUserId?: unknown;
}

const isDiscordCallback = (ctx?: AuthRouteContext | null) =>
  ctx?.path === "/callback/:id" && ctx.params?.id === "discord";

export const enforceDiscordSignup = async (
  user: DiscordSignupUser,
  ctx?: AuthRouteContext | null,
) => {
  if (!isDiscordCallback(ctx)) return;

  if (!user.emailVerified) {
    throw new APIError("FORBIDDEN", { message: "unverified_discord_email" });
  }

  if (await canCreateUserWithEmail(user.email)) return;

  const state = await getOAuthState();
  const allowed = await discordJoinIntentAllows({
    intent: state?.discordJoinIntent,
    discordUserId: user.discordUserId,
  }).pipe(ReintersectRuntime.runPromise);

  if (allowed) return;

  await addPendingWaitlistEmail(user.email);
  throw new APIError("FORBIDDEN", { message: "waitlist_required" });
};
