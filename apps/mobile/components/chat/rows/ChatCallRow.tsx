import type { ChatCallRow as ChatCallRowModel } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash } from "./types";
import { m } from "@reintersect/copy/messages";
import { ChatCallFrame, ChatCallStatusText } from "./ChatCallFrame";
import { ChatRowButton } from "./ChatRowButton";
import { callCardJoinable, callCardStatusText } from "./callRowLabels";

export interface ChatCallRowProps {
  row: ChatCallRowModel;
  flash: ChatRowFlash | null;
  callbacks: Pick<ChatRowCallbacks, "onJoinCall" | "onOpenSummary">;
}

const CallRowAction = ({ row, callbacks }: Omit<ChatCallRowProps, "flash">) => {
  const { call } = row;

  if (callCardJoinable(call)) {
    return (
      <ChatRowButton
        label={m.circle_chat_stream_call_join()}
        onPress={() => callbacks.onJoinCall(call)}
        testID="chatCallJoin"
      />
    );
  }
  if (call.status !== "ended") return null;

  return (
    <ChatRowButton
      label={m.circle_chat_stream_call_summary()}
      onPress={() => callbacks.onOpenSummary(call)}
      testID="chatCallSummary"
    />
  );
};

export const ChatCallRow = ({ row, flash, callbacks }: ChatCallRowProps) => {
  const { call } = row;

  return (
    <ChatCallFrame
      testID={`chatCall-${call.callId}`}
      author={call.startedBy.name}
      at={row.createdAt}
      title={call.title ?? m.circle_chat_stream_call_untitled({ noun: "meeting" })}
      flash={flash}
      live={call.status === "live"}
      headline={call.headline}
      status={
        <>
          <ChatCallStatusText>{callCardStatusText(call)}</ChatCallStatusText>
          {call.participantCount > 0 ? (
            <>
              <ChatCallStatusText>·</ChatCallStatusText>
              <ChatCallStatusText>
                {m.circle_chat_stream_call_people({ count: call.participantCount })}
              </ChatCallStatusText>
            </>
          ) : null}
        </>
      }
      action={<CallRowAction row={row} callbacks={callbacks} />}
    />
  );
};
