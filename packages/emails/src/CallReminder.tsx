import type { EmailSender, EmailWorkspace } from "#types";
import { Actions, Button, Heading, MetaLine, Workspace } from "#components";
import { guestCallTitle } from "#guestCall";
import { EmailShell } from "#shell";

interface CallReminderEmailProps {
  readonly url: string;
  readonly callTitle?: string;
  readonly workspace: EmailWorkspace;
  readonly startsAtLabel: string;
  readonly sender?: EmailSender;
  readonly assetOrigin: string;
}

export const createCallReminderEmail = (props: CallReminderEmailProps) => (
  <CallReminderEmail {...props} />
);

export const CallReminderEmail = ({
  url,
  callTitle,
  workspace,
  startsAtLabel,
  sender,
  assetOrigin,
}: CallReminderEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    sender={sender}
    preview={`Your call with ${workspace.name} starts in 10 minutes.`}
    why="You're getting this because you were invited to this call on Reintersect."
  >
    <Heading>Your call starts in 10 minutes</Heading>
    <Heading level={2} spacing="tight">
      {guestCallTitle(callTitle, workspace)}
    </Heading>
    <MetaLine>{startsAtLabel}</MetaLine>
    <Workspace {...workspace} size="meta" spacing="section" />
    <Actions primary={<Button href={url}>Join the call</Button>} spacing="block" />
    <MetaLine spacing="none">You don't need an account to join.</MetaLine>
  </EmailShell>
);
