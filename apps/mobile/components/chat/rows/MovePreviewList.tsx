import type { MovePreviewLine } from "./moveRequests";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { formatMoveTime, hiddenMoveLines } from "./moveRequests";

const LINE_TEXT_CLASS = "font-sans text-[13px] leading-5";

export interface MovePreviewListProps {
  lines: ReadonlyArray<MovePreviewLine>;
  now: number;
  limit: number;
  total: number;
}

export const MovePreviewList = ({ lines, now, limit, total }: MovePreviewListProps) => {
  const shown = lines.slice(0, limit);
  const hidden = hiddenMoveLines({ shown: shown.length, lines: lines.length, total });

  return (
    <View className="min-w-0 gap-0.5" testID="movePreview">
      {shown.map((line) => (
        <View key={line.messageId} className="min-w-0 flex-row items-center gap-1.5">
          {line.author === null ? null : (
            <Text className={`shrink-0 font-medium text-foreground/90 ${LINE_TEXT_CLASS}`}>
              {line.author.shortName}
            </Text>
          )}
          <Text
            numberOfLines={1}
            className={`min-w-0 flex-1 text-foreground/75 ${LINE_TEXT_CLASS}`}
          >
            {line.text === "" ? (
              <Text className="text-muted-foreground">{m.dm_extras_move_preview_attachment()}</Text>
            ) : (
              line.text
            )}
          </Text>
          <Text className="shrink-0 font-sans text-[11px] text-muted-foreground tabular-nums">
            {formatMoveTime({ at: line.at, now })}
          </Text>
        </View>
      ))}
      {hidden > 0 ? (
        <Text className="font-sans text-muted-foreground text-xs leading-5">
          {m.dm_extras_move_preview_more({ count: hidden })}
        </Text>
      ) : null}
    </View>
  );
};
