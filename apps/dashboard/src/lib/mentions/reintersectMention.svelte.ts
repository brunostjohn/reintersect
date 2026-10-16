import type { MentionPinnedItem, TiptapController } from "@reintersect/tiptap-svelte";
import type { ReintersectMentionSurface } from "$lib/analytics";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import {
  mentionsReintersect,
  REINTERSECT_MENTION_ID,
  REINTERSECT_MENTION_TEXT,
} from "@reintersect/tiptap/isomorphic";
import { setMentionPinnedItems } from "@reintersect/tiptap-svelte";
import { Effect } from "effect";
import { analytics } from "$lib/analytics";
import { useModelProviderGate } from "$lib/components/agents/hooks";
import { appMentionItemsOf } from "$lib/components/editor/adapters/integrationAppMentions";
import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { useAgentNoun } from "$lib/preferences";

export interface ReintersectMentionOptions {
  readonly surface: ReintersectMentionSurface;
  readonly editing?: boolean;
  readonly hidden?: () => boolean;
  readonly resolved?: () => boolean;
}

export class ReintersectMentionItems {
  readonly #surface: ReintersectMentionSurface;
  readonly #editing: boolean;
  readonly #flag;
  readonly #gate;
  readonly #subtitle;
  readonly #keywords;
  readonly #items;
  readonly #availability;

  constructor({
    surface,
    editing = false,
    hidden = () => false,
    resolved = () => true,
  }: ReintersectMentionOptions) {
    const noun = useAgentNoun();

    this.#surface = surface;
    this.#editing = editing;
    this.#flag = useFeatureFlag(
      () => CIRCLE_AGENT_FLAG,
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#gate = useModelProviderGate();
    this.#subtitle = $derived.by(() => {
      if (this.#gate.blockedBy === "none") return m.mentions_reintersect_subtitle_no_model();
      if (this.#gate.blockedBy === "stale") return m.mentions_reintersect_subtitle_stale();
      return m.mentions_reintersect_subtitle();
    });
    this.#keywords = $derived([noun.lower, noun.lowerPlural]);
    this.#items = $derived.by((): readonly MentionPinnedItem[] => {
      if (!this.enabled || hidden()) return [];

      return [
        {
          id: REINTERSECT_MENTION_ID,
          type: "reintersect",
          text: REINTERSECT_MENTION_TEXT,
          subtitle: this.#subtitle,
          keywords: this.#keywords,
        },
      ];
    });
    this.#availability = $derived.by(() => {
      if (!(this.#flag.flagResolved && resolved())) return undefined;

      return this.#items.length > 0 ? "available" : "unavailable";
    });
  }

  get enabled() {
    return this.#flag.flagValue;
  }

  get modelReady() {
    return this.#gate.blockedBy === undefined;
  }

  get subtitle() {
    return this.#subtitle;
  }

  get keywords() {
    return this.#keywords;
  }

  get items() {
    return this.#items;
  }

  get availability() {
    return this.#availability;
  }

  readonly onInserted = (item: MentionPinnedItem, method: "picked" | "typed") => {
    if (item.type !== "reintersect") return;

    const properties = {
      mention_surface: this.#surface,
      editing: this.#editing,
      model_ready: this.modelReady,
      method,
    };

    Effect.try(() => analytics.capture("reintersect_mention_inserted", properties)).pipe(
      Effect.ignore,
      Effect.runSync,
    );
  };
}

export const provideReintersectMention = (options: ReintersectMentionOptions) => {
  const reintersect = new ReintersectMentionItems(options);
  const apps = useIntegrationInstalledApps();
  const appItems = $derived(appMentionItemsOf(apps?.apps ?? []));
  const items = $derived(
    appItems.length === 0 ? reintersect.items : [...reintersect.items, ...appItems],
  );

  setMentionPinnedItems({
    get items() {
      return items;
    },
    onInserted: reintersect.onInserted,
  });

  return reintersect;
};

export const sealMentionPinnedItems = () => {
  setMentionPinnedItems({ items: [] });
};

export const useReintersectMentioned = (controller: Pick<TiptapController, "derived">) =>
  controller.derived((editor) => mentionsReintersect(editor.state.doc.toJSON()));
