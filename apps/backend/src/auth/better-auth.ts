import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import type { Context } from "elysia";
import {
  organization,
  admin,
  emailOTP,
  magicLink,
  twoFactor,
  oneTap,
  apiKey,
  createAuthMiddleware,
} from "better-auth/plugins";
import { passkey } from "better-auth/plugins/passkey";
import { sso } from "better-auth/plugins/sso";
import { emailHarmony } from "better-auth-harmony";
import { addBreadcrumb, captureException } from "@sentry/bun";
import { stripe as stripePlugin } from "@better-auth/stripe";
import { db } from "../db";
import { log } from "../log";
import { env } from "../env";
import { secondaryStorage } from "./redisStorage";
import { sendMagicLinkEmail, sendLoginCodeEmail, sendOrgInviteEmail } from "../emails";
import { appUrl } from "../utils";
import { stripe } from "../stripe";
import { getFile } from "../fs";
import { ac, adminRole, memberRole, ownerRole } from "./acl";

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
    microsoft: {
      clientId: env.MICROSOFT_CLIENT_ID,
      clientSecret: env.MICROSOFT_CLIENT_SECRET,
    },
  },
  plugins: [
    organization({
      ac,
      roles: {
        admin: adminRole,
        member: memberRole,
        owner: ownerRole,
      },
      organizationCreation: {
        disabled: false,
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        afterCreate: async ({ organization, member, user }, request) => {
          const customer = await stripe.customers.create({
            email: user.email,
            name: organization.name,
          });

          await db.organization.update({
            where: { id: organization.id },
            data: { stripeCustomerId: customer.id },
          });
        },
      },
      organizationDeletion: {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        beforeDelete: async ({ organization }) => {
          // handle delete
        },
      },
      sendInvitationEmail: async ({
        id,
        email,
        organization,
        inviter: {
          // @ts-expect-error - user is not in the type, this is fine
          user: { firstName, lastName },
        },
      }) => {
        const inviteLink = `${appUrl}/auth/acceptInvitation?id=${encodeURIComponent(id)}`;

        await sendOrgInviteEmail(email, inviteLink, `${firstName} ${lastName}`, organization.name);
      },
    }),
    stripePlugin({
      stripeClient: stripe,
      stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
      createCustomerOnSignUp: false,
      // @ts-expect-error - for some reason types aren't inferred here
      authorizeReference: async ({ user, referenceId, action }) => {
        // check perms!
        if (action === "upgrade-subscription" || action === "cancel-subscription") {
          const org = await db.member.findFirst({
            where: {
              organizationId: referenceId,
              userId: user.id,
            },
          });
          return org?.role === "admin";
        }
        return true;
      },
      subscription: {
        enabled: true,
        plans: [
          {
            name: "Pro",
            priceId: "price_1QyDlFAmTcK8pAON2TTKQbXe",
            annualDiscountPriceId: "price_1QyDtMAmTcK8pAON0cmzziEl",
          },
        ],
      },
    }),
    admin(),
    magicLink({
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
          await sendMagicLinkEmail(email, url);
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
    apiKey(),
    emailOTP({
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
          await sendLoginCodeEmail(email, otp);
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
      ? ["https://app.reintersect.com", "reintersect://"]
      : [
          "http://localhost:5173",
          "https://app.reintersect.com",
          "reintersect://",
          "http://10.3.150.142:5173",
        ],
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
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/get-session") {
        return;
      }

      if (!ctx.context.returned) {
        return ctx.context.returned;
      }

      const { user } = ctx.context.returned as { user: { image: string | null } };

      if (user.image) {
        const url = await getFile({ key: user.image });

        return {
          ...ctx.context.returned,
          user: {
            // @ts-expect-error - user is not in the type, this is fine
            ...ctx.context.returned.user,
            image: url,
          },
        };
      }

      return ctx.context.returned;
    }),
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
