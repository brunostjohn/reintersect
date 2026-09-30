import { Actions, Button, Heading, Text } from "#components";
import { EmailShell } from "#shell";

interface NewOrgAdminEmailProps {
  readonly url: string;
  readonly workspaceName: string;
  readonly assetOrigin: string;
}

export const createNewOrgAdminEmail = (props: NewOrgAdminEmailProps) => (
  <NewOrgAdminEmail {...props} />
);

export const NewOrgAdminEmail = ({ url, workspaceName, assetOrigin }: NewOrgAdminEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    preview={`You're now an admin of ${workspaceName} on Reintersect.`}
    why={`You're getting this because you were made an admin of ${workspaceName} on Reintersect. If you weren't expecting it, you can ignore this email.`}
  >
    <Heading>{`You're now an admin of ${workspaceName}`}</Heading>
    <Text>{`You can now manage members, billing and settings for ${workspaceName}.`}</Text>
    <Actions primary={<Button href={url}>{`Open ${workspaceName}`}</Button>} spacing="none" />
  </EmailShell>
);
