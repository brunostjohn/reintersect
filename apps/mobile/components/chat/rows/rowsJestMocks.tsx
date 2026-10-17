/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Pressable, Text, View } from "react-native";

interface MockChildren {
  children?: ReactNode;
}

interface MockContentCardProps {
  title: string;
  subtitle?: string;
  onPress?: () => void;
}

interface MockReaction {
  emoji: string;
  actor: { memberId?: string };
}

interface MockReactionListProps {
  reactions: ReadonlyArray<MockReaction>;
  myMemberId: string;
  onToggle: (emoji: string, reacted: boolean) => void;
  onAdd?: () => void;
}

interface MockTrayProps {
  messageId: string;
}

interface MockTiptapProps {
  content: JSONContent;
}

const passthrough = <T,>(value: T) => value;

const textOf = (node: JSONContent): string =>
  node.type === "text" ? (node.text ?? "") : (node.content ?? []).map(textOf).join(" ");

export const reanimatedMock = () => ({
  __esModule: true,
  default: { View },
  cancelAnimation: () => undefined,
  Easing: { bezier: () => passthrough, inOut: () => passthrough, ease: passthrough },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (initial: number) => {
    const shared = { value: initial };

    return {
      get: () => shared.value,
      set: (next: number) => {
        shared.value = next;
      },
    };
  },
  withDelay: (_delay: number, value: unknown) => value,
  withSequence: (...values: ReadonlyArray<unknown>) => values.at(-1),
  withTiming: passthrough,
});

export const uiMock = () => ({
  EmojiText: Text,
  RemoteImage: View,
  SANS_FONT_FAMILY: "System",
  Text,
  cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
  hslWithAlpha: (colour: string) => colour,
});

export const tiptapNativeMock = () => ({
  ContentCard: ({ title, subtitle, onPress }: MockContentCardProps) => (
    <Pressable accessibilityRole="link" onPress={onPress} testID="contentCard">
      <Text>{title}</Text>
      {subtitle ? <Text>{subtitle}</Text> : null}
    </Pressable>
  ),
  TiptapContent: ({ content }: MockTiptapProps) => (
    <Text testID="chatBody">{textOf(content).trim()}</Text>
  ),
});

export const reactionListMock = () => ({
  ReactionList: ({ reactions, myMemberId, onToggle, onAdd }: MockReactionListProps) => (
    <View>
      {[...new Set(reactions.map(({ emoji }) => emoji))].map((emoji) => {
        const reacted = reactions.some(
          (reaction) => reaction.emoji === emoji && reaction.actor.memberId === myMemberId,
        );

        return (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            onPress={() => onToggle(emoji, reacted)}
          >
            <Text>{`${emoji} ${reactions.filter((reaction) => reaction.emoji === emoji).length}`}</Text>
          </Pressable>
        );
      })}
      {onAdd ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.common_actions_add_reaction()}
          onPress={onAdd}
        />
      ) : null}
    </View>
  ),
});

export const trayMock = () => ({
  AttachmentTray: ({ messageId }: MockTrayProps) => <Text testID="chatTray">{messageId}</Text>,
});

export const childrenMock = ({ children }: MockChildren) => <>{children}</>;

export const nothingMock = () => null;

export const OFFLINE_PRESENCE_MOCK = {
  presence: "offline",
  status: null,
  inMeeting: false,
  override: null,
};
