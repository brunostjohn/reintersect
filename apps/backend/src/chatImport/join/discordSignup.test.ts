import { describe, expect, it } from "vitest";
import { discordSocialProvider, enforceDiscordSignup } from "./discordSignup";

const DISCORD_CALLBACK = { path: "/callback/:id", params: { id: "discord" } };

const EMAIL = "ada@example.com";

describe("discordSocialProvider", () => {
  it("stays off until both the client id and secret are configured", () => {
    expect(discordSocialProvider({})).toStrictEqual({});
    expect(discordSocialProvider({ DISCORD_IMPORT_CLIENT_ID: "client-1" })).toStrictEqual({});
    expect(
      discordSocialProvider({
        DISCORD_IMPORT_CLIENT_ID: "",
        DISCORD_IMPORT_CLIENT_SECRET: "secret",
      }),
    ).toStrictEqual({});
  });

  it("asks Discord for the identity and email only and keeps the Discord id for sign-up", () => {
    const provider = discordSocialProvider({
      DISCORD_IMPORT_CLIENT_ID: "client-1",
      DISCORD_IMPORT_CLIENT_SECRET: "secret",
    });

    expect(provider).toStrictEqual({
      discord: {
        clientId: "client-1",
        clientSecret: "secret",
        disableDefaultScope: true,
        scope: ["identify", "email"],
        mapProfileToUser: expect.any(Function),
      },
    });
    expect("discord" in provider && provider.discord.mapProfileToUser({ id: "D1" })).toStrictEqual({
      discordUserId: "D1",
    });
  });
});

describe("enforceDiscordSignup", () => {
  it("lets anyone with a verified Discord email sign up", () => {
    expect(() =>
      enforceDiscordSignup({ email: EMAIL, emailVerified: true }, DISCORD_CALLBACK),
    ).not.toThrow();
  });

  it("refuses an unverified Discord email", () => {
    expect(() =>
      enforceDiscordSignup({ email: EMAIL, emailVerified: false }, DISCORD_CALLBACK),
    ).toThrow("unverified_discord_email");
  });

  it("ignores every other sign-in method", () => {
    expect(() =>
      enforceDiscordSignup(
        { email: EMAIL, emailVerified: false },
        { path: "/callback/:id", params: { id: "google" } },
      ),
    ).not.toThrow();
    expect(() =>
      enforceDiscordSignup({ email: EMAIL, emailVerified: false }, { path: "/sign-in/email-otp" }),
    ).not.toThrow();
    expect(() => enforceDiscordSignup({ email: EMAIL, emailVerified: false })).not.toThrow();
  });
});
