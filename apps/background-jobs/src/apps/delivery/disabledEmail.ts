import type { AppDeliveriesDisabledReason } from "#apps/delivery/types";
import { PrismaService } from "@reintersect/database";
import { Resend } from "@reintersect/effect/services";
import { appUrl, dev } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { SendAppDeliveriesDisabledEmailDefinition } from "#jobDefinitions/disabledEmail";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

const EMAIL_FROM = "Reintersect <hello@reintersect.com>";

const WORKSPACE_OWNER_ROLE = "owner";

const REASON_SENTENCES = {
  gone: "its endpoint answered 410 Gone, which asks Reintersect to stop sending.",
  sustained_failure: "its endpoint has not accepted a delivery for 3 days.",
} as const satisfies Record<AppDeliveriesDisabledReason, string>;

interface DisabledEmailOptions {
  readonly appName: string;
  readonly workspaceName: string;
  readonly reason: AppDeliveriesDisabledReason;
  readonly url: string;
}

const disabledEmailText = ({ appName, workspaceName, reason, url }: DisabledEmailOptions) =>
  [
    `Reintersect stopped sending events to ${appName} in ${workspaceName} because ${REASON_SENTENCES[reason]}`,
    "New events wait in the queue. Fix the endpoint, then resume deliveries from the app's page in Developer → Apps:",
    url,
    `You're getting this because you own ${appName} on Reintersect.`,
  ].join("\n\n");

const ownerEmails = Effect.fn("SendAppDeliveriesDisabledEmailJob.ownerEmails")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const owners = yield* db.member.findMany({
    where: { organizationId, role: WORKSPACE_OWNER_ROLE, deactivated: false },
    select: { user: { select: { email: true } } },
  });

  return Array.map(owners, ({ user }) => user.email);
});

export const SendAppDeliveriesDisabledEmail = implementJob(
  SendAppDeliveriesDisabledEmailDefinition,
  {
    run: Effect.fn("SendAppDeliveriesDisabledEmailJob.run")(function* ({ installId, reason }) {
      const db = yield* PrismaService;

      const install = yield* db.appInstall.findUnique({
        where: { id: installId },
        select: {
          deliveryDisabledAt: true,
          organization: { select: { name: true } },
          app: {
            select: {
              id: true,
              name: true,
              organizationId: true,
              ownerMember: { select: { user: { select: { email: true } } } },
            },
          },
        },
      });

      if (install === null || install.deliveryDisabledAt === null) {
        return yield* Effect.logInfo("Skipping an app deliveries disabled email", { installId });
      }

      if (dev) {
        return yield* Effect.logDebug(
          "Skipping app deliveries disabled email in local development",
          {
            installId,
          },
        );
      }

      const { app } = install;
      const recipients = yield* Option.match(Option.fromNullable(app.ownerMember), {
        onNone: () => ownerEmails(app.organizationId),
        onSome: ({ user }) => Effect.succeed([user.email]),
      });

      if (recipients.length === 0) {
        return yield* Effect.logWarning("No recipient for an app deliveries disabled email", {
          installId,
        });
      }

      const resend = yield* Resend;

      yield* resend.emails
        .send({
          from: EMAIL_FROM,
          to: recipients,
          subject: `Reintersect paused deliveries to ${app.name}`,
          text: disabledEmailText({
            appName: app.name,
            workspaceName: install.organization.name,
            reason,
            url: `${appUrl}/settings/developer/apps/${app.id}`,
          }),
        })
        .pipe(
          withExternalServiceResilience("Failed to send app deliveries disabled email", {
            installId,
          }),
          Effect.tap(() => Effect.log("App deliveries disabled email sent", { installId })),
        );
    }),
  },
);
