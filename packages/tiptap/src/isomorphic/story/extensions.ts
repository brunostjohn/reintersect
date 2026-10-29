import { UniqueID } from "@tiptap/extension-unique-id";
import { Array, Record } from "effect";
import { STORY_BLOCK_ID_ATTR, STORY_ID_NODE_TYPES } from "./attrs.ts";
import { MessageRun, StoryAgentPrompt, StoryChart, StoryLive } from "./blocks.ts";
import { StoryDocument, StoryRegion, StoryTitle } from "./document.ts";
import { GateMark, HiddenBlock, HiddenInline, PrivateSection } from "./gates.ts";
import { StoryHistoryDates } from "./history.ts";

export const StoryBlockIds = UniqueID.extend({
  addGlobalAttributes() {
    return Array.map(this.parent?.() ?? [], (globalAttribute) => ({
      ...globalAttribute,
      attributes: Record.map(globalAttribute.attributes, (attribute) => ({
        ...attribute,
        keepOnSplit: false,
      })),
    }));
  },
}).configure({ types: [...STORY_ID_NODE_TYPES], attributeName: STORY_BLOCK_ID_ATTR });

export const getStoryExtensions = () => [
  StoryDocument().baseNodeCreate(),
  StoryTitle().baseNodeCreate(),
  StoryRegion().baseNodeCreate(),
  PrivateSection().baseNodeCreate(),
  HiddenBlock().baseNodeCreate(),
  HiddenInline().baseNodeCreate(),
  GateMark().baseMarkCreate(),
  StoryAgentPrompt().baseNodeCreate(),
  StoryLive().baseNodeCreate(),
  MessageRun().baseNodeCreate(),
  StoryChart().baseNodeCreate(),
  StoryBlockIds,
  StoryHistoryDates,
];
