import type { FileAttachment } from "@/hooks/useFileAttachments";
import type { ImageAttachment } from "@/hooks/useImageAttachments";
import { View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { Presence } from "@/components/native/Presence";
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

interface UploadTrayContent {
  readonly images: UploadTrayImages;
  readonly files: UploadTrayFiles;
}

export const UploadTray = ({ images, files, disabled, inline = false }: UploadTrayProps) => {
  const empty = images.attachments.length === 0 && files.files.length === 0;
  const content: UploadTrayContent | null = empty ? null : { images, files };

  const strips = (shown: UploadTrayContent) => (
    <>
      <AttachmentStrip
        attachments={shown.images.attachments}
        onRemove={shown.images.removeAttachment}
        onRetry={shown.images.retryAttachment}
        disabled={disabled}
      />
      <FileAttachmentStrip
        files={shown.files.files}
        onRemove={shown.files.removeFile}
        onRetry={shown.files.retryFile}
        disabled={disabled}
      />
      <UploadFailedHint visible={shown.images.failed || shown.files.failed} className="px-1 pb-2" />
    </>
  );

  if (inline) {
    return (
      <Presence value={content}>
        {(shown) => <View className="px-2 pt-1">{strips(shown)}</View>}
      </Presence>
    );
  }

  return (
    <Presence value={content} variant="glass">
      {(shown) => (
        <GlassSurface radius={TRAY_RADIUS} className="px-2" style={TRAY_STYLE}>
          {strips(shown)}
        </GlassSurface>
      )}
    </Presence>
  );
};
