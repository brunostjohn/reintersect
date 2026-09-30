import { CallRecapEmail } from "#index";
import { CALL_RECAP } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface CallRecapPreviewProps {
  readonly assetOrigin: string;
}

export const CallRecapPreview = ({ assetOrigin }: CallRecapPreviewProps) => (
  <CallRecapEmail {...CALL_RECAP} assetOrigin={assetOrigin} />
);

CallRecapPreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default CallRecapPreview;
