import type { AgentMessage, AgentMessageData, LoadAgentMessagesOptions } from "./types.ts";
import { Array, Effect, HashMap, Option } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { liveIntegrationBlockViews } from "#ai/tools/integrations/blockTexts";
import { loadSurfacedNotes } from "#ai/tools/surfacedNotes";
import { documentVoiceMemoTexts } from "#ai/voiceMemoTexts";
import { audienceCircleWhere } from "./access.ts";
import { loadAgentBlocks } from "./agentBlocks.ts";
import { loadMessageAssets } from "./assets.ts";
import { loadOneLiners } from "./directRows.ts";
import { loadMessagePolls } from "./polls.ts";
import { loadMessageReactions } from "./reactions.ts";
import { loadMessageReferences } from "./references.ts";
import { isOneLineRow, messageDocument, renderAgentMessage } from "./render.ts";
import { loadReplyTargets } from "./replyTargets.ts";

export type * from "./types.ts";
export { AGENT_MESSAGE_BUDGETS } from "./budgets.ts";
export {
  AGENT_MESSAGE_DIRECT_SELECT,
  AGENT_MESSAGE_REPLY_SELECT,
  directMessageInput,
  documentMessageInput,
  postMessageInput,
  replyMessageInput,
} from "./inputs.ts";

const defaultReplyScope = (audience: Audience) => ({
  circleId: Audience.$is("Circle")(audience) ? audience.circleId : undefined,
  sharedOnly: false,
});

export const loadAgentMessages = Effect.fn("ai.agentMessages.load")(function* ({
  rows,
  audience,
  viewer,
  budget,
  replyScope = defaultReplyScope(audience),
  organizationId,
}: LoadAgentMessagesOptions) {
  if (!Array.isNonEmptyReadonlyArray(rows)) return Array.empty<AgentMessage>();

  const access = { audience, viewer };
  const messageRows = Array.filter(rows, (row) => !isOneLineRow(row));
  const documents = Array.map(messageRows, messageDocument);
  const messageIds = Array.map(rows, ({ id }) => id);
  const memoOrganizationId = Option.orElse(
    Option.map(viewer, ({ orgId }) => orgId),
    () => Option.fromNullable(organizationId),
  );
  const memoTexts = Option.match(memoOrganizationId, {
    onNone: () => Effect.succeed(HashMap.empty<string, string>()),
    onSome: (orgId) => documentVoiceMemoTexts({ organizationId: orgId, documents }),
  });

  const circleWhere = yield* audienceCircleWhere(access);
  const [
    assets,
    references,
    agentBlocks,
    appBlocks,
    polls,
    reactions,
    replyTargets,
    notes,
    oneLiners,
    voiceMemos,
  ] = yield* Effect.all(
    [
      loadMessageAssets({ messageIds, documents }),
      loadMessageReferences({ documents, access, circleWhere }),
      loadAgentBlocks({ documents, access, circleWhere }),
      liveIntegrationBlockViews({ documents, user: viewer }).pipe(
        Effect.provideService(ToolAudience, audience),
      ),
      loadMessagePolls({ rows: messageRows, documents }),
      loadMessageReactions({ rows, orgId: Option.map(viewer, ({ orgId }) => orgId) }),
      loadReplyTargets({ rows, audience, scope: replyScope }),
      loadSurfacedNotes({ messageIds, circleWhere }),
      loadOneLiners({ rows, access }),
      memoTexts,
    ],
    { concurrency: "unbounded" },
  );
  const data = {
    assets,
    references,
    agentBlocks,
    appBlocks,
    polls,
    reactions,
    replyTargets,
    notes,
    oneLiners,
    voiceMemos,
  } satisfies AgentMessageData;

  yield* Effect.annotateCurrentSpan({
    "agent_messages.rows": rows.length,
    "agent_messages.app_blocks": HashMap.size(appBlocks),
    "agent_messages.voice_memos": HashMap.size(voiceMemos),
  });

  return Array.map(rows, (row) => renderAgentMessage({ row, data, budget }));
});
