import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import * as React from "react";
import { resend } from "./resend";

interface MagicLinkEmailProps {
  url?: string;
}

export const sendMagicLinkEmail = async (email: string, url: string) =>
  resend.emails.send({
    from: "Reintersect <hello@reintersect.com>",
    to: email,
    subject: "Login to Reintersect",
    react: <MagicLinkEmail url={url} />,
  });

export const MagicLinkEmail = ({ url }: MagicLinkEmailProps) => (
  <Html>
    <Head />
    <Body style={main}>
      <Preview>Your login link for Reintersect</Preview>
      <Container style={container}>
        <Heading style={heading}>Your login code for Reintersect</Heading>
        <Section style={buttonContainer}>
          <Button style={button} href={url}>
            Login to Reintersect
          </Button>
        </Section>
        <Text style={paragraph}>This link will only be valid for the next 5 minutes.</Text>
        <Hr style={hr} />
        <Link href="https://reintersect.com" style={reportLink}>
          Reintersect
        </Link>
      </Container>
    </Body>
  </Html>
);

MagicLinkEmail.PreviewProps = {
  url: "https://reintersect.com",
} as MagicLinkEmailProps;

export default MagicLinkEmail;

const main = {
  backgroundColor: "#ffffff",
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif',
};

const container = {
  margin: "0 auto",
  padding: "20px 0 48px",
  maxWidth: "560px",
};

const heading = {
  fontSize: "24px",
  letterSpacing: "-0.5px",
  lineHeight: "1.3",
  fontWeight: "400",
  color: "#484848",
  padding: "17px 0 0",
};

const paragraph = {
  margin: "0 0 15px",
  fontSize: "15px",
  lineHeight: "1.4",
  color: "#3c4149",
};

const buttonContainer = {
  padding: "27px 0 27px",
};

const button = {
  backgroundColor: "#000000",
  borderRadius: "3px",
  fontWeight: "600",
  color: "#fff",
  fontSize: "15px",
  textDecoration: "none",
  textAlign: "center" as const,
  display: "block",
  padding: "11px 23px",
};

const reportLink = {
  fontSize: "14px",
  color: "#b4becc",
};

const hr = {
  borderColor: "#dfe1e4",
  margin: "42px 0 26px",
};
