import type { HomeSectionKey } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";
import { useHomeSections } from "@/components/home/HomeListProvider";
import { ListSectionHeader } from "@/components/native/ListSection";

interface SectionHeading {
  readonly title: () => string;
  readonly testID: string;
  readonly collapsible: boolean;
}

const HEADINGS: Record<HomeSectionKey, SectionHeading> = {
  upcoming: {
    title: m.calls_recap_upcoming_heading,
    testID: "homeUpcomingCalls",
    collapsible: false,
  },
  circles: { title: m.common_labels_circles, testID: "homeCirclesHeader", collapsible: true },
  external: {
    title: m.connect_sidebar_section_external,
    testID: "homeExternalHeader",
    collapsible: true,
  },
  people: { title: m.common_labels_people, testID: "homePeopleHeader", collapsible: true },
  favourites: {
    title: m.sidebar_favourites_heading,
    testID: "homeFavourites",
    collapsible: true,
  },
};

interface EditToggleProps {
  readonly editing: boolean;
  readonly onPress: () => void;
}

const EditToggle = ({ editing, onPress }: EditToggleProps) => (
  <Pressable
    testID="homeFavouritesEdit"
    accessibilityRole="button"
    onPress={onPress}
    hitSlop={8}
    className="min-h-11 justify-center px-1 active:opacity-50"
  >
    <Text className="font-medium text-muted-foreground text-subhead">
      {editing ? m.common_actions_done() : m.common_actions_edit()}
    </Text>
  </Pressable>
);

export interface HomeSectionHeaderProps {
  section: HomeSectionKey;
  open: boolean;
}

export const HomeSectionHeader = ({ section, open }: HomeSectionHeaderProps) => {
  const sections = useHomeSections();
  const heading = HEADINGS[section];
  const editable = section === "favourites" && sections.favouritesEditable;

  return (
    <ListSectionHeader
      testID={heading.testID}
      title={heading.title()}
      open={open}
      onToggle={heading.collapsible ? () => sections.onToggleSection(section) : undefined}
      trailing={
        editable ? (
          <EditToggle
            editing={sections.favouritesEditing}
            onPress={sections.onToggleFavouritesEditing}
          />
        ) : null
      }
    />
  );
};
