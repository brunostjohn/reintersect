import { OrgInviteEmail } from "#index";
import { ORG_INVITE_WITHOUT_LOGO } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface OrgInviteWithoutLogoPreviewProps {
  readonly assetOrigin: string;
}

export const OrgInviteWithoutLogoPreview = ({ assetOrigin }: OrgInviteWithoutLogoPreviewProps) => (
  <OrgInviteEmail {...ORG_INVITE_WITHOUT_LOGO} assetOrigin={assetOrigin} />
);

OrgInviteWithoutLogoPreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default OrgInviteWithoutLogoPreview;
