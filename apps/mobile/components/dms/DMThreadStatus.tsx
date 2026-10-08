import type { ResultType } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { Sticker } from "lucide-react-native";
import { View } from "react-native";
import { MessageGroupSkeleton } from "@/components/dms/MessageGroupSkeleton";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { OfflineState } from "@/components/OfflineState";

const unbreakable = (name: string) => name.replace(/ /g, "\u00A0");

interface ResolveDMThreadStatusOptions {
  personNotFound: boolean;
  showOfflineState: boolean;
  resultType: ResultType | undefined;
  messageCount: number;
  hasConversation: boolean;
  targetNotFound: boolean;
}

export const resolveDMThreadStatus = ({
  personNotFound,
  showOfflineState,
  resultType,
  messageCount,
  hasConversation,
  targetNotFound,
}: ResolveDMThreadStatusOptions) => {
  if (personNotFound) return "personNotFound";
  if (showOfflineState) return "offline";
  if (resultType === "unknown" && messageCount === 0) {
    return hasConversation ? "loading" : "pending";
  }
  if (targetNotFound) return "targetNotFound";
  if (resultType === "complete" && messageCount === 0) return "empty";
  if (resultType === "error") return "error";
  return "ready";
};

export type DMThreadStatus = ReturnType<typeof resolveDMThreadStatus>;

export interface DMThreadStatusViewProps {
  status: Exclude<DMThreadStatus, "ready">;
  partnerName: string;
  topInset: number;
  bottomInset: number;
}

export const DMThreadStatusView = ({
  status,
  partnerName,
  topInset,
  bottomInset,
}: DMThreadStatusViewProps) => {
  const content = {
    empty: (
      <View className="flex-1 justify-center" style={{ paddingBottom: bottomInset }}>
        <EmptyState
          size="compact"
          icon={Sticker}
          message={m.dms_empty({ name: unbreakable(partnerName) })}
        />
      </View>
    ),
    error: <ListError message={m.mobile_person_id_there_was_an_error_loading()} />,
    loading: (
      <View className="flex-1 justify-end" style={{ paddingBottom: bottomInset }}>
        <MessageGroupSkeleton />
        <MessageGroupSkeleton />
        <MessageGroupSkeleton />
      </View>
    ),
    offline: <OfflineState />,
    pending: null,
    personNotFound: (
      <View className="flex-1 justify-center">
        <EmptyState size="compact" icon={Sticker} message={m.dms_person_not_found()} />
      </View>
    ),
    targetNotFound: <ListError message={m.mobile_dm_linked_message_not_found()} />,
  }[status];

  return (
    <View className="flex-1" style={{ paddingTop: topInset }}>
      {content}
    </View>
  );
};
