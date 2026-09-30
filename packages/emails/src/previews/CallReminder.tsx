import { CallReminderEmail } from "#index";
import { CALL_REMINDER } from "./fixtures";
import { PREVIEW_ASSET_ORIGIN } from "./origin";

interface CallReminderPreviewProps {
  readonly assetOrigin: string;
}

export const CallReminderPreview = ({ assetOrigin }: CallReminderPreviewProps) => (
  <CallReminderEmail {...CALL_REMINDER} assetOrigin={assetOrigin} />
);

CallReminderPreview.PreviewProps = { assetOrigin: PREVIEW_ASSET_ORIGIN };

export default CallReminderPreview;
