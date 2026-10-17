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
  TeamHead,
  TeamMember,
} from "@reintersect/database/drizzle";
import { cdnPrefixesForStage, stripKnownCdnPrefixes } from "@reintersect/effect/imageVariants";
import { normalizeProduct, PRODUCT_HEADER } from "@reintersect/effect/product";
import { buildScopedKey, RedisClientService } from "@reintersect/effect/services/redis";
import {
  appUrl,
  backendUrl,
  dev,
  runAndIgnoreFailure,
  userDisplayName,
} from "@reintersect/effect/utils";
import { addBreadcrumb, captureException, startSpan } from "@sentry/bun";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { customSession, emailOTP, mcp, organization } from "better-auth/plugins";
import { Cause, Duration, Effect, Either, Option } from "effect";
import { parse, stringify } from "superjson";
import {
  captureApiKeyLifecycle,
  captureSubscriptionCreated,
  captureSubscriptionUpdated,
  captureUserLoggedIn,
  captureUserSignedUp,
  captureWorkspaceDeleted,
} from "#analytics/authHooks";
import { ac, adminRole, memberRole, ownerRole } from "#auth/acl/index";
import { ReintersectAuthBeforeHook } from "#auth/apiKeyHooks";
import { resolveAuthCookiePrefix } from "#auth/authCookiePrefix";
import { resolveDevStackCookieDomain, resolveDevStackTrustedOrigins } from "#auth/devStackOrigins";
import { resolveGoogleOAuthProxyPlugin } from "#auth/googleOAuthProxy";
import { enforceGoogleSignup } from "#auth/googleSignup";
import { hexclaveJwtPlugin } from "#auth/hexclaveJwt";
import { forcedConsentPrompt, MCP_AUTHORIZE_PATH } from "#auth/mcpHooks";
import { ensureMemberActor } from "#auth/memberActor";
import { secondaryStorage } from "#auth/redisStorage";
import { resolveSignInMethod } from "#auth/signInMethod";
import { waitlistPlugin } from "#auth/waitlist";
import { invalidateWorkspacePublicRecaps } from "#auth/workspaceRecaps";
import { scheduleConnectSubscriptionLifecycle } from "#billing/connectLapse";
import { discordSocialProvider, enforceDiscordSignup } from "#chatImport/join/discordSignup";
import { drizzle, prisma, redis } from "#db";
import { ReintersectRuntime } from "#effects";
import { env } from "#env";
import { getFile } from "#fs/index";
import { runImageTransformSchedule } from "#imageTransforms";
import { log } from "#log";
import {
  scheduleSignupMarketing,
  scheduleSubscriptionMarketing,
  scheduleWorkspaceCreatedJobs,
} from "#marketing/scheduling";
import { scheduleCircleSync, scheduleUserMembersSync } from "#meilisearchSync";
import { AUTO_TRIAL_DAYS } from "#schema/index";
import { stripe } from "#stripe";
import {
  ensureReferralCode,
  WORKSPACE_CREATE_PATH,
  workspaceCreationGate,
} from "#workspaceAccess/index";

const MCP_REFRESH_TOKEN_LIFETIME_SECONDS = Duration.toSeconds(Duration.days(90));
const googleOAuthProxyPlugin = resolveGoogleOAuthProxyPlugin({
  currentURL: backendUrl,
  development: dev,
  secret: env.GOOGLE_OAUTH_PROXY_SECRET,
  stage: env.APP_STAGE,
});

const isStoredImage = (image: string) =>
  Option.isSome(stripKnownCdnPrefixes(image, cdnPrefixesForStage(env.APP_STAGE)));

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
  orderBy: { createdAt: "asc" },
}).prepare();

const preparedOrganization = drizzle.query.Member.findFirst({
  where: {
    organizationId: sql.placeholder("organizationId"),
    userId: sql.placeholder("userId"),
  },
}).prepare();

const invalidateSubsCache = (referenceId: string) =>
  Effect.gen(function* () {
    const redisService = yield* RedisClientService;
    yield* redisService.delete(
      `${buildScopedKey("reintersect::{sessionData}::subsCached")}::${referenceId}`,
    );
    yield* redisService.delete(`reintersect::{paid}::${referenceId}`);
  }).pipe(
    Effect.catchAll((e) =>
      Effect.logError("Failed to delete subscription cache keys", { error: e, referenceId }),
    ),
    ReintersectRuntime.runPromise,
  );

const scheduleConnectLifecycle = (organizationId: string) =>
  runAndIgnoreFailure(
    scheduleConnectSubscriptionLifecycle(organizationId),
    {
      label: "Failed to schedule connect subscription lifecycle job",
      context: { organizationId },
      onFailure: (cause) => Effect.sync(() => captureException(Cause.squash(cause))),
    },
    ReintersectRuntime.runPromise,
  );

const resolveCrossSubDomainCookies = () => {
  if (!dev) {
    return {
      enabled: true,
      domain: "reintersect.com",
    };
  }

  const domain = resolveDevStackCookieDomain({ appUrl, backendUrl });
  if (domain) {
    return {
      enabled: true,
      domain,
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
    ...Option.toArray(googleOAuthProxyPlugin),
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
      resource: `${backendUrl}/mcp`,
      oidcConfig: {
        loginPage: `${appUrl}/auth/mcp`,
        consentPage: `${appUrl}/auth/mcp/consent`,
        refreshTokenExpiresIn: MCP_REFRESH_TOKEN_LIFETIME_SECONDS,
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
    hexclaveJwtPlugin(backendUrl),
    customSession(({ user, session }) => {
      const firstName =
        "firstName" in user && typeof user.firstName === "string" ? user.firstName : null;
      const lastName =
        "lastName" in user && typeof user.lastName === "string" ? user.lastName : null;

      return Promise.resolve({
        session,
        user: { ...user, firstName, lastName },
      });
    }),
    organization({
      ac,
      roles: {
        admin: adminRole,
        member: memberRole,
        owner: ownerRole,
      },
      schema: {
        organization: {
          additionalFields: {
            imageTransformedAt: {
              type: "date",
              required: false,
              input: false,
            },
          },
        },
      },
      organizationHooks: {
        afterCreateOrganization: async ({ organization, member, user }) =>
          startSpan({ op: "auth.hooks.organisation", name: "afterCreate" }, async (span) => {
            span.setAttribute("organization.id", organization.id);
            span.setAttribute("user.id", user.id);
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
            span.setAttribute("subscription.trial_start", trialStart.toISOString());
            span.setAttribute("subscription.trial_end", trialEnd.toISOString());

            await ensureMemberActor(member).pipe(ReintersectRuntime.runPromise);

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
                joinPolicy: "everyone",
              })
              .returning({ id: Team.id, createdAt: Team.createdAt });

            await drizzle.insert(TeamHead).values({ id: team.id, createdAt: team.createdAt });

            await drizzle.insert(TeamMember).values({
              id: createId(),
              teamId: team.id,
              memberId: member.id,
              role: "owner",
              disabled: false,
              notificationMode: "all",
              createdAt: new Date(),
              updatedAt: new Date(),
            });

            await Effect.all([scheduleUserMembersSync(user.id), scheduleCircleSync(team.id)]).pipe(
              ReintersectRuntime.runPromise,
            );

            await runAndIgnoreFailure(
              ensureReferralCode(organization.id),
              {
                label: "Failed to create the workspace referral code",
                context: { organizationId: organization.id },
                onFailure: (cause) => Effect.sync(() => captureException(Cause.squash(cause))),
              },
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
        afterAddMember: async ({ member }) =>
          ensureMemberActor(member).pipe(Effect.asVoid, ReintersectRuntime.runPromise),
        afterAcceptInvitation: async ({ member }) =>
          ensureMemberActor(member).pipe(Effect.asVoid, ReintersectRuntime.runPromise),
        beforeDeleteOrganization: async ({ organization }) =>
          startSpan({ op: "auth.hooks.organisation", name: "beforeDelete" }, async (span) => {
            span.setAttribute("organization.id", organization.id);
            span.setAttribute("organization.name", organization.name);

            await captureWorkspaceDeleted(organization.id);
            await invalidateWorkspacePublicRecaps(organization.id);
          }),
        beforeUpdateOrganization: ({ organization }) =>
          Promise.resolve(
            "logo" in organization
              ? { data: { ...organization, imageTransformedAt: null } }
              : { data: organization },
          ),
        afterUpdateOrganization: async ({ organization }) => {
          if (
            organization?.logo &&
            organization.imageTransformedAt === null &&
            isStoredImage(organization.logo)
          ) {
            await runImageTransformSchedule(
              { _tag: "org", id: organization.id },
              organization.logo,
            );
          }
        },
      },
      sendInvitationEmail: async ({ id, email, organization, inviter }) =>
        Effect.gen(function* () {
          if (dev) {
            yield* Effect.log("Skipping sending org invite email to dev user", {
              invitationId: id,
              organizationId: organization.id,
            });
            return;
          }

          const schedule = yield* BackgroundJobs;

          yield* schedule("send-org-invite-email", {
            payload: {
              email,
              id,
              inviterName: userDisplayName(inviter.user),
              organizationName: organization.name,
              organizationId: organization.id,
              inviterMemberId: inviter.id,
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
                ? "price_1UO8grAYM9d9XeY1VD43Iv6c"
                : "price_1UO8eePLC7mIb9M0veuPIQ2s",
            annualDiscountPriceId:
              env.APP_STAGE === "production"
                ? "price_1UO8hMAYM9d9XeY1bwlzY6sj"
                : "price_1UO8fAPLC7mIb9M0FSy9tKRU",
          },
        ],
        authorizeReference: async ({ user, referenceId, action }) =>
          await startSpan({ op: "auth.hooks.stripe", name: "authorizeReference" }, async (span) => {
            span.setAttribute("user.id", user.id);
            span.setAttribute("referenceId", referenceId);
            span.setAttribute("action", action);

            const cachedOrg = await redis.get(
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
              log.warn("User not found in organization", {
                action,
                referenceId,
                userId: user.id,
              });
              return false;
            }

            await redis.set(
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
      storeOTP: "hashed",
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
          data: { type },
        });

        await Effect.gen(function* () {
          if (dev) {
            yield* Effect.log("Skipping verification OTP delivery in development", { type });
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
          Effect.catchAllCause((cause) =>
            Effect.gen(function* () {
              yield* Effect.logError("Failed to schedule verification OTP delivery", {
                type,
              });
              yield* Effect.sync(() => captureException(Cause.squash(cause)));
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
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      disableIdTokenSignIn: true,
    },
    ...discordSocialProvider(env),
  },
  advanced: {
    generateId: () => createId(),
    cookiePrefix: resolveAuthCookiePrefix({ development: dev, stage: env.APP_STAGE }),
    crossSubDomainCookies: resolveCrossSubDomainCookies(),
  },
  basePath: "/auth",
  baseURL: `${backendUrl}`,
  disabledPaths: [WORKSPACE_CREATE_PATH],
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
    : (resolveDevStackTrustedOrigins({ appUrl, backendUrl }) ?? [
        appUrl,
        `http://localhost:${process.env.IN_PLAYWRIGHT ? "5177" : "5173"}`,
        "https://app.reintersect.com",
        "com.reintersect.desktop://",
        "com.reintersect.mobile://",
        "http://10.*.*.*:*/**",
        "exp://", // Trust all Expo URLs (prefix matching)
        "exp://**", // Trust all Expo URLs (wildcard matching)
        "exp://192.168.*.*:*/**",
        "exp+reintersect://",
        "exp+reintersect://**",
      ]),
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
      imageTransformedAt: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
  onAPIError: {
    onError: (error, _ctx) => {
      captureException(error);
      log.error("An auth error occurred");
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
        before: (user, ctx) => {
          enforceDiscordSignup(user, ctx);
          enforceGoogleSignup(user, ctx);

          return Promise.resolve();
        },
        after: async (user, ctx) =>
          startSpan({ op: "auth.hooks.user", name: "create" }, async (span) => {
            span.setAttribute("user.id", user.id);

            await captureUserSignedUp({
              ...user,
              product: normalizeProduct(ctx?.headers?.get(PRODUCT_HEADER)),
              onboardingFlowId: ctx?.headers?.get("x-reintersect-onboarding-flow-id"),
              signupMethod: Option.getOrUndefined(resolveSignInMethod(ctx)),
            });
            await scheduleSignupMarketing(user);
          }),
      },
      update: {
        before: (user) =>
          Promise.resolve(
            "image" in user ? { data: { ...user, imageTransformedAt: null } } : { data: user },
          ),
        after: async (user) => {
          if (user.image && user.imageTransformedAt === null && isStoredImage(user.image)) {
            await runImageTransformSchedule({ _tag: "user", id: user.id }, user.image);
          }
        },
      },
    },
    session: {
      create: {
        before: async (session, ctx) =>
          startSpan({ op: "auth.hooks.session", name: "create" }, async (span) => {
            span.setAttribute("session.id", session.id);
            span.setAttribute("session.userId", session.userId);

            const loginMethod = Option.getOrUndefined(resolveSignInMethod(ctx));
            const lastOrg = await redis.get(
              `reintersect::{better-auth}::lastOrg::${session.userId}`,
            );

            if (lastOrg) {
              await captureUserLoggedIn({
                orgId: lastOrg,
                userId: session.userId,
                product: normalizeProduct(ctx?.headers?.get(PRODUCT_HEADER)),
                loginMethod,
              });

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

            await captureUserLoggedIn({
              orgId: member?.organizationId,
              userId: session.userId,
              product: normalizeProduct(ctx?.headers?.get(PRODUCT_HEADER)),
              loginMethod,
            });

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
          await captureSubscriptionCreated(subscription);
          await scheduleSubscriptionMarketing(subscription);
          await scheduleConnectLifecycle(subscription.referenceId);
          return { data: subscription };
        },
      },
      update: {
        after: async (subscription: StripeSubscription) => {
          await invalidateSubsCache(subscription.referenceId);
          await captureSubscriptionUpdated(subscription);
          await scheduleSubscriptionMarketing(subscription);
          await scheduleConnectLifecycle(subscription.referenceId);
          return { data: subscription };
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === MCP_AUTHORIZE_PATH) {
        return {
          context: {
            query: { ...ctx.query, prompt: forcedConsentPrompt(ctx.query?.prompt) },
          },
        };
      }

      if (ctx.path === WORKSPACE_CREATE_PATH) {
        const gate = await workspaceCreationGate({
          authSession: await getSessionFromCtx(ctx),
          cookieHeader: ctx.headers?.get("cookie"),
        }).pipe(Effect.either, ReintersectRuntime.runPromise);

        if (Either.isLeft(gate)) throw gate.left;
      }

      return await ReintersectAuthBeforeHook(ctx);
    }),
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

            await redis.set(`reintersect::{better-auth}::lastOrg::${user.id}`, organizationId);

            return ctx.context.returned;
          } catch (error) {
            captureException(error);
            log.error("Failed to set last organization in middleware hook", {
              path: ctx.path,
            });
            return ctx.context.returned;
          }
        }

        if (ctx.path === "/api-key/create" || ctx.path === "/api-key/update") {
          const isRevocation = !!ctx.body && "enabled" in ctx.body && ctx.body.enabled === false;

          if (
            isAPIError(ctx.context.returned) ||
            (ctx.path === "/api-key/update" && !isRevocation)
          ) {
            return ctx.context.returned;
          }

          try {
            const { user } = (await getSessionFromCtx(ctx)) ?? { user: null };

            if (user?.id) {
              await captureApiKeyLifecycle({
                action: ctx.path === "/api-key/create" ? "created" : "revoked",
                requestedBy: ctx.request === undefined ? "backend" : "member",
                response: ctx.context.returned,
                body: ctx.body,
                userId: user.id,
                product: normalizeProduct(ctx.headers?.get(PRODUCT_HEADER)),
              });
            }
          } catch (error) {
            captureException(error);
            log.error("Failed to capture API key analytics in middleware hook", {
              path: ctx.path,
            });
          }

          return ctx.context.returned;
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
          log.error("Failed to get user image in provideImage hook");
          throw error;
        }

        return ctx.context.returned;
      }),
    ),
  },
});
