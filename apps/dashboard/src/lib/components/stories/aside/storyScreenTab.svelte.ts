import type { StoryScreenTab } from "./storyScreenTabParam";
import { Option } from "effect";
import { PersistedState } from "runed";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import {
  initialStoryScreenTab,
  STORY_SCREEN_TAB_STORAGE_PREFIX,
  storyScreenTabFrom,
  withStoryScreenTab,
} from "./storyScreenTabParam";

class StoryScreenTabChoice {
  readonly #storyId: string;
  readonly #stored: PersistedState<unknown>;
  readonly #linkedToContext: boolean;
  #current = $state<StoryScreenTab>("story");

  constructor(storyId: string) {
    const linked = storyScreenTabFrom(page.url.searchParams);

    this.#storyId = storyId;
    this.#stored = new PersistedState<unknown>(
      `${STORY_SCREEN_TAB_STORAGE_PREFIX}::${storyId}`,
      null,
      { storage: "session" },
    );
    this.#linkedToContext = Option.contains(linked, "context");
    this.#current = initialStoryScreenTab({ linked, stored: this.#stored.current });
  }

  get current() {
    return this.#current;
  }

  arrived = () => {
    if (!this.#linkedToContext) return;

    analytics.capture("story_context_opened", { story_id: this.#storyId, via: "link" });
  };

  choose = (tab: StoryScreenTab) => {
    if (tab === this.#current) return;

    this.#current = tab;
    this.#stored.current = tab;

    if (tab === "context") {
      analytics.capture("story_context_opened", { story_id: this.#storyId, via: "tab" });
    }

    replaceState(withStoryScreenTab(page.url, tab), page.state);
  };
}

export const useStoryScreenTab = (storyId: string) => new StoryScreenTabChoice(storyId);
