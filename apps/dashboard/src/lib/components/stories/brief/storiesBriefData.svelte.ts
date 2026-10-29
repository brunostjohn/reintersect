import { mutators, queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import {
  briefSentencesOf,
  briefStoryIds,
  readableSentences,
  STORIES_BRIEF_MENTION_SLOTS,
  STORIES_BRIEF_MENTION_WAIT_MS,
  storyMentionOf,
} from "./storiesBrief";

interface SettledRead {
  readonly complete: boolean;
  readonly error: unknown;
  readonly current: unknown;
}

const settled = ({ complete, error, current }: SettledRead) =>
  complete || error !== undefined || current !== undefined;

class StoriesBriefData {
  readonly #brief = useZeroQuery(() => queries.stories.brief());
  readonly #request = useZeroMutation(() => ({ mutator: mutators.stories.requestBrief }));
  readonly #sentences = $derived(briefSentencesOf(this.#brief.current));
  readonly #storyIds = $derived(briefStoryIds(this.#sentences));
  readonly #slots = Array.makeBy(STORIES_BRIEF_MENTION_SLOTS, (index) =>
    useZeroQuery(() =>
      Option.match(Array.get(this.#storyIds, index), {
        onNone: () => undefined,
        onSome: (storyId) => queries.stories.reference({ storyId }),
      }),
    ),
  );
  readonly #known = $derived(settled(this.#brief));
  readonly #missing = $derived(
    this.#brief.complete && this.#brief.error === undefined && this.#brief.current === undefined,
  );
  readonly #mentionsRead = $derived(
    Array.every(Array.take(this.#slots, this.#storyIds.length), settled),
  );
  readonly #mentions = $derived(
    new Map(
      Array.filterMap(this.#slots, (slot) =>
        Option.map(
          Option.fromNullable(slot.current),
          (story) => [story.id, storyMentionOf(story)] as const,
        ),
      ),
    ),
  );
  readonly #readable = $derived(readableSentences(this.#sentences, this.#mentions));
  #waited = $state(false);
  #requested = false;

  constructor() {
    $effect(() => {
      if (!this.#known || this.#mentionsRead) return;

      const timer = setTimeout(() => {
        this.#waited = true;
      }, STORIES_BRIEF_MENTION_WAIT_MS);

      return () => clearTimeout(timer);
    });

    $effect(() => {
      if (!this.#missing || this.#requested) return;

      this.#requested = true;
      void this.#request.mutate({});
    });
  }

  get sentences() {
    return this.#readable;
  }

  get written() {
    return Array.isNonEmptyReadonlyArray(this.#sentences);
  }

  get mentions() {
    return this.#mentions;
  }

  get ready() {
    return this.#known && (this.#mentionsRead || this.#waited);
  }
}

export const useStoriesBrief = () => new StoriesBriefData();
