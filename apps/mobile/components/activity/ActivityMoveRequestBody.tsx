import type { QueryResultType } from "@reintersect/database/zero";
import type { ActivityDetailBodyProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useState } from "react";
import { ActivityIndicator } from "react-native";
import { dmChatRows } from "@/components/chat/model/dmRows";
import { memberAuthor } from "@/components/chat/model/rowLabels";
import { MovePreviewList } from "@/components/chat/rows/MovePreviewList";
import {
  circleLabel,
  MOVE_CARD_PREVIEW_LINES,
  moveRequestState,
  requestPreviewLines,
} from "@/components/chat/rows/moveRequests";
import { useDmMoveAnswers } from "@/components/dms/useDmSystemActions";
import { useMyMemberId } from "@/lib/member";
import { ActivityDetailAction, ActivityDetailFrame, detailStatus } from "./ActivityDetailFrame";
import { ActivitySourceLines } from "./ActivitySourceLines";
import { ActivitySourceSection } from "./ActivitySourceSection";
import { sourceLinesOfRows } from "./activitySourceRows";

const handledLine = (state: ReturnType<typeof moveRequestState> | null) => {
  if (state === "moved") return m.dm_extras_move_request_moved();
  if (state === "declined") return m.dm_extras_move_request_declined();

  return state === "waiting" || state === "unanswerable"
    ? m.dm_extras_move_request_waiting_unnamed()
    : null;
};

interface PartnerSource {
  readonly requesterMemberId: string;
  readonly partnerMemberId: string;
}

const partnerOf = (request: PartnerSource, viewerId: string) =>
  request.requesterMemberId === viewerId ? request.partnerMemberId : request.requesterMemberId;

const contextLine = (state: ReturnType<typeof moveRequestState> | null, malformed: boolean) => {
  if (state !== "needsYou") return null;

  return malformed ? m.activity_move_nothing_to_move() : m.activity_move_context();
};

const sourceNote = (malformed: boolean) =>
  malformed ? m.activity_move_no_messages() : m.activity_source_deleted();

type MoveRequest = NonNullable<QueryResultType<typeof queries.dmExtras.moveRequest>>;

interface MoveSourceProps {
  readonly request: MoveRequest;
  readonly viewerId: string;
  readonly label: string;
}

interface MoveSourceContentOptions {
  readonly malformed: boolean;
  readonly settled: boolean;
  readonly messages: ReturnType<typeof sourceLinesOfRows>;
  readonly lines: ReturnType<typeof requestPreviewLines>;
  readonly now: number;
  readonly expected: number;
}

const moveSourceContent = ({
  malformed,
  settled,
  messages,
  lines,
  now,
  expected,
}: MoveSourceContentOptions) => {
  if (!malformed && messages.length > 0 && messages.length >= expected) {
    return <ActivitySourceLines lines={messages} />;
  }
  if (!(malformed || settled)) return <ActivityIndicator testID="activitySourceLoading" />;
  if (!malformed && lines.length > 0) {
    return (
      <MovePreviewList lines={lines} now={now} limit={MOVE_CARD_PREVIEW_LINES} total={expected} />
    );
  }

  return messages.length > 0 ? <ActivitySourceLines lines={messages} /> : null;
};

const MoveSource = ({ request, viewerId, label }: MoveSourceProps) => {
  const [now] = useState(Date.now);
  const viewer = memberAuthor(null, { memberId: viewerId, viewerId });
  const requester = memberAuthor(request.requester, {
    memberId: request.requesterMemberId,
    viewerId,
  });
  const lines = requestPreviewLines(request.preview, [requester, viewer]);
  const partnerId = partnerOf(request, viewerId);
  const messageIds = request.messageIds ?? [];
  const malformed = messageIds.length === 0;
  const [messageRows, messageDetails] = useQuery(
    !malformed &&
      queries.people.messagesByIds({ personId: partnerId, messageIds: [...messageIds] }),
  );
  const messages = sourceLinesOfRows(dmChatRows(messageRows ?? [], { viewerId }));
  const settled = messageDetails.type === "complete" || messageDetails.type === "error";
  const source = moveSourceContent({
    malformed,
    settled,
    messages,
    lines,
    now,
    expected: messageIds.length,
  });

  return (
    <ActivitySourceSection label={label} note={source === null ? sourceNote(malformed) : null}>
      {source}
    </ActivitySourceSection>
  );
};

interface MoveStatementOptions {
  readonly malformed: boolean;
  readonly circleName: string | null;
  readonly count: number;
}

const moveStatement = ({ malformed, circleName, count }: MoveStatementOptions) => {
  if (malformed) return circleName ? m.activity_move_to_circle({ circle: circleName }) : null;

  return circleName
    ? m.dm_extras_move_request_title({ count, circle: circleName })
    : m.dm_extras_move_request_title_unknown({ count });
};

export const ActivityMoveRequestBody = ({ entry, onOpen }: ActivityDetailBodyProps) => {
  const viewerId = useMyMemberId();
  const { resolvingMoves, answerMove } = useDmMoveAnswers();
  const pending = resolvingMoves.has(entry.subjectId);
  const answer = (approve: boolean) => answerMove(entry.subjectId, approve);
  const [found, details] = useQuery(queries.dmExtras.moveRequest({ id: entry.subjectId }));
  const request = found !== undefined && found.id === entry.subjectId ? found : undefined;
  const state = request ? moveRequestState(request, { viewerId, canAnswer: true }) : null;
  const count = request?.messageIds?.length ?? 0;
  const malformed = request !== undefined && count === 0;
  const circleName = request?.team ? circleLabel(request.team) : null;
  const statement = moveStatement({ malformed, circleName, count });
  const movedTo =
    state === "moved" && request?.team && request.postId && circleName
      ? { postId: request.postId, circle: circleName }
      : null;
  return (
    <ActivityDetailFrame
      kind="moveRequest"
      status={detailStatus(request !== undefined, details)}
      missing={m.dm_extras_move_request_unavailable()}
      onRetry={details.type === "error" ? details.retry : undefined}
      statement={statement}
      context={contextLine(state, malformed)}
      handled={handledLine(state)}
      handledTone={state === "declined" ? "declined" : "done"}
      handledLink={
        movedTo === null
          ? null
          : {
              label: m.activity_move_approved_to({ circle: movedTo.circle }),
              onPress: () =>
                onOpen({ pathname: "/conversation/[id]", params: { id: movedTo.postId } }),
            }
      }
      actions={
        state === "needsYou" ? (
          <>
            <ActivityDetailAction
              testID="activityMoveApprove"
              primary
              label={m.dm_extras_move_approve()}
              disabled={pending || malformed}
              onPress={() => answer(true)}
            />
            <ActivityDetailAction
              testID="activityMoveDecline"
              label={m.dm_extras_move_decline()}
              disabled={pending}
              onPress={() => answer(false)}
            />
          </>
        ) : null
      }
    >
      {request === undefined ? null : (
        <MoveSource
          request={request}
          viewerId={viewerId}
          label={m.activity_source_dm_with({
            name: entry.actor?.firstName ?? m.common_labels_member(),
          })}
        />
      )}
    </ActivityDetailFrame>
  );
};
