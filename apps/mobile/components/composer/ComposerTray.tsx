import type { ComposerAttachmentsProps } from "./ComposerAttachments";
import type { BeforePost } from "./useBeforePost";
import { View } from "react-native";
import { UploadFailedHint } from "@/components/uploads/UploadFailedHint";
import { BeforePostRow } from "./BeforePostRow";
import { ComposerAttachments } from "./ComposerAttachments";

export interface ComposerTrayProps {
  readonly beforePost: BeforePost;
  readonly onOpenBeforePost: () => void;
  readonly attachments: ComposerAttachmentsProps;
}

export const ComposerTray = ({ beforePost, onOpenBeforePost, attachments }: ComposerTrayProps) => {
  const attachmentCount =
    attachments.images.length + attachments.files.length + attachments.trailing.length;
  if (!beforePost.visible && attachmentCount === 0) return null;

  return (
    <View>
      {beforePost.visible ? (
        <BeforePostRow beforePost={beforePost} onPress={onOpenBeforePost} />
      ) : null}
      {attachmentCount > 0 ? <ComposerAttachments {...attachments} /> : null}
      <UploadFailedHint
        visible={[...attachments.images, ...attachments.files].some(
          ({ status }) => status === "error",
        )}
        className="px-3 pb-2"
      />
    </View>
  );
};
