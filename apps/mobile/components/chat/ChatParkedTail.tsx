import type { ReactElement } from "react";
import type { ChatRowEntry } from "@/hooks/chat/types";
import { Array } from "effect";
import { StyleSheet, View } from "react-native";
import { CHAT_ROW_ESTIMATE } from "@/components/chat/model/chatSize";
import { ListRowKeyContext } from "@/lib/lists/listRowKey";

interface ParkedTailStartOptions {
  readonly sizes: readonly number[];
  readonly height: number;
}

export const parkedTailStart = ({ sizes, height }: ParkedTailStartOptions) =>
  sizes.reduceRight(
    (tail, size, index) =>
      tail.total >= height ? tail : { total: tail.total + size, start: index },
    { total: 0, start: sizes.length },
  ).start;

export interface ChatParkedTailProps<TRow> {
  readonly parked: boolean;
  readonly alignStart: boolean;
  readonly ready: boolean;
  readonly entries: readonly ChatRowEntry<TRow>[];
  readonly estimate: (entry: ChatRowEntry<TRow>) => number | undefined;
  readonly renderRow: (entry: ChatRowEntry<TRow>) => ReactElement | null;
  readonly height: number;
  readonly header: ReactElement;
  readonly footer: ReactElement;
  readonly topInset: number;
  readonly bottomInset: number;
}

export const ChatParkedTail = <TRow,>({
  parked,
  alignStart,
  ready,
  entries,
  estimate,
  renderRow,
  height,
  header,
  footer,
  topInset,
  bottomInset,
}: ChatParkedTailProps<TRow>) => {
  if (!parked || alignStart || ready || entries.length === 0) return null;

  const start = parkedTailStart({
    sizes: Array.map(entries, (entry) => estimate(entry) ?? CHAT_ROW_ESTIMATE),
    height,
  });

  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        StyleSheet.absoluteFill,
        {
          justifyContent: "flex-end",
          overflow: "hidden",
          paddingTop: topInset,
          paddingBottom: bottomInset,
        },
      ]}
    >
      {start === 0 ? header : null}
      {entries.slice(start).map((entry) => (
        <ListRowKeyContext.Provider key={entry.key} value={entry.key}>
          {renderRow(entry)}
        </ListRowKeyContext.Provider>
      ))}
      {footer}
    </View>
  );
};
