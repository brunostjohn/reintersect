import { CallMovedEmail } from "#index";
import { CALL_MOVED } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface CallMovedPreviewProps {
  readonly assetOrigin: string;
}

export const CallMovedPreview = ({ assetOrigin }: CallMovedPreviewProps) => (
  <CallMovedEmail {...CALL_MOVED} assetOrigin={assetOrigin} />
);

CallMovedPreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default CallMovedPreview;
