import type { LayoutChangeEvent } from "react-native";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Stack, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { PROFILE_CARD_SECTION } from "@/components/profileCard/memberProfile";
import { SettingsListErrorRow } from "@/components/settings/members/SettingsListStates";
import { SettingsCard } from "@/components/settings/SettingsScaffold";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { ProfileCardSection } from "./ProfileCardSection";
import { ProfileIdentitySections } from "./ProfileIdentitySections";
import { ProfileSettingsSkeleton } from "./ProfileSettingsSkeleton";

interface ProfileSettingsContentProps {
  onRetry: () => void;
  onProfileCardLayout: (event: LayoutChangeEvent) => void;
}

const ProfileSettingsContent = ({ onRetry, onProfileCardLayout }: ProfileSettingsContentProps) => {
  const [me, meDetails] = useQuery(queries.people.meMember());
  const [workspace] = useQuery(queries.orgs.current());
  const workspaceName = workspace?.name ?? m.common_labels_workspace();

  if (!me && meDetails.type === "error") {
    return (
      <View className="mt-6">
        <SettingsCard>
          <SettingsListErrorRow
            message={m.common_feedback_settings_load_failed()}
            onRetry={onRetry}
          />
        </SettingsCard>
      </View>
    );
  }
  if (!me && meDetails.type !== "complete") return <ProfileSettingsSkeleton />;
  if (!me) {
    return (
      <Text accessibilityRole="alert" className="mx-4 mt-6 text-[13px] text-muted-foreground">
        {m.common_feedback_settings_unavailable()}
      </Text>
    );
  }

  return (
    <>
      <ProfileIdentitySections
        firstName={me.user?.firstName ?? ""}
        lastName={me.user?.lastName ?? ""}
        subtitle={me.subtitle ?? ""}
        workspaceName={workspaceName}
      />
      <ProfileCardSection
        memberId={me.id}
        person={me}
        signInEmail={me.user?.email ?? ""}
        workspaceName={workspaceName}
        onRetry={onRetry}
        onLayout={onProfileCardLayout}
      />
    </>
  );
};

export const ProfileSettingsScreen = () => {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const headerHeight = useSettledHeaderHeight();
  const scrollRef = useRef<ScrollView>(null);
  const linkedSectionShown = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const railTitle = useScrollEdgeTitle(m.common_labels_profile(), true);
  const tabBarInset = { bottom: useTabBarInset() };

  const showLinkedSection = (event: LayoutChangeEvent) => {
    if (section !== PROFILE_CARD_SECTION || linkedSectionShown.current) return;

    linkedSectionShown.current = true;
    scrollRef.current?.scrollTo({ animated: false, y: event.nativeEvent.layout.y - headerHeight });
  };

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: false, ...railTitle }} />
      <ScrollView
        ref={scrollRef}
        testID="settingsProfileScreen"
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentInset={tabBarInset}
        scrollIndicatorInsets={tabBarInset}
        automaticallyAdjustKeyboardInsets
        scrollToOverflowEnabled
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="pb-12"
      >
        <ProfileSettingsContent
          key={attempt}
          onRetry={() => setAttempt((current) => current + 1)}
          onProfileCardLayout={showLinkedSection}
        />
      </ScrollView>
    </>
  );
};
