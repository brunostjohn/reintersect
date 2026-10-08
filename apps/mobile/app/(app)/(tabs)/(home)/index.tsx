import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { HomeAccountLinks } from "@/components/home/HomeAccountLinks";
import { HomeAccountWarnings } from "@/components/home/HomeAccountWarnings";
import { HomeBody } from "@/components/home/HomeBody";
import { HomeChatImport } from "@/components/home/HomeChatImport";
import { HomeDraftsRow } from "@/components/home/HomeDraftsRow";
import { HomeFavourites } from "@/components/home/HomeFavourites";
import { HomeSetupChecklist } from "@/components/home/HomeSetupChecklist";
import { HomeToolbar } from "@/components/home/HomeToolbar";
import { HomeUpcomingCalls } from "@/components/home/HomeUpcomingCalls";
import { useHomeReady } from "@/components/home/useHomeReady";
import { useSetupChecklist } from "@/components/home/useSetupChecklist";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";

export default function Index() {
  const [retryEpoch, setRetryEpoch] = useState(0);
  const retry = () => setRetryEpoch((epoch) => epoch + 1);
  const checklist = useSetupChecklist();
  const ready = useHomeReady(checklist.settled);
  const headerTitle = useScrollEdgeTitle(m.sidebar_nav_home(), false);

  return (
    <>
      <Stack.Screen options={headerTitle} />
      <HomeToolbar />
      <ScrollView
        testID="homeBrowseScreen"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="pb-8"
      >
        <View className={ready ? "flex" : "hidden"}>
          <HomeAccountWarnings />
          <HomeChatImport />
          <HomeSetupChecklist checklist={checklist} />
          <HomeUpcomingCalls />
          <HomeDraftsRow />
          <HomeFavourites key={`favourites-${retryEpoch}`} onRetry={retry} />
          <HomeBody key={`body-${retryEpoch}`} onRetry={retry} />
          <HomeAccountLinks />
        </View>
      </ScrollView>
    </>
  );
}
