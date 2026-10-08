import type { BetterAuthPlugin } from "better-auth";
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
} from "@reintersect/database/drizzle";
import { isPublicEmailDomain, normalizeEmailDomain } from "@reintersect/effect/workspaceAccess";
import { captureException, startSpan } from "@sentry/bun";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { Option } from "effect";
import { z } from "zod";
import { drizzle } from "#db";
import { log } from "#log";
import { BILLABLE_SUBSCRIPTION_STATUSES } from "#schema/index";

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

            try {
              const existingInvitation = await drizzle.query.Invitation.findFirst({
                where: {
                  email: normalizedEmail,
                },
              });

              const existingUser = await drizzle.query.User.findFirst({
                where: { email: normalizedEmail },
              });

              const domainWorkspace = await Option.match(Option.fromNullable(existingUser), {
                onNone: () => findAutoJoinWorkspaceForEmail(normalizedEmail),
                onSome: () => Promise.resolve(null),
              });

              span.setAttribute("user.exists", existingUser !== undefined);

              return {
                success: true,
                allowedAccess: true,
                invitationExists: existingInvitation !== undefined,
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
