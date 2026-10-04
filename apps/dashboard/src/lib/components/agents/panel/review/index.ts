export type { ReviewComment } from "./types.ts";
export { default as ReviewTab } from "./ReviewTab.svelte";
export {
  provideReviewComments,
  type ReviewComments,
  useReviewComments,
} from "./reviewComments.svelte";
export { lineLabel, withReviewComments } from "./reviewPrompt";
