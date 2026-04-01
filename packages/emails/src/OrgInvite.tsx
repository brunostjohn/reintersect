import { Container, Section } from "@react-email/components";
import { Button, Text } from "@/components";
import { EmailShell } from "@/EmailShell";

interface OrgInviteEmailProps {
  url?: string;
  inviterName: string;
  organizationName: string;
}

export const createOrgInviteEmail = (props: OrgInviteEmailProps) => <OrgInviteEmail {...props} />;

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
