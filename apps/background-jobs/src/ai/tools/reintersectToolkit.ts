import { Toolkit } from "@effect/ai";
import { Effect } from "effect";
import { CheckConnections, CheckConnectionsLive } from "./checkConnections";
import { GetCircles, GetCirclesLive } from "./getCircles";
import { GetConversation, GetConversationLive } from "./getConversation";
import { GetConversations, GetConversationsLive } from "./getConversations";
import { SearchReintersect, SearchReintersectLive } from "./searchReintersect";

export const ReintersectToolkit = Toolkit.make(
  CheckConnections,
  SearchReintersect,
  GetCircles,
  GetConversations,
  GetConversation,
);

export const ReintersectToolkitLive = ReintersectToolkit.toLayer(
  Effect.succeed({
    CheckConnections: CheckConnectionsLive,
    SearchReintersect: SearchReintersectLive,
    GetCircles: GetCirclesLive,
    GetConversations: GetConversationsLive,
    GetConversation: GetConversationLive,
  }),
);
