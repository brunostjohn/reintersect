import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useGlobalSearchParams, useRouter } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { SquarePen } from "lucide-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";
import { WordFitText } from "@/components/WordFitText";

export const CircleComposeAccessory = () => {
  const router = useRouter();
  const { slug } = useGlobalSearchParams<{ slug?: string }>();
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const [circle] = useQuery(!!slug && queries.circles.thisCircle({ circleSlug: slug }));
  const generic = m.mobile_components_circlecomposeaccessory_start_a_conversation();
  const placeholder = circle?.name
    ? m.mobile_start_conversation_in_circle({ name: circle.name })
    : generic;

  const openComposer = () => {
    if (!slug) return;
    router.push({ params: { circleSlug: slug }, pathname: "/composer" });
  };

  if (placement === "inline") {
    return (
      <Pressable
        testID="circleComposeButton"
        onPress={openComposer}
        className="size-full items-center justify-center active:opacity-60"
        accessibilityRole="button"
        accessibilityLabel={m.common_labels_new_conversation()}
      >
        <Icon icon={SquarePen} size={20} tone="label" />
      </Pressable>
    );
  }

  return (
    <Pressable
      testID="circleComposeButton"
      onPress={openComposer}
      className="size-full flex-row items-center gap-2.5 px-5 active:opacity-60"
      accessibilityRole="button"
      accessibilityLabel={m.common_labels_new_conversation()}
    >
      <Icon icon={SquarePen} size={18} tone="secondary" />
      <WordFitText
        text={placeholder}
        fallback={generic}
        numberOfLines={1}
        containerClassName="min-w-0 shrink"
        className="text-body text-muted-foreground"
      />
    </Pressable>
  );
};
