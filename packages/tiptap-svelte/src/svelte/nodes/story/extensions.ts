import type { Contexts } from "#lib/svelte/index.ts";
import { StoryBlockIds, StoryDocument, StoryHistoryDates } from "@reintersect/tiptap/isomorphic";
import { StoryAgentPrompt } from "#svelte/nodes/story/agentPrompt/extension.ts";
import { GateMark } from "#svelte/nodes/story/gate/extension.ts";
import { HiddenBlock, HiddenInline } from "#svelte/nodes/story/hidden/extension.ts";
import { MessageRun } from "#svelte/nodes/story/messageRun/extension.ts";
import { PrivateSection } from "#svelte/nodes/story/privateSection/extension.ts";
import { StoryChart } from "#svelte/nodes/story/storyChart/extension.ts";
import { StoryLive } from "#svelte/nodes/story/storyLive/extension.ts";
import { StoryRegion } from "#svelte/nodes/story/storyRegion/extension.ts";
import { StoryTitle } from "#svelte/nodes/story/storyTitle/extension.ts";

export const getStoryNodeExtensions = (contexts: Contexts) => [
  StoryDocument().baseNodeCreate(),
  StoryTitle.configure({ contexts }),
  StoryRegion.configure({ contexts }),
  PrivateSection.configure({ contexts }),
  HiddenBlock.configure({ contexts }),
  HiddenInline.configure({ contexts }),
  GateMark.configure({ contexts }),
  StoryAgentPrompt.configure({ contexts }),
  StoryLive.configure({ contexts }),
  MessageRun.configure({ contexts }),
  StoryChart.configure({ contexts }),
  StoryBlockIds,
  StoryHistoryDates,
];
