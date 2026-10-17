import { Tabs } from "expo-router/js-tabs";
import { AgentsTabWarmup } from "@/components/agents/AgentsTabWarmup";
import { TabBarBridge } from "@/components/tabBar/FloatingTabBar";
import { TabRootWarmup } from "@/components/tabBar/TabRootWarmup";
import { TAB_ROUTES } from "@/lib/tabBar/destinations";

const SCREEN_OPTIONS = { headerShown: false };

export default function TabsLayout() {
  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={SCREEN_OPTIONS}
      layout={({ children, navigation }) => (
        <>
          {children}
          <AgentsTabWarmup navigation={navigation} />
          <TabRootWarmup navigation={navigation} route={TAB_ROUTES.inbox} />
        </>
      )}
      tabBar={(props) => <TabBarBridge {...props} />}
    >
      <Tabs.Screen name="(home)" />
      <Tabs.Screen name="(inbox)" />
      <Tabs.Screen name="(agents)" />
      <Tabs.Screen name="(search)" />
    </Tabs>
  );
}
