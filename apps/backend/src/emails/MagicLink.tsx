import { Container, Section } from "@react-email/components";
import * as React from "react";
import { resend } from "./resend";
import { EmailShell } from "./EmailShell";
import { Text, Button } from "./components";

interface MagicLinkEmailProps {
  url?: string;
}

export const sendMagicLinkEmail = async (email: string, url: string) =>
  resend.emails.send({
    from: "Reintersect <hello@reintersect.com>",
    to: email,
    subject: "Your login link for Reintersect.",
    react: <MagicLinkEmail url={url} />,
  });

export const MagicLinkEmail = ({ url }: MagicLinkEmailProps) => (
  <EmailShell
    title="Your login link for Reintersect."
    preview="You're receiving this email because you've requested a login link for Reintersect. If this
        wasn't you, please ignore this email."
  >
    <Container style={container}>
      <Text>
        You're receiving this email because you've requested a login link for Reintersect. If this
        wasn't you, please ignore this email.
      </Text>
      <Section style={buttonContainer}>
        <Button href={url}>Login to Reintersect</Button>
      </Section>
      <Text>This link will only be valid for the next 5 minutes.</Text>
    </Container>
  </EmailShell>
);

MagicLinkEmail.PreviewProps = {
  url: "https://reintersect.com",
} as MagicLinkEmailProps;

export default MagicLinkEmail;

const container = {
  margin: "0 auto",
  padding: "20px",
  maxWidth: "560px",
};

const buttonContainer = {
  // padding: "27px 0 27px",
  margin: "0 0 15px",
};
