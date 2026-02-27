import { randomInt } from "node:crypto";
import { expo } from "@better-auth/expo";
import { passkey } from "@better-auth/passkey";
import { sso } from "@better-auth/sso";
import { stripe as stripePlugin } from "@better-auth/stripe";
import { electron } from "@reintersect/better-auth-electron";
import { eq, Organization, Waitlist } from "@reintersect/database/drizzle";
import { addBreadcrumb, captureException, startSpan } from "@sentry/bun";
import { APIError, betterAuth } from "better-auth";
import {
  admin,
  apiKey,
  createAuthMiddleware,
  customSession,
  emailOTP,
  magicLink,
  mcp,
  oneTap,
  organization,
  twoFactor,
} from "better-auth/plugins";
import { Effect } from "effect";
import { BunPostgresDialect } from "kysely-bun-sql";
import { ReintersectRuntime } from "@/effects";
import { env } from "@/env";
import { BackgroundJobs } from "@/services";
import { drizzle } from "../db";
import { sendMagicLinkEmail } from "../emails";
import { getFile } from "../fs";
import { log } from "../log";
import { stripe } from "../stripe";
import { appUrl, backendUrl, dev } from "../utils";
import { ac, adminRole, memberRole, ownerRole } from "./acl";
import { secondaryStorage } from "./redisStorage";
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
  database: new BunPostgresDialect({ url: env.DATABASE_URL }),
  experimental: {
    joins: false,
  },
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
    expo(),
    electron(),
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

      try {
        const member = await drizzle.query.Member.findFirst({
          where: {
            organizationId: orgId,
            userId: user.id,
          },
        });

        return {
          session: { ...session, activeMemberId: member?.id },
          user,
        };
      } catch (error) {
        captureException(error);
        log.error({ error, orgId, userId: user.id }, "Failed to get member in customSession");
        return {
          session,
          user,
        };
      }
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

            await drizzle
              .update(Organization)
              .set({
                stripeCustomerId: customer.id,
              })
              .where(eq(Organization.id, organization.id));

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
      }) =>
        Effect.gen(function* () {
          const schedule = yield* BackgroundJobs;

          yield* schedule("send-org-invite-email", {
            payload: {
              email,
              organization,
              id,
              url: `${appUrl}/auth/accept-invite?id=${encodeURIComponent(id)}`,
              inviterName: `${firstName} ${lastName}`,
              organizationName: organization.name,
            },
          });
        }).pipe(ReintersectRuntime.runPromise),
    }),
    stripePlugin({
      stripeClient: stripe,
      stripeWebhookSecret: dev
        ? "whsec_501e955262bf921265b64a1e573c6849fd618f4b63fbacda52e3b3b54f1873d8"
        : env.STRIPE_WEBHOOK_SECRET_V2,
      createCustomerOnSignUp: false,
      organization: {
        enabled: true,
      },
      subscription: {
        enabled: true,
        plans: [
          {
            name: "cartographer_partner",
            priceId:
              env.APP_STAGE === "production"
                ? "price_1Sr1nGAYM9d9XeY14i9GUTPE"
                : "price_1Sr1k9PLC7mIb9M0Xy1a8iwU",
          },
          {
            name: "cartographer",
            priceId:
              env.APP_STAGE === "production"
                ? "price_1Sr1nCAYM9d9XeY1pLN9e0Ft"
                : "price_1Sr1mHPLC7mIb9M0uwYXhvyu",
            annualDiscountPriceId:
              env.APP_STAGE === "production"
                ? "price_1Sr1nCAYM9d9XeY19IbM7jP0"
                : "price_1Sr1mHPLC7mIb9M0jirTun9w",
          },
        ],
        authorizeReference: async ({ user, referenceId, action }) =>
          await startSpan({ op: "auth.hooks.stripe", name: "authorizeReference" }, async (span) => {
            log.debug({ user, referenceId, action }, "Authorizing reference");

            span.setAttribute("user.id", user.id);
            span.setAttribute("referenceId", referenceId);
            span.setAttribute("action", action);

            const org = await drizzle.query.Member.findFirst({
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

        return randomInt(100_000, 999_999).toString();
      },
      sendVerificationOTP: async ({ email, otp, type }) => {
        addBreadcrumb({
          message: "Sending verification OTP",
          data: { email, otp, type },
        });

        const existingUser = await drizzle.query.User.findFirst({
          where: { email },
        });

        if (!existingUser) {
          const [waitlist] = await drizzle
            .select()
            .from(Waitlist)
            .where(eq(Waitlist.email, email))
            .limit(1);

          const now = new Date();

          const invite = await drizzle.query.Invitation.findFirst({
            where: { email, status: "pending", expiresAt: { gt: now } },
          });

          if (!(waitlist?.accepted || invite)) {
            log.debug(
              { email, otp, type },
              "Rejecting user who doesn't already exist, and is not accepted or invited",
            );
            throw new APIError("FORBIDDEN", {
              message: "You are not allowed to sign in",
            });
          }
        }

        try {
          await Effect.gen(function* () {
            const schedule = yield* BackgroundJobs;

            yield* Effect.log("Sending verification OTP to background jobs");

            yield* schedule("send-verification-otp", {
              payload: {
                email,
                otp,
              },
            });
          }).pipe(
            Effect.onError((error) =>
              Effect.gen(function* () {
                yield* Effect.logError(`Failed to send verification OTP to ${email}`, {
                  cause: error,
                });
                yield* Effect.sync(() => captureException(error));
              }),
            ),

            ReintersectRuntime.runPromise,
          );
        } catch (error) {
          captureException(error);
          log.error({ error, email, otp, type }, "Failed to send verification OTP");
        }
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
        "com.reintersect.desktop://",
        "com.reintersect.mobile://",
        "app://",
        "app://-",
        "https://dev.dashboard-internal.corp.reintersect.com",
        "https://dev.panopticon-internal.corp.reintersect.com",
        "https://panopticon.reintersect.com",
      ]
    : [
        `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`,
        "https://app.reintersect.com",
        "com.reintersect.desktop://",
        "com.reintersect.mobile://",
        "http://10.3.150.142:5173",
        "exp://", // Trust all Expo URLs (prefix matching)
        "exp://**", // Trust all Expo URLs (wildcard matching)
        "exp://192.168.*.*:*/**",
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
      log.error({ error }, "An auth error occurred");
    },
  },
  logger: {
    level: dev ? "debug" : "error",
    // log: (level, message, ...args) => {
    //   if (level === "debug") {
    //     log.debug("error" in args ? args.error : args, `Auth: ${message}`);
    //   } else if (level === "info") {
    //     log.info("error" in args ? args.error : args, `Auth: ${message}`);
    //   } else if (level === "warn") {
    //     log.warn("error" in args ? args.error : args, `Auth: ${message}`);
    //   } else if (level === "error") {
    //     const maybeError = "error" in args ? args.error : args;
    //     const maybeErrorCtx =
    //       "ctx" in args && typeof args.ctx === "object" && args.ctx !== null && "error" in args.ctx
    //         ? args.ctx.error
    //         : args;
    //     // log.error(maybeError ?? maybeErrorCtx ?? args, `Auth: ${message}`);
    //   }
    // },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 365,
    updateAge: 60 * 60 * 3,
    cookieCache: {
      enabled: true,
      maxAge: 60 * 60 * 24 * 365,
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) =>
          startSpan({ op: "auth.hooks.session", name: "create" }, async (span) => {
            span.setAttribute("session.id", session.id);
            span.setAttribute("session.userId", session.userId);

            const member = await drizzle.query.Member.findFirst({
              where: {
                userId: session.userId,
              },
            });

            span.setAttribute("organization.id", member?.organizationId);

            return {
              data: {
                ...session,
                activeOrganizationId: member?.organizationId,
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

        try {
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
        } catch (error) {
          captureException(error);
          log.error({ error }, "Failed to get user image in provideImage hook");
          throw error;
        }

        return ctx.context.returned;
      }),
    ),
  },
});

export const betterAuthView = (context: Context) => auth.handler(context.request);
