import { LoginCodeEmail } from "#index";
import { LOGIN_CODE } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface LoginCodePreviewProps {
  readonly assetOrigin: string;
}

export const LoginCodePreview = ({ assetOrigin }: LoginCodePreviewProps) => (
  <LoginCodeEmail {...LOGIN_CODE} assetOrigin={assetOrigin} />
);

LoginCodePreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default LoginCodePreview;
