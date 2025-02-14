import { APIError, betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import type { Context } from "elysia";
import {
  organization,
  admin,
  emailOTP,
  magicLink,
  twoFactor,
  oneTap,
  createAuthMiddleware,
} from "better-auth/plugins";
import { passkey } from "better-auth/plugins/passkey";
import { sso } from "better-auth/plugins/sso";
import { db, redis } from "../db";
import { log } from "../log";
import { env } from "../env";

export type Auth = typeof auth;

const ALLOWED_EMAILS = ["brunost.john@icloud.com"];

export const auth = betterAuth({
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),
  secondaryStorage: {
    get: async (key) => {
      const value = await redis.get(key);
      return value || null;
    },
    set: async (key, value, ttl) => {
      if (ttl) await redis.set(key, value, "EX", ttl);
      else await redis.set(key, value);
    },
    delete: async (key) => {
      await redis.del(key);
    },
  },
  plugins: [
    organization(),
    admin(),
    magicLink({
      sendMagicLink: async ({ email, url, token }) => {
        if (env.NODE_ENV !== "production") {
          log.debug({ email, url, token });
          return;
        }
      },
    }),
    twoFactor(),
    oneTap(),
    passkey(),
    sso(),
    emailOTP({
      sendVerificationOTP: async ({ email, otp, type }) => {
        if (env.NODE_ENV !== "production") {
          log.debug({ email, otp, type });
          return;
        }
      },
    }),
  ],
  emailAndPassword: {
    enabled: false,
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
      log.error({ error, ctx }, "An auth error occurred");
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (!ALLOWED_EMAILS.includes(ctx.body?.email ?? "")) {
        throw new APIError("BAD_REQUEST", {
          message: "You are not authorized to sign in to this application",
        });
      }
    }),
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
