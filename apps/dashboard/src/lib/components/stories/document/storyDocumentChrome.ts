import type { StoryEditorAdapter } from "@reintersect/tiptap-svelte";
import StoryLiveBlock from "$lib/components/stories/live/StoryLiveBlock.svelte";
import StoryMessageRun from "$lib/components/stories/live/StoryMessageRun.svelte";

export { default as StoryDocumentChrome } from "./StoryDocumentChrome.svelte";
export {
  provideStoryDocumentReadiness,
  STORY_DOCUMENT_READINESS_CAP,
  type StoryDocumentReadiness,
  useStoryDocumentReadiness,
} from "./storyDocumentReadiness.svelte";
export { storyAudienceGate } from "./typingContextLabel";

export const storyLiveAdapter = {
  liveBlock: StoryLiveBlock,
  messageRun: StoryMessageRun,
} satisfies Pick<StoryEditorAdapter, "liveBlock" | "messageRun">;
