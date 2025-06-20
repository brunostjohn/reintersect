import { Container, Section } from "@react-email/components";
import * as React from "react";
import { resend } from "./resend";
import { EmailShell } from "./EmailShell";
import { Button, Text } from "./components";
import { startSpan } from "@sentry/node";

interface OrgInviteEmailProps {
  url?: string;
  inviterName: string;
  organizationName: string;
}
export const sendOrgInviteEmail = async (
  email: string,
  url: string,
  inviterName: string,
  organizationName: string
) =>
  startSpan({ op: "http.client", name: "sendOrgInviteEmail" }, async (span) => {
    span.setAttribute("http.request.method", "POST");
    span.setAttribute("server.address", "resend");
    span.setAttribute("external.service", "resend");

    const response = await resend.emails.send({
      from: "Reintersect <hello@reintersect.com>",
      to: email,
      subject: `${inviterName} has invited you to join ${organizationName} on Reintersect`,
      react: (
        <OrgInviteEmail url={url} inviterName={inviterName} organizationName={organizationName} />
      ),
    });

    span.setAttribute("http.response.status_code", response.data ? 200 : 500);

    return response;
  });

export const OrgInviteEmail = ({ url, inviterName, organizationName }: OrgInviteEmailProps) => (
  <EmailShell
    title={`${inviterName} has invited you to join ${organizationName} on Reintersect.`}
    preview={`You're receiving this email because you've been invited to join ${organizationName} on Reintersect. If this wasn't you, please ignore this email.`}
  >
    <Container
      style={{
        margin: "0 auto",
        padding: "20px",
        maxWidth: "560px",
      }}
    >
      <Text>
        You're receiving this email because you've been invited to join {organizationName} on
        Reintersect. If you're not interested in joining, you can ignore this email.
      </Text>
      <Section>
        <Button href={url}>Accept Invitation</Button>
      </Section>
      <Text>This link will only be valid for the next 5 minutes.</Text>
    </Container>
  </EmailShell>
);

OrgInviteEmail.PreviewProps = {
  url: "https://reintersect.com",
  inviterName: "John Doe",
  organizationName: "Acme Inc",
} as OrgInviteEmailProps;

export default OrgInviteEmail;
