import { m } from "@reintersect/copy/messages";
import { ATTACHMENT_IMAGE_WIDTHS } from "@reintersect/effect/imageVariants";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { FileIcon, Video } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { API_URL } from "@/lib/constants";
import { imageVariantWidth } from "@/lib/imageSizing";

interface AgentAttachment {
  position: number;
  fileUpload?: { id: string; fileName: string; mimeType: string } | null;
}

interface AgentMessageAttachmentsProps {
  attachments: readonly AgentAttachment[];
}

export const AgentMessageAttachments = ({ attachments }: AgentMessageAttachmentsProps) => {
  const router = useRouter();
  const headers = useAuthHeaders();
  const files = [...attachments]
    .sort((left, right) => left.position - right.position)
    .flatMap((attachment) => (attachment.fileUpload ? [attachment.fileUpload] : []));

  if (files.length === 0) return null;

  return (
    <View className="mt-1 gap-1.5">
      {files.map((file) => {
        const isImage = file.mimeType.startsWith("image/");
        const isVideo = file.mimeType.startsWith("video/");
        const destination = isVideo ? "/video/[id]" : "/file/[id]";
        return (
          <Pressable
            key={file.id}
            accessibilityRole="button"
            accessibilityLabel={file.fileName || m.common_labels_file()}
            onPress={() => router.push({ pathname: destination, params: { id: file.id } })}
            className="min-h-11 flex-row items-center gap-3 overflow-hidden rounded-2xl bg-muted p-2 active:opacity-70"
          >
            {isImage ? (
              <RemoteImage
                source={{
                  uri: `${API_URL}/asset/image/${encodeURIComponent(file.id)}?w=${imageVariantWidth({ layoutWidth: 48, widths: ATTACHMENT_IMAGE_WIDTHS })}&f=webp`,
                  headers,
                }}
                alt={file.fileName}
                contentFit="cover"
                className="size-12 rounded-xl"
              />
            ) : (
              <View className="size-12 items-center justify-center rounded-xl bg-background">
                <Icon icon={isVideo ? Video : FileIcon} size={20} />
              </View>
            )}
            <Text className="min-w-0 flex-1 text-subhead" numberOfLines={2}>
              {file.fileName || m.common_labels_file()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};
