import { Option, Schema } from "effect";
import { PersistedState } from "runed";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";

export const STORIES_VIEWS = ["timeline", "list"] as const;

export const StoriesViewSchema = Schema.Literal(...STORIES_VIEWS);

export type StoriesView = typeof StoriesViewSchema.Type;

export const STORIES_VIEW_PARAM = "view";

export const STORIES_TIMELINE_MIN_WIDTH_PX = 48 * 16;

export const STORIES_VIEW_STORAGE_PREFIX = "reintersect::preferences::stories-view";

export const storiesViewStorageKey = (userId: string) =>
  `${STORIES_VIEW_STORAGE_PREFIX}::${userId}`;

const decodeStoriesView = Schema.decodeUnknownOption(StoriesViewSchema);

export const storiesViewFrom = (params: URLSearchParams) =>
  decodeStoriesView(params.get(STORIES_VIEW_PARAM));

export const withStoriesView = (url: URL, view: StoriesView) => {
  const next = new URL(url);

  next.searchParams.set(STORIES_VIEW_PARAM, view);
  next.hash = "";

  return next;
};

const measured = Option.liftPredicate((width: number) => width > 0);

export const storiesViewForWidth = (width: number) =>
  Option.map(measured(width), (known) =>
    known >= STORIES_TIMELINE_MIN_WIDTH_PX ? "timeline" : "list",
  );

interface ResolveStoriesViewOptions {
  readonly param: Option.Option<StoriesView>;
  readonly saved: Option.Option<StoriesView>;
  readonly fallback: () => Option.Option<StoriesView>;
}

export const resolveStoriesView = ({ param, saved, fallback }: ResolveStoriesViewOptions) =>
  param.pipe(
    Option.orElse(() => saved),
    Option.orElse(fallback),
  );

class StoriesViewChoice {
  readonly #stored: PersistedState<unknown>;
  readonly #width: () => number;
  #fallback = Option.none<StoriesView>();

  constructor(userId: string, width: () => number) {
    this.#stored = new PersistedState<unknown>(storiesViewStorageKey(userId), null);
    this.#width = width;
  }

  #widthFallback = () => {
    if (Option.isNone(this.#fallback)) this.#fallback = storiesViewForWidth(this.#width());

    return this.#fallback;
  };

  get saved() {
    return decodeStoriesView(this.#stored.current);
  }

  get current() {
    return Option.getOrUndefined(
      resolveStoriesView({
        param: storiesViewFrom(page.url.searchParams),
        saved: this.saved,
        fallback: this.#widthFallback,
      }),
    );
  }

  choose = (view: StoriesView) => {
    if (view === this.current) return;

    this.#stored.current = view;
    analytics.capture("stories_view_changed", { view });

    if (Option.isNone(storiesViewFrom(page.url.searchParams))) return;

    void goto(withStoriesView(page.url, view), {
      replaceState: true,
      noScroll: true,
      keepFocus: true,
    });
  };
}

export const useStoriesView = (width: () => number) =>
  new StoriesViewChoice(useAuthContext().userId, width);
