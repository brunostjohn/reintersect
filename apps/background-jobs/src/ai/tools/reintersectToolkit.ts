import { Toolkit } from "@effect/ai";
import { Effect } from "effect";
import { CheckConnections, CheckConnectionsLive } from "./checkConnections";
import { GetCircles, GetCirclesLive } from "./getCircles";
import { GetConversationContents, GetConversationContentsLive } from "./getConversationContents";
import { GetConversationReplies, GetConversationRepliesLive } from "./getConversationReplies";
import { GetConversations, GetConversationsLive } from "./getConversations";

export const ReintersectToolkit = Toolkit.make(
  CheckConnections,
  GetCircles,
  GetConversations,
  GetConversationReplies,
  GetConversationContents,
);

export const ReintersectToolkitLive = ReintersectToolkit.toLayer(
  Effect.succeed({
    CheckConnections: CheckConnectionsLive,
    GetCircles: GetCirclesLive,
    GetConversations: GetConversationsLive,
    GetConversationReplies: GetConversationRepliesLive,
    GetConversationContents: GetConversationContentsLive,
  }),
);
