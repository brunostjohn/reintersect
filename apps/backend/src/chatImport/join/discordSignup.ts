import type { AuthRouteContext } from "#auth/types";
import { APIError } from "better-auth";
import { Option, String } from "effect";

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
}

const isDiscordCallback = (ctx?: AuthRouteContext | null) =>
  ctx?.path === "/callback/:id" && ctx.params?.id === "discord";

export const enforceDiscordSignup = (user: DiscordSignupUser, ctx?: AuthRouteContext | null) => {
  if (!isDiscordCallback(ctx)) return;

  if (!user.emailVerified) {
    throw new APIError("FORBIDDEN", { message: "unverified_discord_email" });
  }
};
