import { Toolkit } from "@effect/ai";
import { Effect } from "effect";
import { CheckConnections, CheckConnectionsLive } from "./checkConnections";
import { GetCircles, GetCirclesLive } from "./getCircles";
import { GetConversation, GetConversationLive } from "./getConversation";
import { GetConversations, GetConversationsLive } from "./getConversations";
import { SearchReintersect, SearchReintersectLive } from "./searchReintersect";

export const ReintersectToolkit = Toolkit.make(
  SearchReintersect,
  GetCircles,
  GetConversations,
  GetConversation,
);

export const AgentOnlyReintersectToolkit = Toolkit.make(CheckConnections);

export const ReintersectToolkitLive = {
  SearchReintersect: SearchReintersectLive,
  GetCircles: GetCirclesLive,
  GetConversations: GetConversationsLive,
  GetConversation: GetConversationLive,
} satisfies Toolkit.HandlersFrom<(typeof ReintersectToolkit)["tools"]>;

export const AgentOnlyReintersectToolkitLive = {
  CheckConnections: CheckConnectionsLive,
} satisfies Toolkit.HandlersFrom<(typeof AgentOnlyReintersectToolkit)["tools"]>;

export const FullReintersectToolkit = Toolkit.merge(
  ReintersectToolkit,
  AgentOnlyReintersectToolkit,
);

export const FullReintersectToolkitLive = FullReintersectToolkit.toLayer(
  Effect.succeed({
    ...ReintersectToolkitLive,
    ...AgentOnlyReintersectToolkitLive,
  }),
);
