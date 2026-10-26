import type { ChatSystemRow } from "@/components/chat/model/types";
import type { MoveRequestState } from "./moveRequests";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowLookups, MoveRequestEvent } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Check, FolderInput, X } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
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
  if (state === null || state === "moved" || state === "declined") return "";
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

const resolvedLine = (
  state: "moved" | "declined",
  team: Parameters<typeof circleLabel>[0] | null,
) => {
  if (state === "declined") return m.dm_extras_move_request_declined();
  if (team === null) return m.dm_extras_move_request_moved();

  return `${m.dm_extras_move_request_moved()} · ${m.activity_move_approved_to({ circle: circleLabel(team) })}`;
};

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
    >
      {lines.length > 0 ? (
        <MovePreviewList
          lines={lines}
          now={now ?? Date.now()}
          limit={MOVE_CARD_PREVIEW_LINES}
          total={count}
        />
      ) : null}
      {state === "needsYou" && onAnswerMove ? (
        <View testID="chatMoveActions" className="mt-3 flex-row items-center justify-end gap-2">
          <ChatRowButton
            label={m.dm_extras_move_decline()}
            variant="outline"
            disabled={resolving}
            onPress={() => onAnswerMove(event, false)}
            testID="chatMoveDecline"
          />
          <ChatRowButton
            label={m.dm_extras_move_approve()}
            variant="brand"
            disabled={resolving}
            onPress={() => onAnswerMove(event, true)}
            testID="chatMoveApprove"
          />
        </View>
      ) : null}
      {state === "moved" || state === "declined" ? (
        <View
          testID="chatMoveResolved"
          accessibilityRole="text"
          className="mt-3 flex-row items-center gap-2"
        >
          <Icon icon={state === "moved" ? Check : X} size={16} tone="secondary" />
          <Text className="min-w-0 flex-1 font-sans text-[13px] text-foreground leading-5">
            {resolvedLine(state, request?.team ?? null)}
          </Text>
        </View>
      ) : null}
    </ChatCallFrame>
  );
};
