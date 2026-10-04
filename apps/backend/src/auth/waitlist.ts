import type { BetterAuthPlugin } from "better-auth";
import { getCurrentAuthContextAsyncLocalStorage } from "@better-auth/core/context";
import { createId } from "@paralleldrive/cuid2";
import {
  and,
  count,
  eq,
  gt,
  inArray,
  Member,
  Organization,
  or,
  Subscription,
  Waitlist,
} from "@reintersect/database/drizzle";
import { captureException, startSpan } from "@sentry/bun";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { Effect, Option } from "effect";
import { z } from "zod";
import { hasUsableConnectInviteClaim } from "#connect/inviteClaim";
import { drizzle } from "#db";
import { ReintersectRuntime } from "#effects";
import { env } from "#env";
import { log } from "#log";
import { BILLABLE_SUBSCRIPTION_STATUSES } from "#schema/index";
import { isPublicEmailDomain, normalizeEmailDomain } from "#workspaceDomains/domain";

export interface AutoJoinWorkspace {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  imageTransformedAt: number | null;
  memberCount: number;
}

export const findAutoJoinWorkspaceForEmail = async (
  email: string,
): Promise<AutoJoinWorkspace | null> => {
  const domain = normalizeEmailDomain(email).pipe(
    Option.filter((candidate) => !isPublicEmailDomain(candidate)),
    Option.getOrNull,
  );

  if (!domain) return null;

  const [claimed] = await drizzle
    .select({
      id: Organization.id,
      name: Organization.name,
      slug: Organization.slug,
      logo: Organization.logo,
      imageTransformedAt: Organization.imageTransformedAt,
    })
    .from(Organization)
    .innerJoin(Subscription, eq(Subscription.referenceId, Organization.id))
    .where(
      and(
        eq(Organization.emailDomain, domain),
        eq(Organization.letUsersJoinByDomain, true),
        or(
          inArray(Subscription.status, [...BILLABLE_SUBSCRIPTION_STATUSES]),
          and(eq(Subscription.status, "trialing"), gt(Subscription.trialEnd, new Date())),
        ),
      ),
    )
    .limit(1);

  const workspace = Option.fromNullable(claimed).pipe(
    Option.flatMap(({ slug, imageTransformedAt, ...rest }) =>
      Option.map(Option.fromNullable(slug), (claimedSlug) => ({
        ...rest,
        slug: claimedSlug,
        imageTransformedAt: imageTransformedAt?.getTime() ?? null,
      })),
    ),
    Option.getOrNull,
  );

  if (!workspace) return null;

  const [members] = await drizzle
    .select({ total: count() })
    .from(Member)
    .where(and(eq(Member.organizationId, workspace.id), eq(Member.deactivated, false)));

  return { ...workspace, memberCount: members?.total ?? 0 };
};

const connectInviteClaimCheckFailed = (error: { readonly _tag: string }) =>
  Effect.logWarning("Failed to check a connect invite claim", { causeTag: error._tag }).pipe(
    Effect.as(false),
  );

export const hasConnectInviteClaim = (cookieHeader: string | null | undefined) =>
  hasUsableConnectInviteClaim(cookieHeader).pipe(
    Effect.catchTags({
      DbError: connectInviteClaimCheckFailed,
      RedisError: connectInviteClaimCheckFailed,
    }),
    ReintersectRuntime.runPromise,
  );

const currentAuthCookieHeader = async () =>
  (await getCurrentAuthContextAsyncLocalStorage()).getStore()?.getHeader?.("cookie");

const openSignupAction = async (cookieHeader: string | null | undefined) => {
  if (env.DISABLE_WAITLIST) return Option.some("allowed_waitlist_disabled");
  if (await hasConnectInviteClaim(cookieHeader)) return Option.some("allowed_connect_invite");

  return Option.none<string>();
};

export const canCreateUserWithEmail = async (email: string) => {
  if (env.DISABLE_WAITLIST) return true;

  const [waitlist] = await drizzle
    .select({ accepted: Waitlist.accepted })
    .from(Waitlist)
    .where(eq(Waitlist.email, email.toLowerCase()))
    .limit(1);
  if (waitlist?.accepted) return true;

  const invitation = await drizzle.query.Invitation.findFirst({
    where: { email: email.toLowerCase(), status: "pending", expiresAt: { gt: new Date() } },
  });
  if (invitation) return true;

  if ((await findAutoJoinWorkspaceForEmail(email)) !== null) return true;

  return hasConnectInviteClaim(await currentAuthCookieHeader());
};

export const addPendingWaitlistEmail = async (email: string) => {
  const now = new Date();

  await drizzle
    .insert(Waitlist)
    .values({ id: createId(), email: email.toLowerCase(), createdAt: now, updatedAt: now })
    .onConflictDoNothing({ target: Waitlist.email });
};

export const waitlistPlugin = () =>
  ({
    id: "waitlistPlugin",
    endpoints: {
      add: createAuthEndpoint(
        "/waitlist/add",
        {
          method: "POST",
          body: z.object({
            email: z.string().email(),
          }),
          metadata: {
            isAction: true,
            scope: "http",
          },
        },
        async (ctx) =>
          await startSpan({ op: "auth.waitlist.add", name: "addToWaitlist" }, async (span) => {
            const normalizedEmail = ctx.body.email.toLowerCase();

            span.setAttribute("waitlist.disabled", env.DISABLE_WAITLIST);

            try {
              const existingInvitation = await drizzle.query.Invitation.findFirst({
                where: {
                  email: normalizedEmail,
                },
              });

              const invitationExists = !!existingInvitation;

              const existingUser = await drizzle.query.User.findFirst({
                where: { email: normalizedEmail },
              });

              const domainWorkspace = await Option.match(Option.fromNullable(existingUser), {
                onNone: () => findAutoJoinWorkspaceForEmail(normalizedEmail),
                onSome: () => Promise.resolve(null),
              });

              const openSignup = await openSignupAction(ctx.headers?.get("cookie"));

              if (Option.isSome(openSignup)) {
                span.setAttribute("action", openSignup.value);

                return {
                  success: true,
                  allowedAccess: true,
                  invitationExists,
                  alreadyOnWaitlist: false,
                  domainWorkspace,
                };
              }

              if (existingUser) {
                span.setAttribute("action", "user_exists");
                return {
                  success: true,
                  allowedAccess: true,
                  invitationExists,
                  alreadyOnWaitlist: false,
                  domainWorkspace,
                };
              }

              const [existingWaitlist] = await drizzle
                .select()
                .from(Waitlist)
                .where(eq(Waitlist.email, normalizedEmail))
                .limit(1);

              if (existingWaitlist) {
                span.setAttribute("action", "already_in_waitlist");

                return {
                  success: true,
                  allowedAccess: existingWaitlist.accepted,
                  invitationExists,
                  alreadyOnWaitlist: true,
                  domainWorkspace,
                };
              }

              if (domainWorkspace) {
                span.setAttribute("action", "allowed_domain_workspace");

                return {
                  success: true,
                  allowedAccess: true,
                  invitationExists,
                  alreadyOnWaitlist: false,
                  domainWorkspace,
                };
              }

              const [waitlist] = await drizzle
                .insert(Waitlist)
                .values({
                  id: createId(),
                  email: normalizedEmail,
                  updatedAt: new Date(),
                  createdAt: new Date(),
                })
                .returning();

              span.setAttribute("waitlist.id", waitlist.id);
              span.setAttribute("action", "created");

              return {
                success: true,
                allowedAccess: false,
                invitationExists,
                alreadyOnWaitlist: false,
                domainWorkspace,
              };
            } catch (error) {
              span.setAttribute("error", true);
              log.error("Failed to add email to waitlist");
              captureException(error);

              throw new APIError("INTERNAL_SERVER_ERROR", {
                message: "Failed to add to waitlist",
              });
            }
          }),
      ),
    },
  }) satisfies BetterAuthPlugin;
