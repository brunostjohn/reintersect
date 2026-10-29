import type { CircleAgentContext } from "#circleAgent/contextTypes";
import type { CircleAgentEvalOrigin } from "#evals/circleAgent/sceneSchemas";
import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { getCirclePermalink, getConversationPermalink } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { Audience } from "#ai/tools/audience";
import { allowsWrite, circleAgentModeTraits } from "#circleAgent/modes";
import { outcomeToolNames } from "#circleAgent/outcomeTools";
import { circleAgentInstructions, circleAgentMessage } from "#circleAgent/prompt";
import { SECTION_SEPARATOR } from "#circleAgent/promptMaterial";
import {
  citationsOf,
  EVAL_POST_ID,
  hintOf,
  mentionableOf,
  originMaterialOf,
} from "#evals/circleAgent/origin";
import {
  EVAL_AGENT_REPLY_ID,
  EVAL_ORG_ID,
  EVAL_SOURCE_REPLY_ID,
  EVAL_THREAD_ROOT_ID,
  evalPromptRoom,
} from "#evals/circleAgent/promptRoom";
import {
  askerIdOf,
  EVAL_APP_ORIGIN,
  EVAL_ASKER_ID,
  EVAL_TIME_ZONE,
  requestTextOf,
} from "#evals/circleAgent/room";
import { EVAL_CIRCLE_ID } from "#evals/circleAgent/simulatorState";
import { evalSharedStory, storiedCitations, storiedOrigin } from "#evals/circleAgent/stories";
import { canPin, EVAL_CHAT_OFFER, statusToolOffered } from "#evals/circleAgent/toolNames";

type EvalPromptRoom = Effect.Effect.Success<ReturnType<typeof evalPromptRoom>>;

const conversationHeader = (circleName: string) => {
  const conversationUrl = getConversationPermalink({
    origin: EVAL_APP_ORIGIN,
    postId: EVAL_POST_ID,
    teamSlug: EVAL_CIRCLE_ID,
  });
  const circleUrl = getCirclePermalink({ origin: EVAL_APP_ORIGIN, teamSlug: EVAL_CIRCLE_ID });

  return `Conversation (id ${EVAL_POST_ID}, ${conversationUrl}) in Circle ${circleName} (id ${EVAL_CIRCLE_ID}, ${circleUrl}).`;
};

interface PromptPathOptions {
  readonly fixture: CircleAgentEvalFixture;
  readonly room: EvalPromptRoom;
}

const circleAudience = (sourceReplyId: Option.Option<string>) =>
  Audience.Circle({
    circleId: EVAL_CIRCLE_ID,
    allowedCircleIds: [EVAL_CIRCLE_ID],
    sourcePostId: EVAL_POST_ID,
    sourceReplyId,
  });

const instructionsFor = (fixture: CircleAgentEvalFixture, context: CircleAgentContext) => {
  const { input } = fixture;

  return circleAgentInstructions({
    mode: input.mode,
    traits: circleAgentModeTraits(input.mode),
    speaker: Option.map(context.speaker, ({ name }) => ({ name })),
    circleName: input.circle,
    capabilities: context.capabilities,
    connectionsAvailable: input.connectionsAvailable,
    emojiCap: context.emoji.cap,
    outcomeToolNames: outcomeToolNames({
      mode: input.mode,
      decisions: context.capabilities.decisions,
      handoff: EVAL_CHAT_OFFER,
    }),
    liveRun: Option.getOrUndefined(
      Option.filter(context.liveRun, () => allowsWrite(circleAgentModeTraits(input.mode), "steer")),
    ),
    conversationStatus: statusToolOffered(input.mode),
  });
};

const promptedContext = ({ fixture, room }: PromptPathOptions) => {
  const { input, imageFiles } = fixture;
  const sourceReplyId =
    input.mode !== "explicit" || input.thread !== null
      ? Option.some(EVAL_SOURCE_REPLY_ID)
      : Option.none<string>();
  const member = {
    memberId: Option.getOrElse(askerIdOf(input), () => EVAL_ASKER_ID),
    userId: "user-eval",
    orgId: EVAL_ORG_ID,
    name: input.member ?? "",
    timeZone: input.timeZone ?? EVAL_TIME_ZONE,
  };

  return {
    ...room,
    brief: `${conversationHeader(input.circle)}${SECTION_SEPARATOR}${room.brief}`,
    speaker: Option.some(member),
    reader: { memberId: member.memberId, userId: member.userId, orgId: member.orgId },
    unprompted: Option.none(),
    source: { replyId: sourceReplyId, text: requestTextOf(input) },
    audience: circleAudience(sourceReplyId),
    capabilities: { ...input.capabilities, pin: canPin(input.role) },
    roster: {
      members: Array.map(input.roster, ({ id, name }) => ({ memberId: id, name })),
      overflow: 0,
    },
    requestImages: Array.map(imageFiles, ({ assetId, bytes, mediaType }) => ({
      assetId,
      image: bytes,
      mediaType,
    })),
    agentReply: {
      replyId: EVAL_AGENT_REPLY_ID,
      threadRootId: input.thread === null ? Option.getOrNull(sourceReplyId) : EVAL_THREAD_ROOT_ID,
    },
  } satisfies CircleAgentContext;
};

interface UnpromptedPathOptions extends PromptPathOptions {
  readonly origin: CircleAgentEvalOrigin;
}

const unpromptedContext = ({ fixture, room, origin }: UnpromptedPathOptions) => {
  const { input } = fixture;
  const anchorMessageId = Option.liftPredicate(EVAL_SOURCE_REPLY_ID, () =>
    Array.some(input.thread?.replies ?? [], ({ isSource }) => isSource),
  );
  const mentionable = mentionableOf(input, origin);
  const roster = Array.map(input.roster, ({ id, name }) => ({ memberId: id, name }));
  const anchored = origin.kind === "reason" || origin.kind === "overlap";
  const sharedStory = evalSharedStory(input);

  return {
    ...room,
    speaker: Option.none(),
    reader: circleAgentReader({ orgId: EVAL_ORG_ID }),
    unprompted: Option.some({
      origin: storiedOrigin(originMaterialOf(origin), sharedStory),
      citations: storiedCitations(citationsOf(origin), sharedStory),
      mentionable,
      anchorPostId: Option.liftPredicate(EVAL_POST_ID, () => anchored),
      anchorMessageId,
      hint: hintOf(origin),
    }),
    source: { replyId: Option.none(), text: "" },
    audience: circleAudience(anchorMessageId),
    capabilities: { ...input.capabilities, pin: false },
    roster: {
      members: Array.dedupeWith(
        [...mentionable, ...roster],
        (left, right) => left.memberId === right.memberId,
      ),
      overflow: 0,
    },
    requestImages: [],
    agentReply: { replyId: EVAL_AGENT_REPLY_ID, threadRootId: null },
  } satisfies CircleAgentContext;
};

export const circleAgentEvalPrompt = Effect.fn("evals.circleAgent.prompt")(function* (
  fixture: CircleAgentEvalFixture,
) {
  const room = yield* evalPromptRoom(fixture);

  const context: CircleAgentContext = Option.match(Option.fromNullable(fixture.input.origin), {
    onNone: () => promptedContext({ fixture, room }),
    onSome: (origin) => unpromptedContext({ fixture, room, origin }),
  });

  return {
    instructions: instructionsFor(fixture, context),
    message: circleAgentMessage(context, {
      customStatuses: statusToolOffered(fixture.input.mode) ? fixture.input.customStatuses : [],
    }),
    context,
  };
});
