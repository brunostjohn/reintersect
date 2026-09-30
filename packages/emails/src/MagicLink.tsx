import { Actions, Button, Heading, MetaLine, Text } from "#components";
import { EmailShell } from "#shell";

interface MagicLinkEmailProps {
  readonly url: string;
  readonly assetOrigin: string;
}

export const createMagicLinkEmail = (props: MagicLinkEmailProps) => <MagicLinkEmail {...props} />;

export const MagicLinkEmail = ({ url, assetOrigin }: MagicLinkEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    preview="Here's your link to sign in to Reintersect. It works for the next 5 minutes."
    why="You're getting this because someone asked to sign in to Reintersect with this email address. If it wasn't you, you can ignore this email."
  >
    <Heading>Sign in to Reintersect</Heading>
    <Text>Here's the sign-in link you asked for.</Text>
    <Actions primary={<Button href={url}>Sign in to Reintersect</Button>} spacing="block" />
    <MetaLine spacing="none">The link works for the next 5 minutes.</MetaLine>
  </EmailShell>
);
