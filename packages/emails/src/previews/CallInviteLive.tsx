import { CallInviteEmail } from "#index";
import { CALL_INVITE_LIVE } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface CallInviteLivePreviewProps {
  readonly assetOrigin: string;
}

export const CallInviteLivePreview = ({ assetOrigin }: CallInviteLivePreviewProps) => (
  <CallInviteEmail {...CALL_INVITE_LIVE} assetOrigin={assetOrigin} />
);

CallInviteLivePreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default CallInviteLivePreview;
