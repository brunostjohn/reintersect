import type { BetterAuthPlugin } from "better-auth";
import { createId } from "@paralleldrive/cuid2";
import { eq, Waitlist } from "@reintersect/database/drizzle";
import { captureException, startSpan } from "@sentry/bun";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { z } from "zod";
import { drizzle } from "@/db";
import { env } from "@/env";
import { log } from "@/log";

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

            span.setAttribute("email", normalizedEmail);
            span.setAttribute("waitlist.disabled", env.DISABLE_WAITLIST);

            try {
              const existingInvitation = await drizzle.query.Invitation.findFirst({
                where: {
                  email: normalizedEmail,
                },
              });

              const invitationExists = !!existingInvitation;

              if (env.DISABLE_WAITLIST) {
                span.setAttribute("action", "allowed_waitlist_disabled");

                return {
                  success: true,
                  allowedAccess: true,
                  invitationExists,
                  alreadyOnWaitlist: false,
                };
              }

              const existingUser = await drizzle.query.User.findFirst({
                where: { email: normalizedEmail },
              });

              if (existingUser) {
                span.setAttribute("action", "user_exists");
                return {
                  success: true,
                  allowedAccess: true,
                  invitationExists,
                  alreadyOnWaitlist: false,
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
              };
            } catch (error) {
              span.setAttribute("error", true);
              log.error("Failed to add email to waitlist", { error, email: normalizedEmail });
              captureException(error);

              throw new APIError("INTERNAL_SERVER_ERROR", {
                message: "Failed to add to waitlist",
              });
            }
          }),
      ),
    },
  }) satisfies BetterAuthPlugin;
