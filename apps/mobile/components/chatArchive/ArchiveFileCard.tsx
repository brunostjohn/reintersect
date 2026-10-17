import type { ArchiveFile } from "./types";
import { m } from "@reintersect/copy/messages";
import { ATTACHMENT_IMAGE_WIDTHS } from "@reintersect/effect/imageVariants";
import { ContentCard, resolveImageSource } from "@reintersect/tiptap/react-native";
import { RemoteImage } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ExternalLink, File } from "lucide-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { API_URL } from "@/lib/constants";
import { imageVariantWidth } from "@/lib/imageSizing";
import { useArchive } from "./archiveContext";

const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * 1024;
const IMAGE_WIDTH = 240;
const IMAGE_HEIGHT = 180;

const SIZE_FORMAT = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

const formatSize = (bytes: number) => {
  if (bytes < KILOBYTE) return m.chat_archive_file_size_bytes({ size: bytes });
  if (bytes < MEGABYTE) {
    return m.chat_archive_file_size_kb({ size: SIZE_FORMAT.format(bytes / KILOBYTE) });
  }

  return m.chat_archive_file_size_mb({ size: SIZE_FORMAT.format(bytes / MEGABYTE) });
};

interface HostedImageProps {
  file: ArchiveFile;
  fileUploadId: string;
  onPress: () => void;
}

const HostedImage = ({ file, fileUploadId, onPress }: HostedImageProps) => {
  const assetHeaders = useAuthHeaders();
  const source = resolveImageSource({
    src: fileUploadId,
    title: file.name,
    width: imageVariantWidth({ layoutWidth: IMAGE_WIDTH, widths: ATTACHMENT_IMAGE_WIDTHS }),
    assetBaseUrl: API_URL,
    assetHeaders,
  });

  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={file.name}
      onPress={onPress}
      className="mt-1.5 self-start overflow-hidden rounded-xl bg-muted active:opacity-80"
      style={{
        borderCurve: "continuous",
        height: IMAGE_HEIGHT,
        maxWidth: "100%",
        width: IMAGE_WIDTH,
      }}
    >
      <RemoteImage
        source={source}
        alt={file.name}
        recyclingKey={fileUploadId}
        contentFit="cover"
        transition={150}
        style={{ flex: 1 }}
      />
    </Pressable>
  );
};

export interface ArchiveFileCardProps {
  file: ArchiveFile;
}

export const ArchiveFileCard = ({ file }: ArchiveFileCardProps) => {
  const router = useRouter();
  const { provider } = useArchive();
  const size = formatSize(file.sizeBytes);
  const { fileUploadId, permalink } = file;
  const leading = <Icon icon={File} size={22} />;

  if (fileUploadId !== null) {
    const openFile = () => router.push({ pathname: "/file/[id]", params: { id: fileUploadId } });

    return file.mimetype.startsWith("image/") ? (
      <HostedImage file={file} fileUploadId={fileUploadId} onPress={openFile} />
    ) : (
      <ContentCard title={file.name} subtitle={size} leading={leading} onPress={openFile} />
    );
  }

  if (permalink === null) {
    return (
      <ContentCard
        title={file.name}
        subtitle={m.chat_archive_file_detail_unavailable({ size, provider })}
        leading={leading}
      />
    );
  }

  return (
    <ContentCard
      title={file.name}
      subtitle={m.chat_archive_file_detail_open({ size, provider })}
      leading={leading}
      accessibilityRole="link"
      trailing={<Icon icon={ExternalLink} size={14} tone="tertiary" />}
      onPress={() => void WebBrowser.openBrowserAsync(permalink).catch(captureException)}
    />
  );
};
