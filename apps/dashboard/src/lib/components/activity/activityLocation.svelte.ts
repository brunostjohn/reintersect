import type { ActivityEntry, ActivityTab } from "./types";
import { ActivityTierSchema } from "@reintersect/effect/schema";
import { Option, pipe, Schema } from "effect";
import { onMount } from "svelte";
import { afterNavigate, goto } from "$app/navigation";
import { navigating, page } from "$app/state";
import { activityHash } from "./activityHref";
import { activityArrivalOrigin } from "./activitySelection";

export const ACTIVITY_PATH = "/activity";

const ActivityOpenedFromSchema = Schema.Literal(
  "sidebar",
  "home_needs_line",
  "home_brief",
  "push",
  "keyboard",
);

export type ActivityOpenedFrom = typeof ActivityOpenedFromSchema.Type;

export interface ActivityLocationParams {
  readonly tab: ActivityTab;
  readonly item: string | null;
  readonly subject: string | null;
  readonly from: ActivityOpenedFrom | null;
}

export const readActivityLocation = (url: URL): ActivityLocationParams => {
  const params = url.searchParams;

  return {
    tab: Option.getOrElse(
      Schema.decodeUnknownOption(ActivityTierSchema)(params.get("tab")),
      (): ActivityTab => "needsYou",
    ),
    item: params.get("item"),
    subject: params.get("subject"),
    from: Option.getOrNull(
      Schema.decodeUnknownOption(ActivityOpenedFromSchema)(params.get("from")),
    ),
  };
};

const DocumentNavigationSchema = Schema.Struct({
  type: Schema.Literal("navigate", "reload", "back_forward"),
});

const documentNavigation = () =>
  pipe(
    Option.fromNullable(performance.getEntriesByType("navigation").at(0)),
    Option.flatMap((entry) => Schema.decodeUnknownOption(DocumentNavigationSchema)(entry.toJSON())),
    Option.map(({ type }) => type),
    Option.getOrUndefined,
  );

export const readActivityArrival = () =>
  activityArrivalOrigin({
    routerNavigation: navigating.type,
    documentNavigation: documentNavigation(),
  });

export interface ActivityHrefOptions {
  readonly tab: ActivityTab;
  readonly item: string | null;
  readonly hash: string;
}

export const activityHref = ({ tab, item, hash }: ActivityHrefOptions) => {
  const params = new URLSearchParams();

  if (tab !== "needsYou") params.set("tab", tab);
  if (item !== null) params.set("item", item);

  const query = params.toString();

  return `${ACTIVITY_PATH}${query === "" ? "" : `?${query}`}${hash}`;
};

const NAVIGATE = { keepFocus: true, noScroll: true } as const;

interface Landing {
  readonly id: string;
  readonly hash: string;
}

export interface ActivityLandOptions {
  readonly tab: ActivityTab;
  readonly item: string | null;
  readonly entry: ActivityEntry | undefined;
  readonly push?: boolean;
}

class ActivityLocation {
  #routerReady = false;
  #queued: (() => void) | undefined;
  #landing = $state<Landing | null>(null);
  #landedId = $state<string | null>(null);

  constructor() {
    onMount(() => {
      if (navigating.type === null) this.#settleRouter();
    });
    afterNavigate(() => this.#settleRouter());

    $effect(() => {
      const landing = this.#landing;

      if (landing !== null && page.url.hash === landing.hash) this.#landedId = landing.id;
    });
  }

  #settleRouter() {
    const queued = this.#queued;

    this.#routerReady = true;
    this.#queued = undefined;
    queued?.();
  }

  #write(navigate: () => void) {
    if (this.#routerReady) navigate();
    else this.#queued = navigate;
  }

  landed(id: string | null) {
    const landing = this.#landing;

    return landing === null || landing.id !== id || this.#landedId === landing.id;
  }

  land({ tab, item, entry, push = false }: ActivityLandOptions) {
    const hash = entry ? activityHash(entry) : "";
    const options = { tab, item, hash };

    if (push) this.push(options);
    else this.replace(options);

    this.#landing =
      item !== null && hash !== "" && page.url.hash !== hash ? { id: item, hash } : null;
  }

  get pushedItem() {
    return page.state.activityItem;
  }

  replace(options: ActivityHrefOptions) {
    this.#write(
      () =>
        void goto(activityHref(options), { ...NAVIGATE, replaceState: true, state: page.state }),
    );
  }

  push(options: ActivityHrefOptions) {
    this.#write(
      () =>
        void goto(activityHref(options), {
          ...NAVIGATE,
          state: { ...page.state, activityItem: options.item ?? undefined },
        }),
    );
  }
}

export const useActivityLocation = () => new ActivityLocation();
