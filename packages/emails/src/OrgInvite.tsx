import type { EmailSender, EmailWorkspace } from "#types";
import { Actions, Button, Heading, MetaLine, Text, Workspace } from "#components";
import { EmailShell } from "#shell";

interface OrgInviteEmailProps {
  readonly url: string;
  readonly inviterName: string;
  readonly workspace: EmailWorkspace;
  readonly sender?: EmailSender;
  readonly assetOrigin: string;
}

export const createOrgInviteEmail = (props: OrgInviteEmailProps) => <OrgInviteEmail {...props} />;

export const OrgInviteEmail = ({
  url,
  inviterName,
  workspace,
  sender,
  assetOrigin,
}: OrgInviteEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    sender={sender}
    preview={`${inviterName} invited you to join ${workspace.name} on Reintersect.`}
    why={`You're getting this because ${inviterName} invited you to join ${workspace.name} on Reintersect.`}
  >
    <Heading>{`${inviterName} invited you to a workspace`}</Heading>
    <Workspace {...workspace} />
    <Text>
      {`Accept the invite to join ${workspace.name} on Reintersect. If you'd rather not, you can ignore this email.`}
    </Text>
    <Actions primary={<Button href={url}>Accept the invite</Button>} spacing="block" />
    <MetaLine spacing="none">This invite expires in 2 days.</MetaLine>
  </EmailShell>
);
