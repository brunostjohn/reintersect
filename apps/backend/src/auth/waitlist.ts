import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint, APIError } from "better-auth/api";
import { z } from "zod";
import { db } from "../db";
import { captureException, startSpan } from "@sentry/bun";
import { log } from "../log";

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
        async (ctx) => {
          return await startSpan(
            { op: "auth.waitlist.add", name: "addToWaitlist" },
            async (span) => {
              const { email } = ctx.body;

              span.setAttribute("email", email);

              try {
                const { result: existingUser } = await db.user.findUnique({
                  where: { email },
                });

                if (existingUser) {
                  span.setAttribute("action", "user_exists");
                  return {
                    success: true,
                    userExists: true,
                    alreadyOnWaitlist: false,
                    message: "User exists",
                  };
                }
                
                const { result: existingInvitation } = await db.invitation.findFirst({
                  where: {
                    email,
                  },
                });

                const invitationExists = !!existingInvitation;

                const { result: existingWaitlist } = await db.waitlist.findFirst({
                  where: { email },
                });

                if (existingWaitlist) {
                  span.setAttribute("action", "already_in_waitlist");
                  return {
                    success: true,
                    userExists: false,
                    invitationExists,
                    alreadyOnWaitlist: true,
                    message: "Email already in waitlist",
                  };
                }

                const { result: waitlist } = await db.waitlist.create({
                  data: {
                    email,
                  },
                });

                span.setAttribute("waitlist.id", waitlist.id);
                span.setAttribute("action", "created");

                return {
                  success: true,
                  userExists: false,
                  invitationExists,
                  alreadyOnWaitlist: false,
                  message: "Added to waitlist",
                };
              } catch (error) {
                span.setAttribute("error", true);
                log.error({ error, email }, "Failed to add email to waitlist");
                captureException(error);
                
                throw new APIError("INTERNAL_SERVER_ERROR", {
                  message: "Failed to add to waitlist",
                });
              }
            }
          );
        }
      ),
    },
  } satisfies BetterAuthPlugin);