import { YoureInEmail } from "#index";
import { YOURE_IN } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface YoureInPreviewProps {
  readonly assetOrigin: string;
}

export const YoureInPreview = ({ assetOrigin }: YoureInPreviewProps) => (
  <YoureInEmail {...YOURE_IN} assetOrigin={assetOrigin} />
);

YoureInPreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default YoureInPreview;
