import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Lock } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

export interface BlockLockLineProps {
  readonly onReopen?: () => void;
}

export const BlockLockLine = ({ onReopen }: BlockLockLineProps) => (
  <View
    testID="integrationBlockLock"
    className="mt-1.5 min-h-6 min-w-0 flex-row items-center gap-1.5 px-4"
  >
    <Icon icon={Lock} size={14} tone="secondary" />
    <Text className="text-[12.5px] text-muted-foreground leading-5">
      {m.common_labels_state_closed()}
    </Text>
    {onReopen ? (
      <>
        <Text
          className="text-[12.5px] text-muted-foreground leading-5"
          importantForAccessibility="no"
          accessibilityElementsHidden
        >
          ·
        </Text>
        <Pressable
          testID="integrationBlockReopen"
          accessibilityRole="button"
          className="-mx-1 h-9 justify-center rounded-md px-1 active:opacity-70"
          onPress={onReopen}
        >
          <Text className="font-medium text-[12.5px] text-foreground/80 leading-5">
            {m.integration_blocks_reopen()}
          </Text>
        </Pressable>
      </>
    ) : null}
  </View>
);
