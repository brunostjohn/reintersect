import type { ChatSystemRow } from "@/components/chat/model/types";
import type { MoveRequestState } from "./moveRequests";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowLookups, MoveRequestEvent } from "./types";
import { m } from "@reintersect/copy/messages";
import { FolderInput } from "lucide-react-native";
import { View } from "react-native";
import { useMyMemberId } from "@/lib/member";
import { ChatCallFrame, ChatCallStatusText } from "./ChatCallFrame";
import { ChatRowButton } from "./ChatRowButton";
import { MovePreviewList } from "./MovePreviewList";
import {
  circleLabel,
  MOVE_CARD_PREVIEW_LINES,
  moveRequestState,
  requestPreviewLines,
} from "./moveRequests";

const NO_REQUEST = { request: undefined, missing: false };

interface MoveStatusOptions {
  readonly state: MoveRequestState | null;
  readonly missing: boolean;
  readonly counterpartName: string;
}

const moveStatusText = ({ state, missing, counterpartName }: MoveStatusOptions) => {
  if (missing) return m.dm_extras_move_request_unavailable();
  if (state === "needsYou") return m.dm_extras_move_request_needs_you();
  if (state === "moved") return m.dm_extras_move_request_moved();
  if (state === "declined") return m.dm_extras_move_request_declined();
  if (state === null) return "";
  if (state === "unanswerable") return m.dm_extras_move_request_waiting_unnamed();

  return m.dm_extras_move_request_waiting({ name: counterpartName });
};

export interface MoveRequestRowProps {
  row: ChatSystemRow;
  event: MoveRequestEvent;
  flash: ChatRowFlash | null;
  callbacks: ChatRowCallbacks;
  lookups: ChatRowLookups | undefined;
  now?: number;
}

export const MoveRequestRow = ({
  row,
  event,
  flash,
  callbacks,
  lookups,
  now,
}: MoveRequestRowProps) => {
  const viewerId = useMyMemberId();
  const { request, missing } = lookups?.moveRequest?.(event.moveRequestId) ?? NO_REQUEST;
  const state =
    request === undefined
      ? null
      : moveRequestState(request, { viewerId, canAnswer: lookups?.canAnswerMove === true });
  const lines = requestPreviewLines(request?.preview, [row.author, event.counterpart]);
  const count = event.messageCount;
  const statusText = moveStatusText({
    state,
    missing,
    counterpartName: event.counterpart.shortName,
  });
  const resolving = lookups?.resolvingMove?.(event.moveRequestId) === true;
  const { onAnswerMove } = callbacks;

  return (
    <ChatCallFrame
      testID={`chatMoveRequest-${event.moveRequestId}`}
      author={row.author.name}
      at={row.createdAt}
      title={
        request?.team
          ? m.dm_extras_move_request_title({ count, circle: circleLabel(request.team) })
          : m.dm_extras_move_request_title_unknown({ count })
      }
      flash={flash}
      icon={FolderInput}
      headline={
        request === undefined
          ? null
          : m.dm_extras_move_request_conversation({ title: request.title })
      }
      status={statusText === "" ? undefined : <ChatCallStatusText>{statusText}</ChatCallStatusText>}
      action={
        state === "needsYou" && onAnswerMove ? (
          <View className="shrink-0 flex-row items-center gap-1.5">
            <ChatRowButton
              label={m.dm_extras_move_decline()}
              variant="ghost"
              disabled={resolving}
              onPress={() => onAnswerMove(event, false)}
              testID="chatMoveDecline"
            />
            <ChatRowButton
              label={m.dm_extras_move_approve()}
              variant="primary"
              disabled={resolving}
              onPress={() => onAnswerMove(event, true)}
              testID="chatMoveApprove"
            />
          </View>
        ) : null
      }
    >
      {lines.length > 0 ? (
        <MovePreviewList
          lines={lines}
          now={now ?? Date.now()}
          limit={MOVE_CARD_PREVIEW_LINES}
          total={count}
        />
      ) : null}
    </ChatCallFrame>
  );
};
