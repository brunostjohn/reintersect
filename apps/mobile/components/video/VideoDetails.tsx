import type { VideoUploader } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { useTimestamp } from "@/hooks/useTimestamp";
import { memberFullName } from "@/lib/people";

const UploaderRow = ({ memberId, createdAt }: VideoUploader) => {
  const [person] = useQuery(queries.people.person({ memberId }));
  const uploadedAt = useTimestamp(createdAt);

  return (
    <View className="flex-row items-center gap-2.5">
      <AvatarWrapper memberId={memberId} className="size-8" />
      <View className="min-w-0 flex-1">
        <Text className="font-semibold text-subhead" numberOfLines={1}>
          {memberFullName(person?.user)}
        </Text>
        <Text className="text-footnote text-muted-foreground" numberOfLines={1}>
          {uploadedAt}
        </Text>
      </View>
    </View>
  );
};

export interface VideoDetailsProps {
  title: string;
  uploader: VideoUploader | null;
}

export const VideoDetails = ({ title, uploader }: VideoDetailsProps) => (
  <View className="gap-3 px-4 pt-4">
    <Text accessibilityRole="header" className="font-semibold text-title3" numberOfLines={3}>
      {title}
    </Text>
    {uploader === null ? null : (
      <UploaderRow memberId={uploader.memberId} createdAt={uploader.createdAt} />
    )}
  </View>
);
