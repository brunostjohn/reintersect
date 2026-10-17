import { useQuery } from "@tanstack/react-query";
import { Effect, Schema } from "effect";
import { parseStoryboard } from "./storyboard";

class StoryboardLoadError extends Schema.TaggedError<StoryboardLoadError>()(
  "StoryboardLoadError",
  {},
) {}

const loadStoryboard = (uri: string) =>
  Effect.tryPromise({
    try: async (signal) => {
      const response = await fetch(uri, { signal });
      if (!response.ok) throw new Error(String(response.status));

      return response.text();
    },
    catch: () => new StoryboardLoadError(),
  }).pipe(Effect.map(parseStoryboard), Effect.withSpan("chatTray.loadStoryboard"));

export const useStoryboard = (uri: string | null) => {
  const storyboard = useQuery({
    enabled: uri !== null,
    queryKey: ["videoStoryboard", uri],
    queryFn: ({ signal }) =>
      uri === null ? [] : Effect.runPromise(loadStoryboard(uri), { signal }),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

  return storyboard.data ?? [];
};
