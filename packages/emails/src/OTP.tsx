import { Container, Section } from "@react-email/components";
import { Text } from "@/components";
import { EmailShell } from "@/EmailShell";

interface LoginCodeEmailProps {
  validationCode?: string;
}

export const createLoginCodeEmail = (props: LoginCodeEmailProps) => <LoginCodeEmail {...props} />;

export const LoginCodeEmail = ({ validationCode }: LoginCodeEmailProps) => (
  <EmailShell
    title={"Your login code."}
    preview={`You're receiving this email because you've requested a login code for Reintersect. If this
        wasn't you, please ignore this email.`}
  >
    <Container style={container}>
      <Text className="mb-4 mt-0">
        You're receiving this email because you've requested a login code for Reintersect. If this
        wasn't you, please ignore this email.
      </Text>
      <Section className="m-0 mb-4">
        <code style={code}>{validationCode}</code>
      </Section>
      <Text className="mb-0">This code will only be valid for the next 5 minutes.</Text>
    </Container>
  </EmailShell>
);

LoginCodeEmail.PreviewProps = {
  validationCode: "123456",
} as LoginCodeEmailProps;

const container = {
  margin: "0 auto",
  padding: "20px",
  maxWidth: "560px",
};

const code = {
  fontFamily: "monospace",
  fontWeight: "700",
  padding: "4px",
  backgroundColor: "#2f2f2f",
  letterSpacing: "-0.3px",
  fontSize: "21px",
  borderRadius: "4px",
  color: "#ffffff",
};

export default LoginCodeEmail;
