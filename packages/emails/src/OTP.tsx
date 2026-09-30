import { Heading, MetaLine, OneTimeCode, Text } from "#components";
import { EmailShell } from "#shell";

interface LoginCodeEmailProps {
  readonly validationCode: string;
  readonly assetOrigin: string;
}

export const createLoginCodeEmail = (props: LoginCodeEmailProps) => <LoginCodeEmail {...props} />;

export const LoginCodeEmail = ({ validationCode, assetOrigin }: LoginCodeEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    preview={`Your Reintersect sign-in code is ${validationCode}.`}
    why="You're getting this because someone asked to sign in to Reintersect with this email address. If it wasn't you, you can ignore this email."
  >
    <Heading>Your sign-in code</Heading>
    <Text>Enter this code in Reintersect to sign in.</Text>
    <OneTimeCode code={validationCode} />
    <MetaLine spacing="none">It works for the next 5 minutes.</MetaLine>
  </EmailShell>
);
