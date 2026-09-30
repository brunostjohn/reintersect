import { OrgInviteEmail } from "#index";
import { ORG_INVITE, WORKSPACE_LOGO_PATH } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface OrgInvitePreviewProps {
  readonly assetOrigin: string;
}

export const OrgInvitePreview = ({ assetOrigin }: OrgInvitePreviewProps) => (
  <OrgInviteEmail
    {...ORG_INVITE}
    workspace={{
      ...ORG_INVITE.workspace,
      logoUrl: new URL(WORKSPACE_LOGO_PATH, assetOrigin).toString(),
    }}
    assetOrigin={assetOrigin}
  />
);

OrgInvitePreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default OrgInvitePreview;
