import type { ChatSystemRow as ChatSystemRowModel } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowLookups } from "./types";
import { View } from "react-native";
import { ChatCallEventRow } from "./ChatCallEventRow";
import { MoveLinkRow } from "./MoveLinkRow";
import { MoveRequestRow } from "./MoveRequestRow";

export interface ChatSystemRowProps {
  row: ChatSystemRowModel;
  flash: ChatRowFlash | null;
  callbacks: ChatRowCallbacks;
  lookups?: ChatRowLookups;
  now?: number;
}

export const ChatSystemRow = ({ row, flash, callbacks, lookups, now }: ChatSystemRowProps) => {
  const { event } = row;

  if (event.kind === "call") {
    return (
      <ChatCallEventRow
        row={row}
        event={event}
        flash={flash}
        callbacks={callbacks}
        lookups={lookups}
      />
    );
  }
  if (event.kind === "moveRequest") {
    return (
      <MoveRequestRow
        row={row}
        event={event}
        flash={flash}
        callbacks={callbacks}
        lookups={lookups}
        now={now}
      />
    );
  }
  if (event.kind === "moveLink") {
    return (
      <MoveLinkRow row={row} event={event} flash={flash} callbacks={callbacks} lookups={lookups} />
    );
  }

  return <View className="h-2" testID="chatSystemUnsupported" />;
};
