import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { ConversationPhaseSchema, LOOP_PHASES } from "@reintersect/effect/schema/circleChat";
import { CurrentUser } from "@reintersect/effect/services";
import { Schema } from "effect";
import { CompactCard } from "#ai/tools/conversationCard";
import { ConversationListStatus } from "#ai/tools/conversationListWhere";
import { EntityId } from "#ai/tools/lib";

export {
  GetConversationsLive,
  InvalidGetConversationsCursorError,
} from "#ai/tools/getConversationsLive";

const CIRCLE_ID_DESCRIPTION =
  "Circle ID returned by GetCircles, or the circle id carried on a SearchReintersect result.";

const CircleId = EntityId.pipe(
  Schema.annotations({
    description: CIRCLE_ID_DESCRIPTION,
    jsonSchema: { type: "string", description: CIRCLE_ID_DESCRIPTION },
  }),
);

const CURSOR_DESCRIPTION =
  "The nextCursor value returned by the previous GetConversations call with the same circle selection and filters.";

const Cursor = EntityId.pipe(
  Schema.annotations({
    description: CURSOR_DESCRIPTION,
    jsonSchema: { type: "string", description: CURSOR_DESCRIPTION },
  }),
);

const STATUS_DESCRIPTION =
  "Optional status filter. needsMe: someone is waiting on the current user, in any phase. waitingOnMe: the conversation is in the waiting phase and waits on the current user. waitingOnOthers: the current user takes part and the conversation waits on someone else, not them. agreed: in the agreed phase. agentWorking: an agent run is working on it right now. doneSince: moved to done since changedSince, or since the start of this week (Monday, UTC) when changedSince is omitted.";

const PHASE_DESCRIPTION = `One phase of the loop: ${LOOP_PHASES.join(", ")}.`;

export const GetConversations = Tool.make("GetConversations", {
  parameters: {
    circleIds: Schema.Array(CircleId).pipe(
      Schema.maxItems(50),
      Schema.annotations({
        description:
          "Optional circle IDs to browse. Omit to list recent conversations from every accessible circle in the current workspace.",
      }),
      Schema.optional,
    ),
    status: Schema.optional(
      ConversationListStatus.annotations({ description: STATUS_DESCRIPTION }),
    ),
    phases: Schema.Array(
      ConversationPhaseSchema.annotations({ description: PHASE_DESCRIPTION }),
    ).pipe(
      Schema.maxItems(LOOP_PHASES.length),
      Schema.annotations({
        description: "Optional phases to include. Omit to include every phase.",
      }),
      Schema.optional,
    ),
    changedSince: Schema.optional(Schema.Date).annotations({
      description:
        "Optional ISO 8601 time. Only conversations whose status changed or that got a new message after it, for catching someone up.",
    }),
    cursor: Schema.Union(
      Cursor,
      Schema.Null.pipe(
        Schema.annotations({
          description:
            "Null, which starts from the newest conversation exactly like omitting the cursor.",
        }),
      ),
    ).pipe(
      Schema.annotations({
        description:
          "Pagination cursor: pass the nextCursor from the previous call to fetch the next page. Omit for the first page.",
      }),
      Schema.optional,
    ),
    limit: Schema.Int.pipe(
      Schema.between(1, 50),
      Schema.annotations({
        description: "Maximum conversations per page, 1-50. Defaults to 20.",
      }),
      Schema.optional,
    ),
  },
  description:
    "Browse conversations by latest message, newest first, across the current workspace or selected circles. Each one says where it stands: its phase and status, who it waits on and why, what was agreed, and how many questions are open. Use status needsMe or waitingOnMe for what is waiting on the user, waitingOnOthers for what they are waiting on, agreed for what was agreed, agentWorking for what an agent is doing, and doneSince for what got done; pass changedSince to catch someone up on what moved since a time. Use SearchReintersect instead when the user describes a topic, phrase, or name, and ReadConversation to read one.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    conversations: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        title: Schema.String,
        summary: Schema.NullOr(Schema.String),
        authorName: Schema.NullOr(Schema.String),
        circle: Schema.Struct({
          emoji: Schema.String,
          id: Schema.String,
          name: Schema.String,
          slug: Schema.String,
        }),
        createdAt: Schema.Date,
        lastMessageAt: Schema.Date.annotations({
          description:
            "When the latest message arrived, or when it was posted if it has no status.",
        }),
        fromChat: Schema.Boolean.annotations({
          description: "True when Reintersect gathered it from the circle chat.",
        }),
        card: Schema.NullOr(CompactCard).annotations({
          description: "Where the conversation stands, or null for one without a status.",
        }),
        url: Schema.String,
      }),
    ),
    hasMore: Schema.Boolean,
    nextCursor: Schema.optional(Schema.String),
  }),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Get Conversations")
  .annotate(InvocationStatus, {
    invoking: "Loading conversations",
    invoked: "Loaded conversations",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
