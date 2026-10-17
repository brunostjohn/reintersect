import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import * as WebBrowser from "expo-web-browser";
import { Pressable, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { hslWithAlpha } from "@/lib/theme";
import { showToast } from "@/lib/toast";
import { profileLinkViews } from "./memberProfile";
import { ProfileLinkGlyph } from "./ProfileLinkGlyph";

const CHIP_FOREGROUND_ALPHA = 0.85;

const openLink = (url: string) => {
  WebBrowser.openBrowserAsync(url).catch((error: unknown) => {
    captureException(error);
    showToast({ kind: "error", title: m.mobile_rich_link_open_failed() });
  });
};

export interface ProfileLinkChipsProps {
  links: ReadonlyArray<string>;
}

export const ProfileLinkChips = ({ links }: ProfileLinkChipsProps) => {
  const theme = useTheme();
  const glyphColor = hslWithAlpha(theme.foreground, CHIP_FOREGROUND_ALPHA);
  const views = profileLinkViews(links);

  if (views.length === 0) return null;

  return (
    <View className="min-w-0 flex-row flex-wrap gap-1.5">
      {views.map((link) => (
        <Pressable
          key={link.url}
          onPress={() => openLink(link.url)}
          accessibilityRole="link"
          accessibilityLabel={link.label}
          className="h-7 min-w-0 max-w-full flex-row items-center gap-1.5 rounded-full border border-foreground/10 bg-foreground/[0.06] px-2.5 active:bg-foreground/10"
        >
          <ProfileLinkGlyph kind={link.kind} color={glyphColor} />
          <Text className="min-w-0 shrink font-medium text-foreground/85 text-xs" numberOfLines={1}>
            {link.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
};
