import type { EmailCallNoun, EmailSender, EmailWorkspace } from "#types";
import { Actions, Button, Heading, MetaLine, Workspace } from "#components";
import { guestCallTitle } from "#guestCall";
import { EmailShell } from "#shell";

interface CallReminderEmailProps {
  readonly url: string;
  readonly callTitle?: string;
  readonly workspace: EmailWorkspace;
  readonly startsAtLabel: string;
  readonly sender?: EmailSender;
  readonly noun: EmailCallNoun;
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
  noun,
  assetOrigin,
}: CallReminderEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    sender={sender}
    preview={`Your ${noun} with ${workspace.name} starts in 10 minutes.`}
    why={`You're getting this because you were invited to this ${noun} on Reintersect.`}
  >
    <Heading>{`Your ${noun} starts in 10 minutes`}</Heading>
    <Heading level={2} spacing="tight">
      {guestCallTitle({ callTitle, workspaceName: workspace.name, noun })}
    </Heading>
    <MetaLine>{startsAtLabel}</MetaLine>
    <Workspace {...workspace} size="meta" spacing="section" />
    <Actions primary={<Button href={url}>{`Join the ${noun}`}</Button>} spacing="block" />
    <MetaLine spacing="none">You don't need an account to join.</MetaLine>
  </EmailShell>
);
