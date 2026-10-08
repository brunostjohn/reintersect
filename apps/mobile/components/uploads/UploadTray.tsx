import type { FileAttachment } from "@/hooks/useFileAttachments";
import type { ImageAttachment } from "@/hooks/useImageAttachments";
import { View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { AttachmentStrip } from "@/components/uploads/AttachmentStrip";
import { FileAttachmentStrip } from "@/components/uploads/FileAttachmentStrip";
import { UploadFailedHint } from "@/components/uploads/UploadFailedHint";

const TRAY_RADIUS = 20;
const TRAY_STYLE = { marginBottom: 8 };

export interface UploadTrayImages {
  attachments: ImageAttachment[];
  failed: boolean;
  removeAttachment: (localId: string) => void;
  retryAttachment: (localId: string) => void;
}

export interface UploadTrayFiles {
  files: FileAttachment[];
  failed: boolean;
  removeFile: (localId: string) => void;
  retryFile: (localId: string) => void;
}

export interface UploadTrayProps {
  images: UploadTrayImages;
  files: UploadTrayFiles;
  disabled?: boolean;
  inline?: boolean;
}

export const UploadTray = ({ images, files, disabled, inline = false }: UploadTrayProps) => {
  if (images.attachments.length === 0 && files.files.length === 0) return null;

  const strips = (
    <>
      <AttachmentStrip
        attachments={images.attachments}
        onRemove={images.removeAttachment}
        onRetry={images.retryAttachment}
        disabled={disabled}
      />
      <FileAttachmentStrip
        files={files.files}
        onRemove={files.removeFile}
        onRetry={files.retryFile}
        disabled={disabled}
      />
      <UploadFailedHint visible={images.failed || files.failed} className="px-1 pb-2" />
    </>
  );

  if (inline) return <View className="px-2 pt-1">{strips}</View>;

  return (
    <GlassSurface radius={TRAY_RADIUS} className="px-2" style={TRAY_STYLE}>
      {strips}
    </GlassSurface>
  );
};
