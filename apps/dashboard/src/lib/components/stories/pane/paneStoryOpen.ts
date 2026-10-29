import { goto } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { storyPath } from "$lib/components/stories/storiesPage";

export const capturePaneStoryOpen = (storyId: string) => {
  analytics.capture("story_opened", { story_id: storyId, from: "pane" });
};

export const openPaneStory = (storyId: string) => {
  capturePaneStoryOpen(storyId);
  void goto(storyPath(storyId));
};
