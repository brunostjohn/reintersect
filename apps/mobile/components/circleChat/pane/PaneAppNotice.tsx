import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { Button, Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { ArrowRight } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { isInCircle, usePost } from "@/components/posts/postContext";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export const PaneAppNotice = () => {
  const { post } = usePost();
  const zero = useZero();
  const [promoting, setPromoting] = useState(false);

  if (isInCircle(post)) return null;

  const promote = () => {
    if (promoting) return;

    setPromoting(true);
    const createdAt = Date.now();
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.post.promote({
          postId: post.id,
          eventId: createUlid(createdAt),
          createdAt,
          subscriberId: createId(),
        }),
      ),
    );

    void outcome.applied.then(() => setPromoting(false));
    void outcome.confirmed.then((confirmed) => {
      if (!confirmed) showToast({ kind: "error", title: m.circles_apps_discuss_failed() });
    });
  };

  return (
    <View className="mt-2 flex-row items-center gap-3" testID="paneAppNotice">
      <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-5">
        {m.circles_apps_notice({
          name: post.appStream?.name ?? m.circles_apps_notice_fallback_name(),
        })}
      </Text>
      <Button
        variant="outline"
        size="sm"
        disabled={promoting}
        accessibilityHint={m.circles_apps_discuss_tooltip()}
        onPress={promote}
      >
        <Icon icon={ArrowRight} size={16} tone="label" />
        <Text>{m.circles_apps_discuss_action()}</Text>
      </Button>
    </View>
  );
};
