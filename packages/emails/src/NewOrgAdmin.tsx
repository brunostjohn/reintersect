import { Container, Section } from "@react-email/components";
import { Button, Text } from "@/components";
import { EmailShell } from "@/EmailShell";

interface NewOrgAdminEmailProps {
  url?: string;
  orgName: string;
}

export const createNewOrgAdminEmail = (props: NewOrgAdminEmailProps) => (
  <NewOrgAdminEmail {...props} />
);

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

const container = {
  margin: "0 auto",
  padding: "20px",
  maxWidth: "560px",
};

const buttonContainer = {
  // padding: "27px 0 27px",
  margin: "0 0 15px",
};

export default NewOrgAdminEmail;
