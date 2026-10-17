import type { HomeListSection } from "./types";
import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { Shapes, Sticker } from "lucide-react-native";
import { EmptyState } from "@/components/EmptyState";
import { HomeAddRow } from "@/components/home/HomeAddRow";
import { useHomeIntent, useHomeRetries, useHomeSections } from "@/components/home/HomeListProvider";
import { HomeSeeMoreRow } from "@/components/home/HomeSeeMoreRow";
import { homeSeeMoreJob } from "@/components/home/homeTargetPrefetch";
import { ListError } from "@/components/ListError";

export const HomeSeeMore = ({ section }: { section: HomeListSection }) => {
  const router = useRouter();
  const sections = useHomeSections();
  const preload = useHomeIntent();
  const preloadTarget = () => preload((job) => homeSeeMoreJob(section, job));

  if (section === "people") {
    return (
      <HomeSeeMoreRow
        testID="allPeopleRow"
        label={m.sidebar_people_see_more()}
        newsLabel={sections.peopleHiddenNews ? m.people_sidebar_hidden_activity() : undefined}
        onPress={() => router.push("/people-all")}
        onPressIn={preloadTarget}
      />
    );
  }
  if (section === "external") {
    return (
      <HomeSeeMoreRow
        testID="externalSeeAllRow"
        label={m.sidebar_circles_see_more()}
        newsLabel={sections.externalHiddenNews ? m.circles_sidebar_hidden_activity() : undefined}
        onPress={() => router.push({ pathname: "/circles-all", params: { external: "1" } })}
        onPressIn={preloadTarget}
      />
    );
  }

  return (
    <HomeSeeMoreRow
      testID="allCirclesRow"
      label={m.sidebar_circles_see_more()}
      newsLabel={sections.circlesHiddenNews ? m.circles_sidebar_hidden_activity() : undefined}
      menu={{
        title: m.circles_sidebar_all_circles_options(),
        items: [
          sections.activeCirclesHidden
            ? {
                icon: "eye",
                label: m.circles_sidebar_show_active(),
                onPress: sections.onToggleActiveCircles,
              }
            : {
                icon: "eye-off",
                label: m.circles_sidebar_hide_active(),
                onPress: sections.onToggleActiveCircles,
              },
        ],
      }}
      onPress={() => router.push("/circles-all")}
      onPressIn={preloadTarget}
    />
  );
};

export const HomeAdd = ({ section }: { section: "circles" | "people" }) => {
  const router = useRouter();

  if (section === "people") {
    return (
      <HomeAddRow
        testID="invitePersonRow"
        label={m.sidebar_people_invite_new_person()}
        onPress={() => router.push({ pathname: "/settings/members", params: { invite: "true" } })}
      />
    );
  }

  return (
    <HomeAddRow
      testID="newCircleRow"
      label={m.sidebar_circles_create_a_circle()}
      onPress={() => router.push("/circle/new")}
    />
  );
};

export interface HomeSectionErrorProps {
  section: "circles" | "people" | "favourites";
}

export const HomeSectionError = ({ section }: HomeSectionErrorProps) => {
  const retries = useHomeRetries();

  if (section === "favourites") {
    return (
      <ListError
        message={m.mobile_home_favourites_load_failed()}
        action={{ label: m.common_actions_retry(), onPress: retries.favourites }}
      />
    );
  }
  if (section === "people") {
    return (
      <ListError
        message={m.sidebar_people_load_failed()}
        action={{ label: m.common_actions_try_again(), onPress: retries.people }}
      />
    );
  }

  return (
    <ListError
      message={m.sidebar_circles_load_failed()}
      action={{ label: m.common_actions_try_again(), onPress: retries.circles }}
    />
  );
};

export const HomeSectionEmpty = ({ section }: { section: "circles" | "people" }) => {
  const router = useRouter();
  const { isAdminOrOwner } = useHomeSections();

  if (section === "people") {
    return (
      <EmptyState
        testID="peopleEmptyState"
        size="compact"
        icon={Sticker}
        message={isAdminOrOwner ? m.sidebar_people_empty_admin() : m.sidebar_people_empty_member()}
        action={
          isAdminOrOwner
            ? {
                label: m.sidebar_people_invite_your_team(),
                onPress: () =>
                  router.push({ pathname: "/settings/members", params: { invite: "true" } }),
              }
            : undefined
        }
      />
    );
  }

  return (
    <EmptyState
      testID="circlesEmptyState"
      size="compact"
      icon={Shapes}
      message={isAdminOrOwner ? m.sidebar_circles_empty_admin() : m.sidebar_circles_empty_member()}
      action={
        isAdminOrOwner
          ? {
              label: m.sidebar_circles_create_a_circle(),
              onPress: () => router.push("/circle/new"),
            }
          : undefined
      }
    />
  );
};
