import MaskedView from "@react-native-masked-view/masked-view";
import { m } from "@reintersect/copy/messages";
import { EmojiText, Text } from "@reintersect/ui-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { useCompactTime } from "@/components/posts/compactTime";

const CARD_BODY_HEIGHT = 181;
const EXCERPT_FADE_HEIGHT = 64;
const EXCERPT_GAP = 12;
const EXCERPT_STYLE = { textAlign: "justify" } as const;
const MASK_STYLE = { flex: 1 } as const;
const OPAQUE = "#000";
const CLEAR = "transparent";

export interface DraftCardCircle {
  readonly emoji: string | null;
  readonly name: string;
}

export interface DraftCardProps {
  readonly id: string;
  readonly title: string;
  readonly excerpt: string;
  readonly circle: DraftCardCircle | undefined;
  readonly updatedAt: number;
  readonly onOpen: () => void;
  readonly onDelete: () => void;
}

const DraftCardBody = ({ title, excerpt, circle, updatedAt }: DraftCardProps) => {
  const edited = useCompactTime(updatedAt);
  const [heights, setHeights] = useState({ box: 0, text: 0 });
  const overflows = heights.box > 0 && heights.text + EXCERPT_GAP > heights.box;
  const fadeStart = heights.box > 0 ? Math.max(0, 1 - EXCERPT_FADE_HEIGHT / heights.box) : 0;

  return (
    <View style={{ height: CARD_BODY_HEIGHT }}>
      <Text
        numberOfLines={1}
        className="pr-8 font-semibold text-[19px] text-foreground leading-6 tracking-[-0.38px]"
      >
        {title}
      </Text>
      <View
        className="min-h-0 flex-1 overflow-hidden"
        onLayout={(event) => {
          const box = event.nativeEvent.layout.height;
          setHeights((current) => ({ ...current, box }));
        }}
      >
        <MaskedView
          style={MASK_STYLE}
          maskElement={
            <LinearGradient
              colors={[OPAQUE, OPAQUE, overflows ? CLEAR : OPAQUE]}
              locations={[0, fadeStart, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <Text
            className="mt-3 text-[11.5px] text-muted-foreground leading-[19.5px]"
            style={EXCERPT_STYLE}
            onLayout={(event) => {
              const text = event.nativeEvent.layout.height;
              setHeights((current) => ({ ...current, text }));
            }}
          >
            {excerpt}
          </Text>
        </MaskedView>
      </View>
      <View className="mt-4 flex-row items-center gap-2.5">
        {circle ? (
          <>
            <EmojiText size={13} className="-my-[1.5px]">
              {circle.emoji ?? "#"}
            </EmojiText>
            <Text numberOfLines={1} className="shrink text-muted-foreground text-xs">
              {circle.name}
            </Text>
          </>
        ) : (
          <Text className="text-muted-foreground/70 text-xs">
            {m.composer_drafts_card_no_circle()}
          </Text>
        )}
        <Text className="ml-auto text-muted-foreground/80 text-xs tabular-nums">{edited}</Text>
      </View>
    </View>
  );
};

export const DraftCard = (props: DraftCardProps) => (
  <NativeContextMenu
    title={props.title}
    items={[
      {
        destructive: true,
        label: m.composer_drafts_delete_draft(),
        onPress: props.onDelete,
        icon: "trash-2",
      },
    ]}
  >
    <Pressable
      testID={`draft-${props.id}`}
      accessibilityRole="button"
      accessibilityLabel={props.title}
      onPress={props.onOpen}
      className="rounded-xl border border-border/80 px-6 py-[22px] active:bg-accent"
      style={{ borderCurve: "continuous" }}
    >
      <DraftCardBody {...props} />
    </Pressable>
  </NativeContextMenu>
);
