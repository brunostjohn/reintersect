import type { HomeCircleRef, HomeLine } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { FaceStack } from "@/components/chat/rows/FaceStack";
import { useCircleCard } from "@/components/circleCard/CircleCardProvider";
import { circleCardPrefetchJob } from "@/components/circleCard/circleCardPrefetch";
import { useHomeIntent } from "@/components/home/HomeListProvider";
import { Icon } from "@/components/native/Icon";
import { animateListChange } from "@/lib/animateListChange";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";
import { HomeLineSources, homeLineSourcesPrefetchJob } from "./HomeLineSources";
import { HomeSubjectGlyph } from "./HomeSubjectGlyph";
import { homeHrefPrefetchJob } from "./homeLinePrefetch";
import { homeLineFaces } from "./homeLines";
import { useOpenHomeHref } from "./homeNavigation";

const faceKey = (memberId: string) => memberId;

const renderFace = (memberId: string) => (
  <AvatarWrapper memberId={memberId} className="size-full" />
);

const Faces = ({ people }: { people: ReadonlyArray<string> }) => (
  <FaceStack faces={people} keyOf={faceKey} renderFace={renderFace} />
);

const CircleChip = ({ circle }: { circle: HomeCircleRef }) => {
  const circleCard = useCircleCard();
  const intent = usePrefetchIntent();

  return (
    <Pressable
      testID="homeLineCircle"
      accessibilityRole="button"
      accessibilityLabel={circle.name}
      hitSlop={6}
      onPress={() => circleCard.open({ slug: circle.slug })}
      onPressIn={() => intent(circleCardPrefetchJob(circle.slug))}
      className="min-w-0 shrink flex-row items-center gap-1 active:opacity-60"
    >
      <Text className="text-muted-foreground text-xs">{circle.emoji}</Text>
      <Text numberOfLines={1} className="min-w-0 shrink text-muted-foreground text-xs">
        {circle.name}
      </Text>
    </Pressable>
  );
};

interface SourcesToggleProps {
  open: boolean;
  count: number;
  people: ReadonlyArray<string>;
  onToggle: () => void;
  onPreload: () => void;
}

const SourcesToggle = ({ open, count, people, onToggle, onPreload }: SourcesToggleProps) => (
  <Pressable
    testID="homeLineSourcesToggle"
    accessibilityRole="button"
    accessibilityState={{ expanded: open }}
    hitSlop={6}
    onPress={onToggle}
    onPressIn={onPreload}
    className="-ml-1 h-6 shrink-0 flex-row items-center gap-1.5 rounded-md px-1 active:opacity-60"
  >
    {people.length > 0 ? <Faces people={people} /> : null}
    <Text className="text-muted-foreground text-xs tabular-nums">
      {m.home_brief_messages({ count })}
    </Text>
    <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
      <Icon icon={ChevronDown} size={12} tone="secondary" />
    </View>
  </Pressable>
);

interface LineMetaProps {
  line: HomeLine;
  people: ReadonlyArray<string>;
  expandable: boolean;
  open: boolean;
  onToggle: () => void;
}

const LineMeta = ({ line, people, expandable, open, onToggle }: LineMetaProps) => {
  const intent = usePrefetchIntent();

  return (
    <View className="h-6 min-w-0 flex-row items-center gap-1.5">
      {expandable ? (
        <SourcesToggle
          open={open}
          count={line.messageCount}
          people={people}
          onToggle={onToggle}
          onPreload={() => intent(homeLineSourcesPrefetchJob(line))}
        />
      ) : null}
      {!expandable && people.length > 0 ? <Faces people={people} /> : null}
      {line.circle !== null && (expandable || people.length > 0) ? (
        <Text className="text-muted-foreground text-xs" importantForAccessibility="no">
          ·
        </Text>
      ) : null}
      {line.circle === null ? null : <CircleChip circle={line.circle} />}
    </View>
  );
};

export interface HomeLineItemProps {
  line: HomeLine;
}

export const HomeLineItem = ({ line }: HomeLineItemProps) => {
  const viewerId = useMyMemberId();
  const openHref = useOpenHomeHref();
  const preload = useHomeIntent();
  const reduceMotion = useReducedMotion();
  const expandable = line.messageCount > 0 && line.messageIds.length > 0;
  const [open, setOpen] = useState(() => !line.sure && expandable);
  const people = homeLineFaces(line, viewerId);
  const { href } = line;

  const toggle = () => {
    haptics.select();
    animateListChange(reduceMotion);
    setOpen((current) => !current);
  };

  return (
    <View testID={`homeLine-${line.id}`} className="flex-row gap-3 py-2.5">
      <View className="h-6 w-4 items-center justify-center">
        <HomeSubjectGlyph line={line} />
      </View>
      <View className="min-w-0 flex-1">
        <Pressable
          accessibilityRole={href === null ? undefined : "link"}
          disabled={href === null}
          onPress={() => {
            if (href !== null) openHref(href, line.circle);
          }}
          onPressIn={() => {
            if (href !== null) preload((job) => homeHrefPrefetchJob(href, job));
          }}
          className="active:opacity-60"
        >
          <Text className="text-foreground/80 text-sm leading-6">{line.text}</Text>
        </Pressable>
        {line.sure ? null : (
          <Text className="mt-0.5 text-[13px] text-muted-foreground leading-5">
            {m.home_brief_unsure()}
          </Text>
        )}
        {people.length > 0 || expandable || line.circle !== null ? (
          <LineMeta
            line={line}
            people={people}
            expandable={expandable}
            open={open}
            onToggle={toggle}
          />
        ) : null}
        {expandable && open ? <HomeLineSources line={line} /> : null}
      </View>
    </View>
  );
};
