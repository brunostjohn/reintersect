import type { EmailSender } from "#types";
import { Actions, Button, Heading, Text } from "#components";
import { EmailShell } from "#shell";

interface YoureInEmailProps {
  readonly url: string;
  readonly name?: string;
  readonly sender?: EmailSender;
  readonly assetOrigin: string;
}

const WHITESPACE = /\s+/u;

const greeting = (name: string | undefined) => {
  const firstName = name?.trim().split(WHITESPACE)[0];

  return firstName
    ? `Hi ${firstName}, your Reintersect access is ready.`
    : "Your Reintersect access is ready.";
};

export const createYoureInEmail = (props: YoureInEmailProps) => <YoureInEmail {...props} />;

export const YoureInEmail = ({ url, name, sender, assetOrigin }: YoureInEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    sender={sender}
    preview="Your Reintersect access is ready. You can now create your workspace."
    why="You're getting this because this email address now has access to Reintersect. If you weren't expecting it, you can ignore this email."
  >
    <Heading>You're in</Heading>
    <Text>{greeting(name)}</Text>
    <Text>
      You can now create a workspace for your team. Sign in with this email address to get started.
    </Text>
    <Actions primary={<Button href={url}>Create your workspace</Button>} spacing="none" />
  </EmailShell>
);
