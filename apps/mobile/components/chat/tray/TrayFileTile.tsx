import type { MessageAttachmentView } from "@/components/chat/model/types";
import type { AssetHeaders } from "./trayImageSource";
import type { TrayFileItem } from "./traySplit";
import { m } from "@reintersect/copy/messages";
import { hasRenderedPages } from "@reintersect/effect/imageVariants";
import { filePreviewKind } from "@reintersect/effect/types/filePreviewKind";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { captureMobileEvent } from "@/lib/analytics";
import { TrayFileCard } from "./TrayFileCard";
import { trayThumbnail } from "./trayImageSource";
import { docExcerpt } from "./trayLayout";

const FADE_IN = { duration: 200, timing: "ease-out" } as const;

interface DocumentExcerptProps {
  excerpt: string;
}

const DocumentExcerpt = ({ excerpt }: DocumentExcerptProps) => {
  const lines = docExcerpt(excerpt);

  return (
    <View className="flex-1 overflow-hidden bg-background p-2">
      <Text numberOfLines={4} className="text-[11px] text-foreground/80 leading-[15px]">
        {lines.truncated
          ? m.circle_chat_stream_document_excerpt_truncated({ excerpt: lines.text })
          : lines.text}
      </Text>
    </View>
  );
};

interface PagePreviewProps {
  view: MessageAttachmentView;
  messageId: string;
  assetHeaders: AssetHeaders;
}

const PagePreview = ({ view, messageId, assetHeaders }: PagePreviewProps) => {
  const source = trayThumbnail(view, assetHeaders);
  const [failedUri, setFailedUri] = useState<string | null>(null);

  if (source === undefined || source.uri === failedUri) return null;

  return (
    <RemoteImage
      source={source}
      placeholder={view.blurhash ? { blurhash: view.blurhash } : undefined}
      alt={view.fileName}
      recyclingKey={`${messageId}:${view.fileUploadId}`}
      contentFit="cover"
      contentPosition="top"
      transition={FADE_IN}
      onError={() => setFailedUri(source.uri)}
      style={StyleSheet.absoluteFill}
    />
  );
};

export interface TrayFileTileProps {
  tile: TrayFileItem;
  messageId: string;
  assetHeaders: AssetHeaders;
}

export const TrayFileTile = ({ tile, messageId, assetHeaders }: TrayFileTileProps) => {
  const router = useRouter();
  const { view } = tile;
  const open = () => {
    captureMobileEvent("file_preview_opened", {
      kind: filePreviewKind(view),
      source: "circle_chat",
      trigger: "click",
    });
    router.push({
      pathname: "/file/[id]",
      params: { id: view.fileUploadId, size: String(view.fileSize) },
    });
  };

  if (tile.kind === "doc") {
    const title = view.fileName.trim() || m.circle_chat_stream_document_untitled();

    return (
      <TrayFileCard
        view={view}
        title={title}
        label={m.circle_chat_stream_document_open({ fileName: title })}
        preview={tile.excerpt === null ? undefined : <DocumentExcerpt excerpt={tile.excerpt} />}
        onPress={open}
      />
    );
  }

  return (
    <TrayFileCard
      view={view}
      title={view.fileName}
      label={m.ui_file_preview_open_file({ fileName: view.fileName })}
      preview={
        tile.kind === "preview" && hasRenderedPages(filePreviewKind(view)) ? (
          <PagePreview view={view} messageId={messageId} assetHeaders={assetHeaders} />
        ) : undefined
      }
      onPress={open}
    />
  );
};
