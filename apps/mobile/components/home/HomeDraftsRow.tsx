import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { FileText } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";

export const HomeDraftsRow = () => {
  const router = useRouter();
  const [drafts] = useQuery(queries.postDrafts.mine());

  if (drafts.length === 0) return null;

  return (
    <View className="pt-3">
      <ListRow
        testID="homeDraftsRow"
        title={m.common_labels_drafts()}
        leading={<Icon icon={FileText} size={18} tone="secondary" />}
        trailing={
          <Text className="text-body text-muted-foreground tabular-nums">{drafts.length}</Text>
        }
        chevron
        onPress={() => router.push("/drafts")}
      />
    </View>
  );
};
