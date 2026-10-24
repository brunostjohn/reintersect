import type { PartActivity } from "./activity";
import type { ViewChainPart } from "./types";
import { getHarnessStepActivity } from "$lib/components/agents/harness/harnessStepActivity";
import {
  getAddTodoActivity,
  getMarkTodoDoneActivity,
  getMultiChoiceActivity,
  getSearchToolsActivity,
  getTodoActivity,
  getUpdateTodoStatusActivity,
  getWorkbenchActivity,
} from "./activity";
import {
  getFindInAssetActivity,
  getRenderAssetPageActivity,
  getViewAssetActivity,
  getWaitForVideoActivity,
} from "./assetActivity";
import { getListEmojisActivity, getLookupEmojiActivity } from "./emojiActivity";
import { getFindInLinkActivity, getViewLinkActivity } from "./linkActivity";

export const getChainPartActivity = (part: ViewChainPart): PartActivity | undefined => {
  switch (part.type) {
    case "harness-step":
      return getHarnessStepActivity(part);
    case "tool-multiChoice":
      return getMultiChoiceActivity(part);
    case "tool-SetTodos":
    case "tool-TodoWrite":
      return getTodoActivity(part);
    case "tool-AddTodo":
      return getAddTodoActivity(part);
    case "tool-MarkTodoDone":
      return getMarkTodoDoneActivity(part);
    case "tool-UpdateTodoStatus":
      return getUpdateTodoStatusActivity(part);
    case "tool-SearchConnectorTools":
      return getSearchToolsActivity(part);
    case "tool-ConnectorWorkbench":
      return getWorkbenchActivity(part);
    case "tool-ViewAsset":
      return getViewAssetActivity(part);
    case "tool-FindInAsset":
      return getFindInAssetActivity(part);
    case "tool-RenderAssetPage":
      return getRenderAssetPageActivity(part);
    case "tool-WaitForVideo":
      return getWaitForVideoActivity(part);
    case "tool-ViewLink":
      return getViewLinkActivity(part);
    case "tool-FindInLink":
      return getFindInLinkActivity(part);
    case "tool-LookupEmoji":
      return getLookupEmojiActivity(part);
    case "tool-ListEmojis":
      return getListEmojisActivity(part);
    default:
      return;
  }
};
