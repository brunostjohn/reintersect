import { NewOrgAdminEmail } from "#index";
import { NEW_ORG_ADMIN } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface NewOrgAdminPreviewProps {
  readonly assetOrigin: string;
}

export const NewOrgAdminPreview = ({ assetOrigin }: NewOrgAdminPreviewProps) => (
  <NewOrgAdminEmail {...NEW_ORG_ADMIN} assetOrigin={assetOrigin} />
);

NewOrgAdminPreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default NewOrgAdminPreview;
