import { captureException } from "@sentry/react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import { webHandoffUrl } from "@/lib/routes";

export default function WebHandoffScreen() {
  const router = useRouter();
  const { path } = useLocalSearchParams<{ path?: string }>();
  const handedOff = useRef(false);

  useEffect(() => {
    if (handedOff.current) return;
    handedOff.current = true;

    const leave = () => {
      if (router.canGoBack()) {
        router.back();
        return;
      }
      router.replace("/");
    };
    const url = webHandoffUrl(path);

    if (url === null) {
      leave();
      return;
    }
    void WebBrowser.openBrowserAsync(url).catch(captureException).finally(leave);
  }, [path, router]);

  return <View testID="webHandoff" className="flex-1" />;
}
