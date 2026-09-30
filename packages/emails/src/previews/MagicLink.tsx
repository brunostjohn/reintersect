import { MagicLinkEmail } from "#index";
import { MAGIC_LINK } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface MagicLinkPreviewProps {
  readonly assetOrigin: string;
}

export const MagicLinkPreview = ({ assetOrigin }: MagicLinkPreviewProps) => (
  <MagicLinkEmail {...MAGIC_LINK} assetOrigin={assetOrigin} />
);

MagicLinkPreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default MagicLinkPreview;
