import { APIError, betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import type { Context } from "elysia";
import { organization, admin, emailOTP, magicLink, twoFactor, oneTap } from "better-auth/plugins";
import { passkey } from "better-auth/plugins/passkey";
import { sso } from "better-auth/plugins/sso";
import { addBreadcrumb, captureException } from "@sentry/bun";
import { db } from "../db";
import { log } from "../log";
import { env } from "../env";
import { secondaryStorage } from "./redisStorage";

export type Auth = typeof auth;

const ALLOWED_EMAILS = ["brunost.john@icloud.com"];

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
    organization(),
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

        if (!ALLOWED_EMAILS.includes(email)) {
          throw new APIError("BAD_REQUEST", {
            message: "You are not authorized to sign in to this application",
          });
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

        if (!ALLOWED_EMAILS.includes(email)) {
          throw new APIError("BAD_REQUEST", {
            message: "You are not authorized to sign in to this application",
          });
        }
      },
    }),
  ],
  emailAndPassword: {
    enabled: false,
    disableSignUp: true,
  },
  basePath: "/auth",
  trustedOrigins: ["http://localhost:5173", "https://api.reintersect.com"],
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
