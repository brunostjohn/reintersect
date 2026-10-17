import type { ChatFollowUp } from "@/components/chat/model/followUps";
import type { ChatPromise } from "@/components/chat/model/promises";
import type { ChatPromises } from "@/components/chat/model/surface";
import { View } from "react-native";
import { FollowUpMarker } from "./FollowUpMarker";
import { PromiseChip } from "./PromiseChip";

export interface ChatMessageExtrasProps {
  readonly promises: ReadonlyArray<ChatPromise>;
  readonly followUp: ChatFollowUp | undefined;
  readonly now: number;
  readonly actions: Pick<ChatPromises, "markDone" | "drop" | "reopen">;
  readonly onWhy: (promise: ChatPromise) => void;
}

export const ChatMessageExtras = ({
  promises,
  followUp,
  now,
  actions,
  onWhy,
}: ChatMessageExtrasProps) => (
  <View
    className="min-h-6 min-w-0 flex-row flex-wrap items-center gap-x-2 gap-y-1"
    testID="chatExtras"
  >
    {promises.map((promise) => (
      <PromiseChip
        key={promise.id}
        promise={promise}
        now={now}
        onDone={actions.markDone}
        onDrop={actions.drop}
        onReopen={actions.reopen}
        onWhy={onWhy}
      />
    ))}
    {followUp === undefined ? null : <FollowUpMarker followUp={followUp} now={now} />}
  </View>
);
