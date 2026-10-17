import type { ReactNode } from "react";
import type { HighlightToken } from "@/lib/meilisearch/highlight";
import { cn, Text } from "@reintersect/ui-react-native";
import { Text as NativeText, Pressable, View } from "react-native";
import { ExternalAuthorChip } from "@/components/connect/ExternalAuthorChip";
import { WordFitText } from "@/components/WordFitText";
import { tokensBefore, tokensText } from "@/lib/meilisearch/highlight";

const GAP = 12;
const LEADING_WIDTH = 28;

const HighlightedText = ({ tokens }: { tokens: readonly HighlightToken[] }) =>
  tokens.map((token) => (
    <NativeText
      key={token.start}
      className={cn("font-sans", token.highlighted && "font-semibold text-foreground")}
    >
      {token.text}
    </NativeText>
  ));

export interface SearchRowAuthor {
  name: string;
  workspaceName: string;
}

export interface SearchRowProps {
  title: readonly HighlightToken[];
  titleLines?: number;
  strong?: boolean;
  snippet?: readonly HighlightToken[];
  subtitle?: string;
  externalAuthor?: SearchRowAuthor;
  leading: ReactNode;
  onPress: () => void;
  onPressIn?: () => void;
  testID?: string;
}

export const SearchRow = ({
  title,
  titleLines = 2,
  strong = false,
  snippet,
  subtitle,
  externalAuthor,
  leading,
  onPress,
  onPressIn,
  testID,
}: SearchRowProps) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    onPressIn={onPressIn}
    accessibilityRole="button"
    accessibilityLabel={[
      tokensText(title),
      externalAuthor?.name,
      externalAuthor?.workspaceName,
      subtitle,
    ]
      .filter(Boolean)
      .join(", ")}
    className="min-h-11 flex-row items-center px-4 active:bg-accent"
    style={{ gap: GAP }}
  >
    <View className="items-center justify-center" style={{ width: LEADING_WIDTH }}>
      {leading}
    </View>
    <View
      className={cn(
        "min-w-0 flex-1",
        snippet === undefined && subtitle === undefined ? "py-[11px]" : "py-2.5",
      )}
    >
      <WordFitText
        text={tokensText(title)}
        numberOfLines={titleLines}
        className={cn("text-body", strong && "font-medium")}
        renderSlice={(end) => <HighlightedText tokens={tokensBefore(title, end)} />}
      />
      {snippet === undefined ? null : (
        <WordFitText
          text={tokensText(snippet)}
          numberOfLines={2}
          className="text-muted-foreground text-subhead"
          renderSlice={(end) => <HighlightedText tokens={tokensBefore(snippet, end)} />}
        />
      )}
      {externalAuthor === undefined ? null : (
        <View className="min-w-0 flex-row items-center gap-1">
          <Text numberOfLines={1} className="shrink text-footnote text-muted-foreground">
            {externalAuthor.name}
          </Text>
          <ExternalAuthorChip workspaceName={externalAuthor.workspaceName} peerKind={null} />
          {subtitle === undefined ? null : (
            <Text numberOfLines={1} className="shrink text-footnote text-muted-foreground">
              {subtitle}
            </Text>
          )}
        </View>
      )}
      {subtitle === undefined || externalAuthor !== undefined ? null : (
        <Text numberOfLines={1} className="text-footnote text-muted-foreground">
          {subtitle}
        </Text>
      )}
    </View>
  </Pressable>
);
