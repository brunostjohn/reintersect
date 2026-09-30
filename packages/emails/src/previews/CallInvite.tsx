import { CallInviteEmail } from "#index";
import { CALL_INVITE } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface CallInvitePreviewProps {
  readonly assetOrigin: string;
}

export const CallInvitePreview = ({ assetOrigin }: CallInvitePreviewProps) => (
  <CallInviteEmail {...CALL_INVITE} assetOrigin={assetOrigin} />
);

CallInvitePreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default CallInvitePreview;
