import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import type { Context } from "elysia";
import { organization, admin, emailOTP, magicLink, twoFactor, oneTap } from "better-auth/plugins";
import { passkey } from "better-auth/plugins/passkey";
import { sso } from "better-auth/plugins/sso";
import { emailHarmony } from "better-auth-harmony";
import { addBreadcrumb, captureException } from "@sentry/bun";
import * as React from "react";
import { db } from "../db";
import { log } from "../log";
import { env } from "../env";
import { secondaryStorage } from "./redisStorage";
import { resend, MagicLinkEmail, LoginCodeEmail, OrgInviteEmail } from "../emails";
import { appUrl } from "../utils";

export type Auth = typeof auth;

export const auth = betterAuth({
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),
  secondaryStorage,
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
  plugins: [
    organization({
      organizationDeletion: {
        beforeDelete: async ({ organization }) => {},
      },
      sendInvitationEmail: async ({
        id,
        email,
        organization,
        inviter: {
          user: { name },
        },
      }) => {
        const inviteLink = `${appUrl}/acceptInvitation?id=${encodeURIComponent(id)}`;

        await resend.emails.send({
          from: "Reintersect <hello@reintersect.com>",
          to: email,
          subject: `${name} has invited you to join ${organization.name} on Reintersect`,
          react: (
            <OrgInviteEmail
              url={inviteLink}
              inviterName={name}
              organizationName={organization.name}
            />
          ),
        });
      },
    }),
    admin(),
    magicLink({
      disableSignUp: true,
      sendMagicLink: async ({ email, url, token }) => {
        addBreadcrumb({
          message: "Sending magic link",
          data: { email, url, token },
        });

        if (env.NODE_ENV !== "production") {
          log.debug({ email, url, token });
          return;
        }

        try {
          await resend.emails.send({
            from: "Reintersect <hello@reintersect.com>",
            to: email,
            subject: "Login to Reintersect",
            react: <MagicLinkEmail url={url} />,
          });
        } catch (error) {
          captureException(error);
          log.error({ error, email, url, token }, "Failed to send magic link");
        }
      },
    }),
    twoFactor(),
    oneTap(),
    passkey(),
    sso(),
    emailOTP({
      disableSignUp: true,
      sendVerificationOTP: async ({ email, otp, type }) => {
        addBreadcrumb({
          message: "Sending verification OTP",
          data: { email, otp, type },
        });

        if (env.NODE_ENV !== "production") {
          log.debug({ email, otp, type });
          return;
        }

        try {
          await resend.emails.send({
            from: "Reintersect <hello@reintersect.com>",
            to: email,
            subject: "Login to Reintersect",
            react: <LoginCodeEmail validationCode={otp} />,
          });
        } catch (error) {
          captureException(error);
          log.error({ error, email, otp, type }, "Failed to send verification OTP");
        }
      },
    }),
    emailHarmony({}),
  ],
  emailAndPassword: {
    enabled: false,
    disableSignUp: true,
  },
  basePath: "/auth",
  trustedOrigins:
    env.NODE_ENV === "production"
      ? ["https://app.reintersect.com"]
      : ["http://localhost:5173", "https://app.reintersect.com"],
  user: {
    additionalFields: {
      firstName: {
        type: "string",
        required: false,
      },
      lastName: {
        type: "string",
        required: false,
      },
    },
  },
  onAPIError: {
    onError: (error, ctx) => {
      captureException(error);
      log.error({ error, ctx }, "An auth error occurred");
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const organization = await db.organization.findFirst({
            where: {
              members: {
                some: {
                  userId: session.userId,
                },
              },
            },
          });

          return {
            data: {
              ...session,
              activeOrganizationId: organization?.id,
            },
          };
        },
      },
    },
  },
});

export const betterAuthView = (context: Context) => {
  const BETTER_AUTH_ACCEPT_METHODS = ["POST", "GET"];
  // validate request method
  if (BETTER_AUTH_ACCEPT_METHODS.includes(context.request.method)) {
    return auth.handler(context.request);
  }

  context.error(405);
};
