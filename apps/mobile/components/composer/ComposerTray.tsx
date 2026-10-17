import type { ComposerAttachmentsProps } from "./ComposerAttachments";
import type { BeforePost } from "./useBeforePost";
import { useState } from "react";
import { View } from "react-native";
import { Presence } from "@/components/native/Presence";
import { UploadFailedHint } from "@/components/uploads/UploadFailedHint";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { BeforePostRow } from "./BeforePostRow";
import { ComposerAttachments } from "./ComposerAttachments";

const BEFORE_POST_LINGER_MS = 800;

export interface ComposerTrayProps {
  readonly beforePost: BeforePost;
  readonly onOpenBeforePost: () => void;
  readonly attachments: ComposerAttachmentsProps;
}

export const ComposerTray = ({ beforePost, onOpenBeforePost, attachments }: ComposerTrayProps) => {
  const [lastShown, setLastShown] = useState(beforePost);
  const lingering = useDebouncedValue(beforePost.visible, BEFORE_POST_LINGER_MS);
  const attachmentCount =
    attachments.images.length + attachments.files.length + attachments.trailing.length;

  if (beforePost.visible && beforePost !== lastShown) setLastShown(beforePost);

  const lingeringBeforePost = lingering ? lastShown : null;
  const shownBeforePost = beforePost.visible ? beforePost : lingeringBeforePost;

  return (
    <View>
      <Presence value={shownBeforePost}>
        {(shown) => <BeforePostRow beforePost={shown} onPress={onOpenBeforePost} />}
      </Presence>
      <Presence value={attachmentCount > 0 ? attachments : null}>
        {(shown) => <ComposerAttachments {...shown} />}
      </Presence>
      <UploadFailedHint
        visible={[...attachments.images, ...attachments.files].some(
          ({ status }) => status === "error",
        )}
        className="px-3 pb-2"
      />
    </View>
  );
};
