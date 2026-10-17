import type { ReactNode } from "react";
import type { MessageAttachmentView } from "@/components/chat/model/types";
import type { AssetHeaders } from "./trayImageSource";
import type { videoFrame } from "./trayLayout";
import { RemoteImage } from "@reintersect/ui-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { trayThumbnail } from "./trayImageSource";

const FADE_IN = { duration: 200, timing: "ease-out" } as const;

export interface TrayVideoFrameProps {
  frame: ReturnType<typeof videoFrame>;
  children: ReactNode;
}

export const TrayVideoFrame = ({ frame, children }: TrayVideoFrameProps) => (
  <View
    className="w-full overflow-hidden rounded-xl border border-border/70 bg-muted"
    style={{ aspectRatio: frame.aspectRatio, borderCurve: "continuous", maxWidth: frame.maxWidth }}
  >
    {children}
  </View>
);

export interface TrayVideoPosterProps {
  view: MessageAttachmentView;
  messageId: string;
  assetHeaders: AssetHeaders;
  title: string;
}

export const TrayVideoPoster = ({ view, messageId, assetHeaders, title }: TrayVideoPosterProps) => {
  const poster = trayThumbnail(view, assetHeaders);
  const [failedUri, setFailedUri] = useState<string | null>(null);

  if (poster === undefined || poster.uri === failedUri) return null;

  return (
    <RemoteImage
      source={poster}
      placeholder={view.blurhash ? { blurhash: view.blurhash } : undefined}
      alt={title}
      recyclingKey={`${messageId}:${view.fileUploadId}`}
      contentFit="cover"
      transition={FADE_IN}
      onError={() => setFailedUri(poster.uri)}
      style={StyleSheet.absoluteFill}
    />
  );
};
