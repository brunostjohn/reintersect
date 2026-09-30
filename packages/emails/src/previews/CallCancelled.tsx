import { CallCancelledEmail } from "#index";
import { CALL_CANCELLED } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface CallCancelledPreviewProps {
  readonly assetOrigin: string;
}

export const CallCancelledPreview = ({ assetOrigin }: CallCancelledPreviewProps) => (
  <CallCancelledEmail {...CALL_CANCELLED} assetOrigin={assetOrigin} />
);

CallCancelledPreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default CallCancelledPreview;
