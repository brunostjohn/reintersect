import type { MovePreviewLine } from "@/components/chat/rows/moveRequests";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { formatMoveTime } from "@/components/chat/rows/moveRequests";

const FACE_SIZE = 24;
const BODY_LINES = 4;

export interface MoveReviewPreviewProps {
  readonly lines: ReadonlyArray<MovePreviewLine>;
  readonly now: number;
}

export const MoveReviewPreview = ({ lines, now }: MoveReviewPreviewProps) => (
  <View className="min-w-0 gap-3" testID="dmMovePreview">
    {lines.map((line) => (
      <View key={line.messageId} className="min-w-0 flex-row gap-2.5">
        <View className="w-6">
          {line.author === null ? null : (
            <ChatActorAvatar identity={line.author.identity} size={FACE_SIZE} />
          )}
        </View>
        <View className="min-w-0 flex-1">
          <View className="min-w-0 flex-row items-center gap-2">
            {line.author === null ? null : (
              <Text numberOfLines={1} className="shrink font-semibold text-[13px] leading-5">
                {line.author.name}
              </Text>
            )}
            <Text className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
              {formatMoveTime({ at: line.at, now })}
            </Text>
          </View>
          {line.text === "" ? (
            <Text className="text-[13px] text-muted-foreground leading-5">
              {m.dm_extras_move_preview_attachment()}
            </Text>
          ) : (
            <Text numberOfLines={BODY_LINES} className="text-[13px] leading-5">
              {line.text}
            </Text>
          )}
        </View>
      </View>
    ))}
  </View>
);
