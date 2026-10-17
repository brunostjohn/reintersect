import type { ChatComposerAttachment } from "./chatAttachmentQueue";
import type { ChatAttachments } from "./useChatAttachments";
import { m } from "@reintersect/copy/messages";
import { View } from "react-native";
import Animated, { LayoutAnimationConfig, useReducedMotion } from "react-native-reanimated";
import { EdgeFadeScrollRow } from "@/components/editor/EdgeFadeScrollRow";
import { Presence } from "@/components/native/Presence";
import { PRESENCE_MS, presenceFadeOut, presenceScaleIn } from "@/components/native/presenceMotion";
import { ChatAttachmentTile } from "./ChatAttachmentTile";

type RailActions = Pick<ChatAttachments, "remove" | "retry">;

interface RailTilesProps {
  readonly items: ReadonlyArray<ChatComposerAttachment>;
  readonly actions: RailActions;
}

const RailTiles = ({ items, actions }: RailTilesProps) => {
  const reduceMotion = useReducedMotion();

  return (
    <View accessibilityLabel={m.circle_chat_composer_rail_label()} testID="chatAttachmentRail">
      <LayoutAnimationConfig skipEntering>
        <EdgeFadeScrollRow contentContainerClassName="gap-2 pt-2.5 pr-2.5 pb-1.5 pl-2.5">
          {items.map((attachment) => (
            <Animated.View
              key={attachment.localId}
              entering={presenceScaleIn(reduceMotion, PRESENCE_MS)}
              exiting={presenceFadeOut(reduceMotion)}
            >
              <ChatAttachmentTile
                attachment={attachment}
                onRemove={() => actions.remove(attachment.localId)}
                onRetry={() => actions.retry(attachment.localId)}
              />
            </Animated.View>
          ))}
        </EdgeFadeScrollRow>
      </LayoutAnimationConfig>
    </View>
  );
};

export interface ChatAttachmentRailProps {
  readonly attachments: Pick<ChatAttachments, "items" | "remove" | "retry">;
}

export const ChatAttachmentRail = ({ attachments }: ChatAttachmentRailProps) => (
  <Presence value={attachments.items.length === 0 ? null : attachments.items}>
    {(items) => <RailTiles items={items} actions={attachments} />}
  </Presence>
);
