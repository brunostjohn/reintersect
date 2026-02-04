import { Container, Section } from "@react-email/components";
import { startSpan } from "@sentry/node";
import { Effect } from "effect";
import * as React from "react";
import { Resend } from "@/services";
import { Button, Text } from "./components";
import { EmailShell } from "./EmailShell";
import { resend as resendClient } from "./resend";

interface OrgInviteEmailProps {
  url?: string;
  inviterName: string;
  organizationName: string;
}

export const sendOrgInviteEmail = Effect.fn("sendOrgInviteEmail")(function* ({
  email,
  url,
  inviterName,
  organizationName,
}: OrgInviteEmailProps & { email: string }) {
  const resend = yield* Resend;

  return yield* resend.emails.send({
    from: "Reintersect <hello@reintersect.com>",
    to: email,
    subject: `${inviterName} has invited you to join ${organizationName} on Reintersect.`,
    react: (
      <OrgInviteEmail url={url} inviterName={inviterName} organizationName={organizationName} />
    ),
  });
});

export const sendOrgInviteEmailAsync = async (
  email: string,
  url: string,
  inviterName: string,
  organizationName: string,
) =>
  startSpan({ name: "sendOrgInviteEmail", op: "http.client" }, async (span) => {
    span.setAttribute("http.request.method", "POST");
    span.setAttribute("server.address", "resend");
    span.setAttribute("external.service", "resend");

    const response = await resendClient.emails.send({
      from: "Reintersect <hello@reintersect.com>",
      react: (
        <OrgInviteEmail inviterName={inviterName} organizationName={organizationName} url={url} />
      ),
      subject: `${inviterName} has invited you to join ${organizationName} on Reintersect`,
      to: email,
    });

    span.setAttribute("http.response.status_code", response.data ? 200 : 500);

    return response;
  });

export const OrgInviteEmail = ({ url, inviterName, organizationName }: OrgInviteEmailProps) => (
  <EmailShell
    preview={`You're receiving this email because you've been invited to join ${organizationName} on Reintersect. If this wasn't you, please ignore this email.`}
    title={`${inviterName} has invited you to join ${organizationName} on Reintersect.`}
  >
    <Container
      style={{
        margin: "0 auto",
        maxWidth: "560px",
        padding: "20px",
      }}
    >
      <Text>
        You're receiving this email because you've been invited to join {organizationName} on
        Reintersect. If you're not interested in joining, you can ignore this email.
      </Text>
      <Section>
        <Button href={url}>Accept Invitation</Button>
      </Section>
      <Text>This invite expires in 2 days.</Text>
    </Container>
  </EmailShell>
);

OrgInviteEmail.PreviewProps = {
  inviterName: "John Doe",
  organizationName: "Acme Inc",
  url: "https://reintersect.com",
} as OrgInviteEmailProps;

export default OrgInviteEmail;
