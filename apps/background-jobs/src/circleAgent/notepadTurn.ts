import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { NotepadTurn } from "#circleAgent/notepad/types";
import type { CircleAgentContext } from "./contextTypes";
import { isCircleAgentReader } from "@reintersect/database/circleAgent";
import { Effect, Option } from "effect";
import { Audience } from "#ai/tools/audience";
import { audienceAllPublic } from "#circleAgent/notepad/audience";

interface CircleNotepadTurnOptions {
  readonly turnId: string;
  readonly mode: CircleAgentTrigger;
  readonly context: CircleAgentContext;
}

const audienceCircleIds = (audience: Audience) =>
  Audience.$match(audience, {
    Caller: () => [],
    Circle: ({ allowedCircleIds }) => allowedCircleIds,
    Pair: ({ allowedCircleIds }) => allowedCircleIds,
  });

export const circleNotepadTurn = Effect.fn("circleAgent.notepadTurn")(function* ({
  turnId,
  mode,
  context,
}: CircleNotepadTurnOptions) {
  const circleId = context.conversation.circle.id;
  const allPublic = yield* audienceAllPublic({
    organizationId: context.reader.orgId,
    circleIds: [circleId, ...audienceCircleIds(context.audience)],
  });

  return {
    turnId,
    organizationId: context.reader.orgId,
    circleId,
    visibility: context.conversation.circle.visibility,
    external: context.conversation.circle.external,
    connected: context.toolConversation.memory.connectedCircle,
    audienceAllPublic: allPublic,
    trigger: mode,
    asker: Option.map(
      Option.filter(context.speaker, () => !isCircleAgentReader(context.reader)),
      ({ memberId, userId }) => ({ memberId, userId }),
    ),
    timeZone: Option.getOrNull(
      Option.flatMapNullable(context.speaker, (speaker) => speaker.timeZone),
    ),
    postId: Option.match(context.unprompted, {
      onNone: () => Option.some(context.conversation.postId),
      onSome: ({ anchorPostId }) => anchorPostId,
    }),
  } satisfies NotepadTurn;
});
