import { DarkTheme, DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { NativeTabs, NativeTabTrigger } from "expo-router/unstable-native-tabs";
import { useColorScheme } from "react-native";
import { ZeroProvider } from "@/lib/zero";

export default function Layout() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <ZeroProvider>
        <NativeTabs minimizeBehavior="onScrollDown" iconColor={"#9068F7"}>
          <NativeTabs.Trigger name="index">
            <NativeTabTrigger.Label>Home</NativeTabTrigger.Label>
            <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="notifications">
            <NativeTabTrigger.Label>Notifications</NativeTabTrigger.Label>
            <NativeTabs.Trigger.Icon sf={{ default: "bell", selected: "bell.fill" }} md="book" />
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="search" role="search">
            <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        </NativeTabs>
      </ZeroProvider>
    </ThemeProvider>
  );
}
