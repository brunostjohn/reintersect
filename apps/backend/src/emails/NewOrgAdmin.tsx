import { Container, render, Section } from "@react-email/components";
import * as React from "react";
import { resend } from "./resend";
import { EmailShell } from "./EmailShell";
import { Text, Button } from "./components";
import { startSpan } from "@sentry/node";

interface NewOrgAdminEmailProps {
  url?: string;
  orgName: string;
}

export const renderNewOrgAdminEmail = (url: string, orgName: string) =>
  render(<NewOrgAdminEmail url={url} orgName={orgName} />);

export const sendNewOrgAdminEmail = async (email: string, url: string, orgName: string) =>
  startSpan({ op: "http.client", name: "sendNewOrgAdminEmail" }, async (span) => {
    span.setAttribute("http.request.method", "POST");
    span.setAttribute("server.address", "resend");
    span.setAttribute("external.service", "resend");

    const response = await resend.emails.send({
      from: "Reintersect <hello@reintersect.com>",
      to: email,
      subject: `You are now an admin of ${orgName}.`,
      react: <NewOrgAdminEmail url={url} orgName={orgName} />,
    });

    span.setAttribute("http.response.status_code", response.data ? 200 : 500);

    return response;
  });

export const NewOrgAdminEmail = ({ url, orgName }: NewOrgAdminEmailProps) => (
  <EmailShell
    title={`You are now an admin of ${orgName}.`}
    preview={`You're receiving this email because you've been made an admin of ${orgName}. If this
        wasn't you, please ignore this email.`}
  >
    <Container style={container}>
      <Text>
        You're receiving this email because you've been made an admin of {orgName}. If this wasn't
        you, please ignore this email.
      </Text>
      <Section style={buttonContainer}>
        <Button href={url}>Go to {orgName}</Button>
      </Section>
    </Container>
  </EmailShell>
);

NewOrgAdminEmail.PreviewProps = {
  url: "https://reintersect.com",
  orgName: "Reintersect",
} as NewOrgAdminEmailProps;

export default NewOrgAdminEmail;

const container = {
  margin: "0 auto",
  padding: "20px",
  maxWidth: "560px",
};

const buttonContainer = {
  // padding: "27px 0 27px",
  margin: "0 0 15px",
};
