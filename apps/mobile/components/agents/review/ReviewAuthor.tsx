import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { UserAvatar } from "@/components/AvatarWrapper";

export const ReviewAuthor = ({ location }: { readonly location: string }) => (
  <View className="flex-row items-center gap-2">
    <UserAvatar className="size-6" />
    <Text className="font-medium text-footnote text-foreground">
      {m.agents_review_comment_author()}
    </Text>
    <Text className="ml-auto shrink text-right text-caption1 text-muted-foreground">
      {location}
    </Text>
  </View>
);
