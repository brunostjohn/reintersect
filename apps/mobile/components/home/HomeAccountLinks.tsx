import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { ListChecks } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { useMe } from "@/hooks/useMe";
import { haptics } from "@/lib/haptics";
import { runMutation } from "@/lib/runMutation";

export const HomeAccountLinks = () => {
  const zero = useZero();
  const { me } = useMe();

  if (me?.setupChecklistDismissedAt == null) return null;

  return (
    <View testID="homeAccountLinks" className="pt-5">
      <ListRow
        testID="homeShowSetupRow"
        title={m.sidebar_account_show_setup()}
        leading={<Icon icon={ListChecks} tone="secondary" />}
        onPress={() => {
          haptics.tap();
          runMutation(zero.mutate(mutators.member.restoreSetupChecklist({})));
        }}
      />
    </View>
  );
};
