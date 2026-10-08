import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";

const TRANSPARENT = { backgroundColor: "transparent", flex: 1 } as const;

export interface PdfDocumentProps {
  uri: string;
  onFailed: () => void;
}

export const PdfDocument = ({ uri, onFailed }: PdfDocumentProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const [loading, setLoading] = useState(true);

  return (
    <View className="flex-1">
      <WebView
        key={scheme}
        testID="pdfDocument"
        source={{ uri }}
        originWhitelist={["*"]}
        contentInsetAdjustmentBehavior="automatic"
        allowsBackForwardNavigationGestures={false}
        allowsLinkPreview={false}
        style={TRANSPARENT}
        containerStyle={{ backgroundColor: theme.grouped }}
        onLoadEnd={() => setLoading(false)}
        onError={onFailed}
        onHttpError={onFailed}
      />
      {loading ? (
        <View
          pointerEvents="none"
          className="items-center justify-center gap-3"
          style={StyleSheet.absoluteFill}
        >
          <ActivityIndicator />
          <Text className="text-muted-foreground text-subhead">{m.mobile_file_loading()}</Text>
        </View>
      ) : null}
    </View>
  );
};
