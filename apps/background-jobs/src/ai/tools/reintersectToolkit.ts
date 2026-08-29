import { Toolkit } from "@effect/ai";
import { Effect } from "effect";
import { CheckConnections, CheckConnectionsLive } from "./checkConnections";
import { GetCircles, GetCirclesLive } from "./getCircles";
import { GetConversation, GetConversationLive } from "./getConversation";
import { GetConversations, GetConversationsLive } from "./getConversations";
import { ReportProgress, ReportProgressLive } from "./reportProgress";
import { SearchReintersect, SearchReintersectLive } from "./searchReintersect";
import { TaskComplete, TaskCompleteLive } from "./taskComplete";
import { TaskFailed, TaskFailedLive } from "./taskFailed";

export const ReintersectToolkit = Toolkit.make(
  SearchReintersect,
  GetCircles,
  GetConversations,
  GetConversation,
);

export const AgentOnlyReintersectToolkit = Toolkit.make(CheckConnections, ReportProgress);

export const ExecuteToolkit = Toolkit.make(TaskComplete, TaskFailed);

export const ReintersectToolkitLive = {
  SearchReintersect: SearchReintersectLive,
  GetCircles: GetCirclesLive,
  GetConversations: GetConversationsLive,
  GetConversation: GetConversationLive,
} satisfies Toolkit.HandlersFrom<(typeof ReintersectToolkit)["tools"]>;

export const AgentOnlyReintersectToolkitLive = {
  CheckConnections: CheckConnectionsLive,
  ReportProgress: ReportProgressLive,
} satisfies Toolkit.HandlersFrom<(typeof AgentOnlyReintersectToolkit)["tools"]>;

export const ExecuteToolkitLive = ExecuteToolkit.toLayer(
  Effect.succeed({
    TaskComplete: TaskCompleteLive,
    TaskFailed: TaskFailedLive,
  } satisfies Toolkit.HandlersFrom<(typeof ExecuteToolkit)["tools"]>),
);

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
