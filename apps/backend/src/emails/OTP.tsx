import { Container, Section } from "@react-email/components";
import { Resend } from "@reintersect/effect-services";
import { startSpan } from "@sentry/node";
import { Effect } from "effect";
import { Text } from "./components";
import { EmailShell } from "./EmailShell";
import { resend as resendClient } from "./resend";

interface LoginCodeEmailProps {
  validationCode?: string;
}
export const sendLoginCodeEmailAsync = async (email: string, validationCode: string) =>
  startSpan({ op: "http.client", name: "sendLoginCodeEmail" }, async (span) => {
    span.setAttribute("http.request.method", "POST");
    span.setAttribute("server.address", "resend");
    span.setAttribute("external.service", "resend");

    const response = await resendClient.emails.send({
      from: "Reintersect <hello@reintersect.com>",
      to: email,
      subject: `Your login code for Reintersect is ${validationCode}.`,
      react: <LoginCodeEmail validationCode={validationCode} />,
    });

    span.setAttribute("http.response.status_code", response.data ? 200 : 500);

    return response;
  });

export const sendLoginCodeEmail = Effect.fn("sendLoginCodeEmail")(function* ({
  email,
  otp,
}: {
  email: string;
  otp: string;
}) {
  const resend = yield* Resend;

  yield* resend.emails.send({
    from: "Reintersect <hello@reintersect.com>",
    to: email,
    subject: `Your login code for Reintersect is ${otp}.`,
    react: <LoginCodeEmail validationCode={otp} />,
  });
});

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

export default LoginCodeEmail;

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
