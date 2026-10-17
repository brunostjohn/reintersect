import type { PhotoDrawerAttachments } from "@/components/dms/PhotoDrawer";
import type { NativeMenuItem } from "@/components/native/types";
import type { FileAttachmentsController } from "@/hooks/useFileAttachments";
import { m } from "@reintersect/copy/messages";
import { Plus } from "lucide-react-native";
import { View } from "react-native";
import { pickedPhotoSource, pickLibraryImages } from "@/components/chat/composer/attachmentSources";
import { PhotoDrawer } from "@/components/dms/PhotoDrawer";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { MAX_IMAGE_ATTACHMENTS } from "@/hooks/useImageAttachments";

const TRIGGER_CLASS = "size-8 items-center justify-center rounded-full border border-foreground/15";

interface AgentPromptAttachButtonProps {
  disabled: boolean;
  onPickPhotos: () => void;
  onPickFiles: () => void;
}

export const AgentPromptAttachButton = ({
  disabled,
  onPickPhotos,
  onPickFiles,
}: AgentPromptAttachButtonProps) => {
  const items: NativeMenuItem[] = [
    { icon: "image", label: m.mobile_files_choose_photo(), onPress: onPickPhotos },
    { icon: "file", label: m.mobile_files_choose_file(), onPress: onPickFiles },
  ];
  const trigger = (
    <View
      testID="agentPromptAttach"
      accessible
      accessibilityRole="button"
      accessibilityLabel={m.agents_attachment_menu_add_attachment()}
      accessibilityState={{ disabled }}
      className={disabled ? `${TRIGGER_CLASS} opacity-40` : TRIGGER_CLASS}
    >
      <Icon icon={Plus} size={18} tone="label" />
    </View>
  );

  if (disabled) return trigger;
  return <NativeDropdown items={items}>{trigger}</NativeDropdown>;
};

interface AgentPromptPhotosProps {
  open: boolean;
  files: FileAttachmentsController;
  onClose: () => void;
}

export const AgentPromptPhotos = ({ open, files, onClose }: AgentPromptPhotosProps) => {
  const target = {
    attachments: files.files,
    limit: files.files.length + MAX_IMAGE_ATTACHMENTS,
    addAssets: (assets) => files.addSources(assets.map(pickedPhotoSource)),
    pickImages: async () => files.addSources(await pickLibraryImages(MAX_IMAGE_ATTACHMENTS)),
  } satisfies PhotoDrawerAttachments;

  return <PhotoDrawer open={open} attachments={target} onClose={onClose} />;
};
