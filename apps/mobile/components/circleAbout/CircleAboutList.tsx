import type { Href } from "expo-router";
import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import type { CloseThen } from "@/components/profileCard/CardFrame";
import type { AboutSpacing, CircleAboutItem } from "./aboutItems";
import type { AboutMember } from "./types";
import type { useCircleAboutData } from "./useCircleAboutData";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { useRouter } from "expo-router";
import { Settings } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, View } from "react-native";
import { CircleBannerStrip } from "@/components/circleCard/CircleBannerStrip";
import { FitSheetList } from "@/components/lists/FitSheetList";
import { GLASS_SHEET_GRABBER_CLEARANCE } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { useProfileCard } from "@/components/profileCard/ProfileCardProvider";
import { AboutBookmarkAdd, AboutBookmarksEmpty, useAboutBookmarks } from "./AboutBookmarks";
import { AboutBookmarkItem } from "./AboutBookmarkTree";
import { AboutConnection } from "./AboutConnection";
import { AboutIdentity } from "./AboutIdentity";
import { AboutMemberRow, AboutMembersAdd, AboutMembersSeeAll } from "./AboutMembers";
import { AboutSectionHeader } from "./AboutSection";
import { ABOUT_LIST_BOTTOM_PADDING, aboutListEstimate, circleAboutItems } from "./aboutItems";
import { seeAllMembersLabel } from "./aboutModel";

type AboutData = ReturnType<typeof useCircleAboutData>;

type AboutItem = CircleAboutItem<BookmarkRow, AboutMember>;

const SPACING_CLASS: Record<AboutSpacing, string> = { none: "", inner: "mt-1", section: "mt-6" };

const ABOUT_ROW_ESTIMATE = 48;

export interface CircleAboutListProps {
  about: AboutData & { circle: NonNullable<AboutData["circle"]> };
  slug: string;
  closeThen: CloseThen;
  onBookmarkEditor: (mode: BookmarkEditorMode, teamId: string) => void;
  onAddMember: () => void;
}

export const CircleAboutList = ({
  about,
  slug,
  closeThen,
  onBookmarkEditor,
  onAddMember,
}: CircleAboutListProps) => {
  const router = useRouter();
  const profileCard = useProfileCard();
  const { circle, connection } = about;
  const bookmarks = useAboutBookmarks({
    teamId: circle.id,
    slug,
    onEdit: (mode) => closeThen(() => onBookmarkEditor(mode, circle.id)),
  });
  const seeAll = seeAllMembersLabel({ count: about.memberCount, shown: about.members.length });
  const connected =
    connection?.counterpart !== undefined &&
    connection.peers.some(({ id }) => id !== connection.ownPeerId);
  const items = circleAboutItems({
    bookmarks: {
      settled: bookmarks.settled,
      tree: bookmarks.actions.rows.length > 0 ? bookmarks.tree.flat : [],
      canAdd: bookmarks.actions.canManage,
    },
    members: {
      rows: about.members,
      seeAll: seeAll !== undefined,
      canAdd: about.canManage && circle.visibility === "private",
    },
    connection: connected,
    settings: about.canOpenSettings,
  });

  const { expanded } = bookmarks.tree;
  const { rows: bookmarkRows } = bookmarks.actions;
  const { members } = about;
  const rowData = useMemo(
    () => ({ expanded, bookmarkRows, members, connection }),
    [expanded, bookmarkRows, members, connection],
  );

  const push = (href: Href) => closeThen(() => router.push(href));

  const renderBody = (item: AboutItem) =>
    Match.value(item).pipe(
      Match.discriminatorsExhaustive("kind")({
        banner: () =>
          circle.image ? (
            <CircleBannerStrip
              slug={circle.slug}
              image={circle.image}
              imageTransformedAt={circle.imageTransformedAt}
            />
          ) : (
            <View style={{ height: GLASS_SHEET_GRABBER_CLEARANCE }} />
          ),
        identity: () => (
          <AboutIdentity
            circle={circle}
            canManage={about.canManage}
            onAddDescription={() => push(`/circle/${slug}/settings/general`)}
          />
        ),
        header: ({ section }) =>
          section === "bookmarks" ? (
            <AboutSectionHeader
              label={m.circles_bookmarks_title()}
              count={bookmarks.count}
              testID="circleAboutBookmarks"
            />
          ) : (
            <AboutSectionHeader
              label={m.common_labels_members()}
              count={about.memberCount?.count}
              capped={about.memberCount?.capped}
              testID="circleAboutMembers"
            />
          ),
        bookmarksEmpty: () => <AboutBookmarksEmpty />,
        bookmark: ({ row, depth }) => (
          <AboutBookmarkItem
            row={row}
            depth={depth}
            tree={bookmarks.tree}
            actions={bookmarks.actions}
            onOpen={bookmarks.open}
          />
        ),
        bookmarkAdd: () => (
          <AboutBookmarkAdd
            atLimit={bookmarks.actions.atLimit}
            empty={bookmarks.actions.rows.length === 0}
            onPress={() =>
              closeThen(() => onBookmarkEditor({ kind: "addLink", parentId: null }, circle.id))
            }
          />
        ),
        member: ({ member }) => (
          <AboutMemberRow
            member={member}
            onOpen={(memberId) => closeThen(() => profileCard.open({ memberId }))}
          />
        ),
        membersSeeAll: () => (
          <AboutMembersSeeAll
            label={seeAll ?? ""}
            onPress={() => push(`/circle/${slug}/settings/members`)}
          />
        ),
        membersAdd: () => <AboutMembersAdd onPress={() => closeThen(onAddMember)} />,
        connection: () => (connection ? <AboutConnection connection={connection} /> : null),
        settings: () => (
          <Pressable
            accessibilityRole="link"
            onPress={() => push(`/circle/${slug}/settings`)}
            className="min-h-9 flex-row items-center gap-2.5 rounded-md px-1 py-1.5 active:bg-muted/50"
            testID="circleAboutSettings"
          >
            <View className="size-6 shrink-0 items-center justify-center">
              <Icon icon={Settings} size={16} tone="secondary" />
            </View>
            <Text className="text-[13px] text-muted-foreground leading-5">
              {m.circles_actions_circle_settings()}
            </Text>
          </Pressable>
        ),
      }),
    );

  const renderItem = ({ item }: { item: AboutItem }) => {
    if (item.kind === "banner") return renderBody(item);
    if (item.kind === "identity") return <View className="px-4 pt-4">{renderBody(item)}</View>;

    return <View className={cn("px-4", SPACING_CLASS[item.spacing])}>{renderBody(item)}</View>;
  };

  return (
    <FitSheetList
      accessibilityLabel={m.circle_about_label({ name: circle.name })}
      data={items}
      extraData={rowData}
      estimate={aboutListEstimate(items)}
      estimatedItemSize={ABOUT_ROW_ESTIMATE}
      reserved={0}
      keyExtractor={(item) => item.key}
      getItemType={(item) => item.kind}
      renderItem={renderItem}
      contentContainerStyle={{ paddingBottom: ABOUT_LIST_BOTTOM_PADDING }}
    />
  );
};
