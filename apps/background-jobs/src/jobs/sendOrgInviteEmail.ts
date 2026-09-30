import { PrismaService } from "@reintersect/database";
import { Resend } from "@reintersect/effect/services";
import { appUrl, dev, shareUrl } from "@reintersect/effect/utils";
import { createOrgInviteEmail } from "@reintersect/emails";
import { Effect, Option, Schema } from "effect";
import { emailImageUrl, emailSender, renderedEmail } from "#lib/email";
import { createJob, withExternalServiceResilience } from "#lib/jobs/index";

const EMAIL_USER_SELECT = {
  name: true,
  firstName: true,
  lastName: true,
  image: true,
  imageTransformedAt: true,
} as const;

interface InviteFacesOptions {
  readonly organizationId: Option.Option<string>;
  readonly inviterMemberId: Option.Option<string>;
}

const inviteFaces = Effect.fn("SendOrgInviteEmailJob.faces")(function* ({
  organizationId,
  inviterMemberId,
}: InviteFacesOptions) {
  const db = yield* PrismaService;

  const organization = yield* Effect.transposeMapOption(organizationId, (id) =>
    db.organization.findUnique({ where: { id }, select: { logo: true, imageTransformedAt: true } }),
  );
  const inviter = yield* Effect.transposeMapOption(inviterMemberId, (id) =>
    db.member.findUnique({
      where: { id },
      select: { id: true, user: { select: EMAIL_USER_SELECT } },
    }),
  );
  const logoUrl = yield* Effect.transposeMapOption(
    Option.flatMap(organization, Option.fromNullable),
    ({ logo, imageTransformedAt }) => emailImageUrl({ image: logo, imageTransformedAt }),
  );
  const sender = yield* Effect.transposeMapOption(
    Option.flatMap(inviter, Option.fromNullable),
    emailSender,
  );

  return { logoUrl: Option.getOrNull(Option.flatten(logoUrl)), sender };
});

export const SendOrgInviteEmail = createJob({
  id: "send-org-invite-email",
  payload: Schema.Struct({
    email: Schema.String,
    inviterName: Schema.String,
    organizationName: Schema.String,
    id: Schema.String,
    organizationId: Schema.optional(Schema.String),
    inviterMemberId: Schema.optional(Schema.String),
  }),
  run: Effect.fn("SendOrgInviteEmailJob.run")(function* ({
    email,
    inviterName,
    organizationName,
    id,
    organizationId,
    inviterMemberId,
  }) {
    const inviteLink = `${appUrl}/auth/accept-invite?id=${encodeURIComponent(id)}&email=${encodeURIComponent(email)}`;

    if (dev) {
      yield* Effect.logDebug("Skipping org invite email delivery in local development", {
        invitationId: id,
      });
      return;
    }

    const resend = yield* Resend;

    const { logoUrl, sender } = yield* inviteFaces({
      organizationId: Option.fromNullable(organizationId),
      inviterMemberId: Option.fromNullable(inviterMemberId),
    });
    const message = yield* renderedEmail({
      from: "Reintersect <hello@reintersect.com>",
      to: email,
      subject: `${inviterName} has invited you to join ${organizationName} on Reintersect.`,
      react: createOrgInviteEmail({
        url: inviteLink,
        inviterName,
        workspace: { name: organizationName, seed: organizationId ?? id, logoUrl },
        sender: Option.getOrElse(sender, () => ({ name: inviterName, seed: id })),
        assetOrigin: shareUrl,
      }),
    });

    yield* resend.emails.send(message).pipe(
      withExternalServiceResilience("Failed to send org invite email", { invitationId: id }),
      Effect.tap(() => Effect.log("Org invite email sent", { invitationId: id })),
    );
  }),
});
