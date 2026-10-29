import { queries } from "@reintersect/zero";
import { type StoryReader, storyUnreadCount } from "@reintersect/zero/helpers";
import { Option } from "effect";
import { useZeroQuery } from "$lib/components/zero";

const ALWAYS = () => true;

export const useStoryReader = (enabled: () => boolean = ALWAYS) => {
  const query = useZeroQuery(() => (enabled() ? queries.stories.reader() : undefined));
  const reader = $derived(
    Option.map(
      Option.fromNullable(query.current),
      ({ id, createdAt }): StoryReader => ({ memberId: id, joinedAt: createdAt }),
    ),
  );

  return {
    get current() {
      return reader;
    },
  };
};

export const useStoryUnreadCount = (enabled: () => boolean) => {
  const reader = useStoryReader(enabled);
  const stories = useZeroQuery(() => (enabled() ? queries.stories.unreadCount() : undefined));
  const count = $derived(
    Option.match(reader.current, {
      onNone: () => 0,
      onSome: (known) => storyUnreadCount({ stories: stories.current ?? [], reader: known }),
    }),
  );

  return {
    get current() {
      return count;
    },
  };
};
