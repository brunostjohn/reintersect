import type { AvatarStackAttrs, Person } from "@reintersect/tiptap/isomorphic/blockUi";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { avatarStackView } from "@reintersect/tiptap/isomorphic/blockUiView";
import { useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { ListRow } from "@/components/native/ListRow";
import { NativeSheet } from "@/components/native/NativeSheet";
import { PersonAvatar } from "./inline";

const RING_CLASS = "rounded-full border-2 border-background";

const SHEET_ROW_ESTIMATE = 52;

const SHEET_PADDING = { paddingTop: 8, paddingBottom: 40 };

const personKey = (_: Person, index: number) => `${index}`;

const usePersonPress = () => {
  const { onPressMention } = useTiptapContentOptions();
  const openLink = useBlockOpenLink();

  return ({ memberId, href, name }: Person) => {
    if (memberId !== undefined && onPressMention) {
      return () => onPressMention({ id: memberId, itemType: "person", text: name });
    }

    return href === undefined ? undefined : () => openLink(href);
  };
};

interface PeopleSheetProps {
  readonly title: string;
  readonly people: ReadonlyArray<Person>;
  readonly onClose: () => void;
}

const PeopleSheet = ({ title, people, onClose }: PeopleSheetProps) => {
  const pressOf = usePersonPress();

  return (
    <NativeSheet
      visible
      title={title}
      onClose={onClose}
      cancel={{ label: m.common_actions_close(), onPress: onClose }}
    >
      <LegendList
        data={people}
        keyExtractor={personKey}
        estimatedItemSize={SHEET_ROW_ESTIMATE}
        recycleItems
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={SHEET_PADDING}
        renderItem={({ item }) => {
          const press = pressOf(item);

          return (
            <ListRow
              testID="avatarStackPerson"
              title={item.name}
              titleLines={2}
              leading={<PersonAvatar person={item} className="size-7" />}
              chevron={press !== undefined}
              onPress={
                press === undefined
                  ? undefined
                  : () => {
                      onClose();
                      press();
                    }
              }
            />
          );
        }}
      />
    </NativeSheet>
  );
};

export interface AvatarStackProps {
  readonly attrs: Pick<AvatarStackAttrs, "label" | "people">;
}

export const AvatarStack = ({ attrs }: AvatarStackProps) => {
  const [open, setOpen] = useState(false);
  const { visible, hidden } = avatarStackView(attrs.people);
  const groupLabel = attrs.label ?? m.common_labels_people();

  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <View className="shrink-0 flex-row items-center">
        <View
          accessible
          accessibilityLabel={Array.join(
            [groupLabel, ...Array.map(visible, ({ name }) => name)],
            ", ",
          )}
          className="flex-row items-center"
        >
          {visible.map((person, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: people carry no stable key and names repeat
            <View key={index} className={cn(RING_CLASS, index > 0 && "-ml-2.5")}>
              <PersonAvatar person={person} className="size-6" />
            </View>
          ))}
        </View>
        {hidden.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.integration_blocks_data_avatar_stack_show_all({
              count: hidden.length,
            })}
            hitSlop={8}
            onPress={() => setOpen(true)}
            className={cn(
              RING_CLASS,
              "-ml-2.5 h-7 min-w-7 items-center justify-center bg-muted px-1 active:opacity-70",
            )}
          >
            <Text className="font-medium text-[11px] text-foreground/80 leading-none tabular-nums">
              {m.integration_blocks_data_avatar_stack_more({ count: hidden.length })}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {attrs.label === undefined ? null : (
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          className="min-w-0 shrink"
        >
          <BlockLabel labelRole="meta" text={attrs.label} className={BLOCK_UI_TYPE.meta} />
        </View>
      )}
      {open ? (
        <PeopleSheet title={groupLabel} people={attrs.people} onClose={() => setOpen(false)} />
      ) : null}
    </View>
  );
};
