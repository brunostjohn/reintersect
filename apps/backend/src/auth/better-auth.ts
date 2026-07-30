/// <reference types="@simplewebauthn/server" />
/// <reference types="@better-auth/core" />
/// <reference types="@better-fetch/fetch" />
/// <reference types="better-call" />
/// <reference types="better-auth" />
/// <reference types="better-auth/plugins" />

import { randomInt } from "node:crypto";
import { apiKey } from "@better-auth/api-key";
import { electron } from "@better-auth/electron";
import { expo } from "@better-auth/expo";
import {
  type Subscription as StripeSubscription,
  stripe as stripePlugin,
} from "@better-auth/stripe";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import {
  eq,
  Organization,
  Subscription,
  sql,
  Team,
  TeamMember,
  Waitlist,
} from "@reintersect/database/drizzle";
import { RedisClientService } from "@reintersect/effect/services";
import { appUrl, backendUrl, dev } from "@reintersect/effect/utils";
import { addBreadcrumb, captureException, startSpan } from "@sentry/bun";
import { APIError, betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { customSession, emailOTP, mcp, organization } from "better-auth/plugins";
import { Duration, Effect } from "effect";
import { parse, stringify } from "superjson";
import { ac, adminRole, memberRole, ownerRole } from "#auth/acl/index";
import { ReintersectAuthBeforeHook } from "#auth/apiKeyHooks";
import { secondaryStorage } from "#auth/redisStorage";
import { waitlistPlugin } from "#auth/waitlist";
import { bunRedis, drizzle, prisma } from "#db";
import { ReintersectRuntime } from "#effects";
import { env } from "#env";
import { getFile } from "#fs/index";
import { log } from "#log";
import {
  scheduleSignupMarketing,
  scheduleSubscriptionMarketing,
  scheduleWorkspaceCreatedJobs,
} from "#marketing/scheduling";
import { scheduleCircleSync, scheduleUserMembersSync } from "#meilisearchSync";
import { AUTO_TRIAL_DAYS } from "#schema/index";
import { stripe } from "#stripe";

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

const preparedMember = drizzle.query.Member.findFirst({
  where: {
    userId: sql.placeholder("userId"),
  },
}).prepare();

const preparedMemberWithOrg = drizzle.query.Member.findFirst({
  where: {
    userId: sql.placeholder("userId"),
    organizationId: sql.placeholder("organizationId"),
  },
}).prepare();

const preparedOrganization = drizzle.query.Member.findFirst({
  where: {
    organizationId: sql.placeholder("organizationId"),
    userId: sql.placeholder("userId"),
  },
}).prepare();

const invalidateSubsCache = (referenceId: string) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;
    yield* redis.delete(`reintersect::{sessionData}::subsCached::${referenceId}`);
    yield* redis.delete(`reintersect::{paid}::${referenceId}`);
  }).pipe(
    Effect.catchAll((e) =>
      Effect.logError("Failed to delete subscription cache keys", { error: e, referenceId }),
    ),
    ReintersectRuntime.runPromise,
  );

const resolveCrossSubDomainCookies = () => {
  if (!dev) {
    return {
      enabled: true,
      domain: "reintersect.com",
    };
  }

  if (
    appUrl === "https://dashboard.reintersect.localhost:1355" &&
    backendUrl === "https://api.reintersect.localhost:1355"
  ) {
    return {
      enabled: true,
      domain: "reintersect.localhost",
    };
  }

  return undefined;
};

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
    transaction: true,
  }),
  experimental: {
    joins: true,
  },
  secondaryStorage,
  plugins: [
    expo(),
    apiKey({
      defaultKeyLength: 64,
      defaultPrefix: "rei_",
      enableMetadata: true,
      keyExpiration: {
        defaultExpiresIn: null,
        disableCustomExpiresTime: false,
      },
      rateLimit: {
        enabled: false,
      },
      requireName: true,
      schema: {
        apikey: {
          fields: {
            referenceId: "userId",
          },
        },
      },
    }),
    mcp({
      loginPage: `${appUrl}/auth/mcp`,
      oidcConfig: {
        loginPage: `${appUrl}/auth/mcp`,
        schema: {
          oauthAccessToken: {
            modelName: "OAuthAccessToken",
          },
          oauthApplication: {
            modelName: "OAuthApplication",
            fields: {
              redirectUrls: "redirectURLs",
            },
          },
          oauthConsent: {
            modelName: "OAuthConsent",
          },
        },
      },
    }),
    waitlistPlugin(),
    customSession(async ({ user, session }) => {
      const orgId =
        session && "activeOrganizationId" in session
          ? (session.activeOrganizationId as string)
          : undefined;

      if (!orgId) {
        return {
          session,
          user,
        };
      }

      try {
        const cachedMember = await bunRedis.get(
          `reintersect::{better-auth}::member::${user.id}::${orgId}`,
        );
        const cachedMemberParsed = cachedMember ? parse<{ id: string }>(cachedMember) : null;

        if (cachedMemberParsed) {
          return {
            session: { ...session, activeMemberId: cachedMemberParsed.id },
            user,
          };
        }
        const member = await preparedMemberWithOrg.execute({
          userId: user.id,
          organizationId: orgId,
        });

        await bunRedis.set(
          `reintersect::{better-auth}::member::${user.id}::${orgId}`,
          stringify({ id: member?.id }),
          "EX",
          Duration.days(7).pipe(Duration.toSeconds),
        );

        const firstName =
          "firstName" in user && typeof user.firstName === "string" ? user.firstName : null;
        const lastName =
          "lastName" in user && typeof user.lastName === "string" ? user.lastName : null;

        return {
          session: { ...session, activeMemberId: member?.id },
          user: { ...user, firstName, lastName },
        };
      } catch (error) {
        captureException(error);
        log.error("Failed to get member in customSession", { error, orgId, userId: user.id });

        const firstName =
          "firstName" in user && typeof user.firstName === "string" ? user.firstName : null;
        const lastName =
          "lastName" in user && typeof user.lastName === "string" ? user.lastName : null;

        return {
          session,
          user: { ...user, firstName, lastName },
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
      organizationHooks: {
        afterCreateOrganization: async ({ organization, member, user }) =>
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

            const trialStart = new Date();
            const trialEnd = new Date(
              trialStart.getTime() + Duration.toMillis(Duration.days(AUTO_TRIAL_DAYS)),
            );

            const subscriptionId = createId();

            await drizzle.insert(Subscription).values({
              id: subscriptionId,
              plan: "cartographer",
              referenceId: organization.id,
              stripeCustomerId: customer.id,
              status: "trialing",
              periodStart: trialStart,
              periodEnd: trialEnd,
              cancelAtPeriodEnd: false,
              seats: 1,
              trialStart,
              trialEnd,
              billingInterval: "month",
              updatedAt: trialStart,
            });

            span.setAttribute("stripe.customer.id", customer.id);
            if (customer.email) span.setAttribute("stripe.customer.email", customer.email);
            if (customer.name) span.setAttribute("stripe.customer.name", customer.name);
            span.setAttribute("subscription.trial_start", trialStart.toISOString());
            span.setAttribute("subscription.trial_end", trialEnd.toISOString());

            // Create General Chat
            const [team] = await drizzle
              .insert(Team)
              .values({
                id: createId(),
                name: "General",
                slug: "general",
                emoji: "💬",
                orgId: organization.id,
                visibility: "public",
              })
              .returning({ id: Team.id });

            await drizzle.insert(TeamMember).values({
              id: createId(),
              teamId: team.id,
              memberId: member.id,
              role: "owner",
              disabled: false,
              subscribed: true,
              createdAt: new Date(),
              updatedAt: new Date(),
            });

            await Effect.all([scheduleUserMembersSync(user.id), scheduleCircleSync(team.id)]).pipe(
              ReintersectRuntime.runPromise,
            );

            // Workspace-creation marketing + delayed trial-lifecycle signals.
            // Covers new trials only (no backfill).
            await scheduleWorkspaceCreatedJobs({
              user,
              organization,
              subscriptionId,
              trialEnd,
            });
          }),
        beforeDeleteOrganization: async ({ organization }) =>
          // biome-ignore lint/suspicious/useAwait: better auth demands this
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
          if (dev) {
            yield* Effect.log("Skipping sending org invite email to dev user", {
              email,
              organization,
              id,
              link: `${appUrl}/auth/accept-invite?id=${encodeURIComponent(id)}&email=${encodeURIComponent(email)}`,
            });
            return;
          }

          const schedule = yield* BackgroundJobs;

          yield* schedule("send-org-invite-email", {
            payload: {
              email,
              organization,
              id,
              url: `${appUrl}/auth/accept-invite?id=${encodeURIComponent(id)}&email=${encodeURIComponent(email)}`,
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
            span.setAttribute("user.id", user.id);
            span.setAttribute("referenceId", referenceId);
            span.setAttribute("action", action);

            const cachedOrg = await bunRedis.get(
              `reintersect::{better-auth}::organization::${user.id}::${referenceId}`,
            );
            const cachedOrgParsed = cachedOrg
              ? parse<{ id: string; role: string }>(cachedOrg)
              : null;

            if (cachedOrgParsed) {
              span.setAttribute("org.id", cachedOrgParsed.id);
              span.setAttribute("org.role", cachedOrgParsed.role);

              if (cachedOrgParsed.role === "admin" || cachedOrgParsed.role === "owner") {
                log.debug("Admin or owner, allowed");
                return true;
              }

              if (action === "list-subscription") {
                // allow members to list their subscription
                return true;
              }

              log.debug("Not allowed");
              return false;
            }

            const org = await preparedOrganization.execute({
              organizationId: referenceId,
              userId: user.id,
            });

            if (!org) {
              log.warn("User not found in organization", { user, referenceId, action });
              return false;
            }

            await bunRedis.set(
              `reintersect::{better-auth}::organization::${user.id}::${referenceId}`,
              stringify({ id: org?.id, role: org?.role }),
              "EX",
              Duration.days(7).pipe(Duration.toSeconds),
            );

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
        // biome-ignore lint/suspicious/useAwait: better auth demands this
        getCheckoutSessionParams: async ({ user, session, plan, subscription }) => {
          return {
            params: {
              allow_promotion_codes: true,
              // tax_id_collection: {
              //   enabled: true,
              // },
            },
          };
        },
      },
    }),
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
          if (env.DISABLE_WAITLIST) {
            log.debug("Allowing new user because waitlist is disabled", { email, type });
          } else {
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
                "Rejecting user who doesn't already exist, and is not accepted or invited",
                {
                  email,
                  otp,
                  type,
                },
              );
              throw new APIError("FORBIDDEN", {
                message: "You are not allowed to sign in",
              });
            }
          }
        }

        await Effect.gen(function* () {
          if (dev) {
            yield* Effect.log("Skipping sending verification OTP to dev user", {
              email,
              otp,
              type,
            });
            return;
          }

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
          Effect.catchAll((e) =>
            Effect.gen(function* () {
              yield* Effect.logError(`Failed to send verification OTP to ${email}`, {
                cause: e,
              });
              yield* Effect.sync(() => captureException(e));
            }),
          ),
          ReintersectRuntime.runPromise,
        );
      },
    }),
    electron(),
  ],
  emailAndPassword: {
    enabled: false,
    disableSignUp: true,
  },
  advanced: {
    generateId: () => createId(),
    crossSubDomainCookies: resolveCrossSubDomainCookies(),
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
        appUrl,
        `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`,
        "https://app.reintersect.com",
        "com.reintersect.desktop://",
        "com.reintersect.mobile://",
        "http://10.*.*.*:*/**",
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
      log.error("An auth error occurred", { error });
    },
  },
  logger: {
    level: dev ? "debug" : "error",
  },
  session: {
    expiresIn: Duration.days(365).pipe(Duration.toSeconds),
    freshAge: 0,
    updateAge: Duration.hours(3).pipe(Duration.toSeconds),
    cookieCache: {
      enabled: true,
      maxAge: Duration.days(7).pipe(Duration.toSeconds),
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) =>
          startSpan({ op: "auth.hooks.user", name: "create" }, async (span) => {
            span.setAttribute("user.id", user.id);
            span.setAttribute("user.email", user.email);

            await scheduleSignupMarketing(user);
          }),
      },
    },
    session: {
      create: {
        before: async (session) =>
          startSpan({ op: "auth.hooks.session", name: "create" }, async (span) => {
            span.setAttribute("session.id", session.id);
            span.setAttribute("session.userId", session.userId);

            const lastOrg = await bunRedis.get(
              `reintersect::{better-auth}::lastOrg::${session.userId}`,
            );

            if (lastOrg) {
              return {
                data: {
                  ...session,
                  activeOrganizationId: lastOrg,
                },
              };
            }

            const member = await preparedMember.execute({
              userId: session.userId,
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
    subscription: {
      create: {
        after: async (subscription: StripeSubscription) => {
          await invalidateSubsCache(subscription.referenceId);
          await scheduleSubscriptionMarketing(subscription);
          return { data: subscription };
        },
      },
      update: {
        after: async (subscription: StripeSubscription) => {
          await invalidateSubsCache(subscription.referenceId);
          await scheduleSubscriptionMarketing(subscription);
          return { data: subscription };
        },
      },
    },
  },
  hooks: {
    before: ReintersectAuthBeforeHook,
    after: createAuthMiddleware((ctx) =>
      startSpan({ op: "auth.middleware", name: "provideImage" }, async (span) => {
        span.setAttribute("http.request.method", ctx.request?.method);
        span.setAttribute("internal.service", "better-auth");

        if (
          ctx.path === "/organization/set-active" &&
          ctx.body &&
          "organizationId" in ctx.body &&
          typeof ctx.body.organizationId === "string" &&
          ctx.context.returned
        ) {
          try {
            const { organizationId } = ctx.body;
            const { user } = (await getSessionFromCtx(ctx)) ?? { user: null };

            if (!user?.id) return;

            await bunRedis.set(`reintersect::{better-auth}::lastOrg::${user.id}`, organizationId);

            return ctx.context.returned;
          } catch (error) {
            captureException(error);
            log.error("Failed to set last organization in middleware hook", {
              error,
              body: ctx.body,
            });
            return ctx.context.returned;
          }
        }

        if (ctx.path !== "/get-session") {
          return;
        }

        if (!ctx.context.returned) {
          return ctx.context.returned;
        }

        try {
          const { user } = ctx.context.returned as { user: { image: string | null } };

          if (user?.image) {
            const url = await getFile({ key: user.image });

            return {
              ...ctx.context.returned,
              user: {
                ...user,
                image: url,
              },
            };
          }
        } catch (error) {
          captureException(error);
          log.error("Failed to get user image in provideImage hook", { error });
          throw error;
        }

        return ctx.context.returned;
      }),
    ),
  },
});
