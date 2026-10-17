import { m } from "@reintersect/copy/messages";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronRight } from "lucide-react-native";
import { useMemo } from "react";
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { CircleCallsPill } from "@/components/calls/CircleCallsPill";
import { ChatArchiveHeaderEntry } from "@/components/chatArchive/ChatArchiveHeaderEntry";
import { circleBannerSource } from "@/components/circles/circleBanner";
import { useCircle } from "@/components/circles/circleContext";
import { CircleConnectionBanner } from "@/components/connect/CircleConnectionBanner";
import {
  CircleHeroConnectionLine,
  CircleHeroMark,
} from "@/components/connect/CircleHeroConnection";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { circleHeaderTitle } from "@/components/connect/circleConnectionMark";
import { Icon } from "@/components/native/Icon";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { useCircleMemberCount } from "@/hooks/useCircleMemberCount";
import { useTheme } from "@/hooks/useTheme";
import { useMyMemberId } from "@/lib/member";
import { hslWithAlpha } from "@/lib/theme";

const BANNER_BELOW_STATUS_BAR = 140;
const EMOJI_OVERLAP = 26;
const HERO_MARK_HEIGHT = 52;
const FACEPILE_LIMIT = 5;
const STATUS_BAR_SCRIM = ["rgba(0,0,0,0.5)", "rgba(0,0,0,0.22)", "rgba(0,0,0,0)"] as const;

export const HERO_TITLE_SCROLL_THRESHOLD = BANNER_BELOW_STATUS_BAR + 16;
export const HERO_TITLE_LINE_HEIGHT = 34;

export const heroTitleTop = (safeTop: number) =>
  safeTop + BANNER_BELOW_STATUS_BAR - EMOJI_OVERLAP + HERO_MARK_HEIGHT;

interface MemberCountTextOptions {
  count: number;
  capped: boolean;
}

const memberCountText = ({ count, capped }: MemberCountTextOptions) =>
  capped ? m.circle_about_members_capped({ count }) : m.circle_about_members({ count });

const bannerStretch = (scrollY: Animated.Value, height: number) => ({
  transform: [
    {
      translateY: scrollY.interpolate({
        extrapolateRight: "clamp",
        inputRange: [-height, 0],
        outputRange: [-height, 0],
      }),
    },
    {
      scale: scrollY.interpolate({
        extrapolateRight: "clamp",
        inputRange: [-height, 0],
        outputRange: [2, 1],
      }),
    },
  ],
  transformOrigin: "top",
});

interface HeroTitleProps {
  name: string;
  section?: string;
  onPressName?: () => void;
}

const HeroTitle = ({ name, section, onPressName }: HeroTitleProps) => {
  if (section === undefined) {
    return (
      <Text accessibilityRole="header" className="font-bold text-title1" numberOfLines={2}>
        {name}
      </Text>
    );
  }
  return (
    <View className="flex-row flex-wrap items-center gap-x-2">
      <Pressable
        accessibilityRole="link"
        onPress={onPressName}
        className="shrink active:opacity-60"
      >
        <Text className="font-bold text-title1" numberOfLines={1}>
          {name}
        </Text>
      </Pressable>
      <Icon icon={ChevronRight} size={18} tone="secondary" />
      <Text accessibilityRole="header" className="text-muted-foreground text-title3">
        {section}
      </Text>
    </View>
  );
};

export interface CircleHeroProps {
  scrollY: Animated.Value;
  onPressMembers: () => void;
  section?: string;
  onPressName?: () => void;
}

export const CircleHero = ({ scrollY, onPressMembers, section, onPressName }: CircleHeroProps) => {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const authHeaders = useAuthHeaders();
  const { circle, slug } = useCircle();
  const connection = useCircleConnectionState();
  const myMemberId = useMyMemberId();
  const memberCount = useCircleMemberCount(slug);
  const bannerHeight = insets.top + BANNER_BELOW_STATUS_BAR;
  const stretch = useMemo(() => bannerStretch(scrollY, bannerHeight), [scrollY, bannerHeight]);

  if (!circle) return null;

  const source = circleBannerSource({
    headers: authHeaders,
    image: circle.image,
    imageTransformedAt: circle.imageTransformedAt,
    slug,
    width,
  });
  const heading = circleHeaderTitle({
    connection: connection.identity,
    external: circle.external,
    name: circle.name,
    settled: connection.complete,
  });
  const facepile = [
    myMemberId,
    ...circle.teamMembers.map((teamMember) => teamMember.memberId),
  ].slice(0, FACEPILE_LIMIT);
  const memberCountLabel = memberCount ? memberCountText(memberCount) : undefined;
  const description = circle.description?.trim() ?? "";

  return (
    <View testID="circleHero">
      <Animated.View style={[{ height: bannerHeight }, stretch]}>
        <RemoteImage
          source={source}
          contentFit="cover"
          transition={150}
          style={StyleSheet.absoluteFill}
          accessibilityLabel={m.mobile_circle_banner_named({ name: circle.name })}
        />
        <LinearGradient
          colors={STATUS_BAR_SCRIM}
          locations={[0, 0.55, 1]}
          style={{ height: insets.top + 64, left: 0, position: "absolute", right: 0, top: 0 }}
          pointerEvents="none"
        />
        <LinearGradient
          colors={[hslWithAlpha(theme.background, 0), hslWithAlpha(theme.background, 1)]}
          locations={[0.4, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      </Animated.View>
      <View className="px-4" style={{ marginTop: -EMOJI_OVERLAP }}>
        <CircleHeroMark emoji={circle.emoji} />
        <HeroTitle name={heading.title} section={section} onPressName={onPressName} />
        <CircleHeroConnectionLine name={circle.name} external={circle.external} />
        {description === "" ? null : (
          <Text className="mt-1 text-muted-foreground text-subhead" numberOfLines={3}>
            {description}
          </Text>
        )}
        <ChatArchiveHeaderEntry slug={slug} />
      </View>
      <CircleConnectionBanner />
      <Pressable
        testID="circleMembersButton"
        onPress={onPressMembers}
        accessibilityRole="button"
        accessibilityLabel={m.mobile_circles_circlehero_view_circle_members()}
        className="mx-4 min-h-11 flex-row items-center gap-2 self-start active:opacity-60"
      >
        <View className="flex-row items-center">
          {facepile.map((memberId, index) => (
            <View
              key={memberId}
              className="rounded-full border-2 border-background"
              style={{ marginLeft: index === 0 ? 0 : -8 }}
            >
              <AvatarWrapper memberId={memberId} className="size-6" />
            </View>
          ))}
        </View>
        {memberCountLabel === undefined ? null : (
          <Text className="text-muted-foreground text-subhead tabular-nums">
            {memberCountLabel}
          </Text>
        )}
      </Pressable>
      <View className="mx-4">
        <CircleCallsPill teamId={circle.id} teamSlug={slug} />
      </View>
    </View>
  );
};
