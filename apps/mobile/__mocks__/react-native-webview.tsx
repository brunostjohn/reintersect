import type { Ref } from "react";
import { useImperativeHandle } from "react";
import { View } from "react-native";

interface MockWebViewHandle {
  injectJavaScript: (script: string) => void;
}

interface MockWebViewProps {
  ref?: Ref<MockWebViewHandle>;
}

export const WebView = ({ ref, ...props }: MockWebViewProps) => {
  useImperativeHandle(ref, () => ({ injectJavaScript: () => undefined }));

  return <View testID="webview" {...props} />;
};
