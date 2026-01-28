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
  apiKey,
  createAuthMiddleware,
  jwt,
  customSession,
  mcp,
  // oidcProvider,
} from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { sso } from "@better-auth/sso";
import { addBreadcrumb, captureException, startSpan } from "@sentry/bun";
import { stripe as stripePlugin } from "@better-auth/stripe";
import { db, dbUnextended } from "../db";
import { log } from "../log";
import { secondaryStorage } from "./redisStorage";
import { sendMagicLinkEmail, sendLoginCodeEmail, sendOrgInviteEmail } from "../emails";
import { appUrl, backendUrl, dev } from "../utils";
import { stripe } from "../stripe";
import { getFile } from "../fs";
import { ac, adminRole, memberRole, ownerRole } from "./acl";
import { randomInt } from "node:crypto";
import { getResourceValue } from "@/utils";
import { waitlistPlugin } from "./waitlist";

export type Auth = typeof auth;

const STATIC_CODE_USERS = [
  "a.mitchell.demo@outlook.com",
  "c.nolan.demo@outlook.com",
  "r.dean.demo@outlook.com",
  "o.turner.demo@outlook.com",
  "j.meyer.demo@outlook.com",
  "d.thomas.demo@gmail.com",
  "e.carter.demo@gmail.com",
  "d.brooks.demo@gmail.com",
  "l.bennett.demo@gmail.com",
  "demo@ycombinator.com",
  "demo2@ycombinator.com",
];

export const auth = betterAuth({
  database: prismaAdapter(dbUnextended, {
    provider: "postgresql",
  }),
  secondaryStorage,
  // socialProviders: {
  //   google: {
  //     clientId: env.GOOGLE_CLIENT_ID,
  //     clientSecret: env.GOOGLE_CLIENT_SECRET,
  //   },
  //   microsoft: {
  //     clientId: env.MICROSOFT_CLIENT_ID,
  //     clientSecret: env.MICROSOFT_CLIENT_SECRET,
  //   },
  // },
  plugins: [
    // oidcProvider({
    //   loginPage: `${appUrl}/auth/openid`,
    //   useJWTPlugin: true,
    //   consentPage: `${appUrl}/auth/openid/consent`,
    // }),
    waitlistPlugin(),
    mcp({
      loginPage: `${appUrl}/auth/mcp`,
      resource: `${backendUrl}/mcp`,
      oidcConfig: {
        loginPage: `${appUrl}/auth/mcp`,
        consentPage: `${appUrl}/auth/mcp/consent`,
        useJWTPlugin: true,
        schema: {
          oauthApplication: {
            modelName: "OAuthApplication",
          },
          oauthAccessToken: {
            modelName: "OAuthAccessToken",
          },
          oauthConsent: {
            modelName: "OAuthConsent",
          },
        },
      },
    }),
    customSession(async ({ user, session }) => {
      const orgId = session.activeOrganizationId as string | undefined;
      if (!orgId) {
        return {
          session,
          user,
        };
      }

      const { result: member } = await db.member.findFirst({
        where: {
          organizationId: orgId,
          userId: user.id,
        },
      });

      return {
        session: { ...session, activeMemberId: member?.id },
        user,
      };
    }),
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
        afterCreate: async ({ organization, member, user }, request) =>
          startSpan({ op: "auth.hooks.organisation", name: "afterCreate" }, async (span) => {
            span.setAttribute("organization.id", organization.id);
            span.setAttribute("organization.name", organization.name);
            span.setAttribute("user.id", user.id);
            span.setAttribute("user.email", user.email);
            span.setAttribute("member.id", member.id);
            span.setAttribute("member.role", member.role);
            span.setAttribute("member.organizationId", member.organizationId);

            const customer = await stripe.customers.create({
              email: user.email,
              name: organization.name,
            });

            await db.organization.update({
              where: { id: organization.id },
              data: { stripeCustomerId: customer.id },
            });

            span.setAttribute("stripe.customer.id", customer.id);
            if (customer.email) span.setAttribute("stripe.customer.email", customer.email);
            if (customer.name) span.setAttribute("stripe.customer.name", customer.name);
          }),
      },
      organizationDeletion: {
        beforeDelete: async ({ organization }) =>
          startSpan({ op: "auth.hooks.organisation", name: "beforeDelete" }, async (span) => {
            span.setAttribute("organization.id", organization.id);
            span.setAttribute("organization.name", organization.name);

            // handle delete
          }),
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
        const inviteLink = `${appUrl}/auth/accept-invite?id=${encodeURIComponent(id)}`;

        if (dev) {
          log.debug({ email, inviteLink, firstName, lastName, organization });
          return;
        }

        await sendOrgInviteEmail(email, inviteLink, `${firstName} ${lastName}`, organization.name);
      },
    }),
    stripePlugin({
      stripeClient: stripe,
      stripeWebhookSecret: dev
        ? "whsec_501e955262bf921265b64a1e573c6849fd618f4b63fbacda52e3b3b54f1873d8"
        : getResourceValue("STRIPE_WEBHOOK_SECRET_V2"),
      createCustomerOnSignUp: false,
      organization: {
        enabled: true,
      },
      subscription: {
        enabled: true,
        plans: [
          {
            name: "cartographer_partner",
            priceId: "price_1Sr1k9PLC7mIb9M0Xy1a8iwU",
          },
          {
            name: "cartographer",
            priceId: "price_1Sr1mHPLC7mIb9M0uwYXhvyu",
            annualDiscountPriceId: "price_1Sr1mHPLC7mIb9M0jirTun9w",
          },
        ],
        authorizeReference: async ({ user, referenceId, action }) =>
          await startSpan({ op: "auth.hooks.stripe", name: "authorizeReference" }, async (span) => {
            log.debug({ user, referenceId, action }, "Authorizing reference");

            span.setAttribute("user.id", user.id);
            span.setAttribute("referenceId", referenceId);
            span.setAttribute("action", action);

            const { result: org } = await db.member.findFirst({
              where: {
                organizationId: referenceId,
                userId: user.id,
              },
            });

            if (!org) {
              log.warn({ user, referenceId, action }, "User not found in organization");
              return false;
            }

            span.setAttribute("org.id", org?.id);
            span.setAttribute("org.role", org?.role);

            if (org?.role === "admin" || org?.role === "owner") {
              log.debug("Admin or owner, allowed");
              return true;
            }

            if (action === "list-subscription") {
              // allow members to list their subscription
              return true;
            }

            log.debug("Not allowed");
            return false;
          }),
        getCheckoutSessionParams: async ({ user, session, plan, subscription }) => {
          return {
            params: {
              // tax_id_collection: {
              //   enabled: true,
              // },
            },
          };
        },
      },
    }),
    admin(),
    magicLink({
      disableSignUp: false,
      sendMagicLink: async ({ email, url, token }) => {
        addBreadcrumb({
          message: "Sending magic link",
          data: { email, url, token },
        });

        if (dev) {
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
      disableSignUp: false,
      generateOTP: ({ email }) => {
        // REMOVE THIS SHIT ONCE YCOMBINATOR APPLICATIONS ARE DONE
        if (STATIC_CODE_USERS.includes(email)) {
          return "235678";
        }

        if (dev) {
          return "111111";
        }

        return randomInt(100000, 999999).toString();
      },
      sendVerificationOTP: async ({ email, otp, type }) => {
        addBreadcrumb({
          message: "Sending verification OTP",
          data: { email, otp, type },
        });

        const { result: existingUser } = await db.user.findUnique({
          where: { email },
        });
        
        if (!existingUser) {
          const { result: waitlist } = await db.waitlist.findFirst({
            where: { email },
          });
          
          if (!waitlist?.accepted) {
            log.debug({ email, otp, type }, "Rejecting user who doesn't already exist, and is not accepted");
            throw new APIError("FORBIDDEN", {
              message: "You are not allowed to sign in",
            });
          }
        }

        try {
          if (dev) {
            log.debug({ email, otp, type });
            return;
          }
          await sendLoginCodeEmail(email, otp);
        } catch (error) {
          captureException(error);
          log.error({ error, email, otp, type }, "Failed to send verification OTP");
        }
      },
    }),
    jwt({
      jwt: {
        definePayload: async ({ session }) => {
          if (!session.userId) return null;

          const orgId = session.activeOrganizationId as string | undefined;
          const { result: member } = await db.member.findFirst({
            where: {
              organizationId: orgId,
              userId: session.userId,
            },
          });

          if (!member) {
            return { userId: session.userId };
          }

          return {
            memberId: member.id,
            orgId,
            userId: session.userId,
          };
        },
        getSubject: async (session) => {
          if (!session) return "undefined";

          const orgId = session.session.activeOrganizationId as string | undefined;
          const { result: member } = await db.member.findFirst({
            where: {
              organizationId: orgId,
              userId: session?.user?.id,
            },
          });

          if (!member) {
            return session?.user?.id;
          }

          return member.id;
        },
      },
      schema: {
        jwks: {
          modelName: "JWKS",
        },
      },
    }),
    // emailHarmony({}),
  ],
  emailAndPassword: {
    enabled: false,
    disableSignUp: true,
  },
  advanced: {
    crossSubDomainCookies: !dev
      ? {
          enabled: true,
          domain: "reintersect.com",
        }
      : undefined,
  },
  basePath: "/auth",
  baseURL: `${backendUrl}`,
  trustedOrigins: !dev
    ? [
        "https://app.reintersect.com",
        "reintersect://",
        "app://",
        "app://-",
        "https://dev.dashboard-internal.corp.reintersect.com",
        "https://dev.panopticon-internal.corp.reintersect.com",
        "https://panopticon.reintersect.com",
      ]
    : [
        `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`,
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
  logger: {
    level: dev ? "debug" : "error",
    log: (level, message, ...args) => {
      if (level === "debug") {
        log.debug({ message, args }, "Auth debug");
      } else if (level === "info") {
        log.info({ message, args }, "Auth info");
      } else if (level === "warn") {
        log.warn({ message, args }, "Auth warn");
      } else if (level === "error") {
        log.error({ message, args }, "Auth error");
      }
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 365,
    updateAge: 60 * 60 * 24 * 30,
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) =>
          startSpan({ op: "auth.hooks.session", name: "create" }, async (span) => {
            span.setAttribute("session.id", session.id);
            span.setAttribute("session.userId", session.userId);

            const { result: organization } = await db.organization.findFirst({
              where: {
                members: {
                  some: {
                    userId: session.userId,
                  },
                },
              },
            });

            span.setAttribute("organization.id", organization?.id);
            span.setAttribute("organization.name", organization?.name);

            return {
              data: {
                ...session,
                activeOrganizationId: organization?.id,
              },
            };
          }),
      },
    },
  },
  hooks: {
    after: createAuthMiddleware((ctx) =>
      startSpan({ op: "auth.middleware", name: "provideImage" }, async (span) => {
        span.setAttribute("http.request.method", ctx.request?.method);
        span.setAttribute("internal.service", "better-auth");

        if (ctx.path !== "/get-session") {
          return;
        }

        if (!ctx.context.returned) {
          return ctx.context.returned;
        }

        const { user } = ctx.context.returned as { user: { image: string | null } };

        if (user && user.image) {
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
      })
    ),
  },
});

export const betterAuthView = (context: Context) => auth.handler(context.request);
