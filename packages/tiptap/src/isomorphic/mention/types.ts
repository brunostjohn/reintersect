import type { Suggestion } from "@tiptap/suggestion";
import type { Mentionable } from "./attrs";

export type { Mentionable } from "./attrs";

/** Svelte contexts map forwarded from the editor into the mention node + popup. */
export type MentionContexts = Map<unknown, unknown>;

export interface MentionNodeAttrs {
  /**
   * The identifier for the selected item that was mentioned, stored as a `data-id`
   * attribute.
   */
  id: string | null;
  /**
   * The label to be rendered by the editor as the displayed text for this mentioned
   * item, if provided. Stored as a `data-label` attribute. See `renderLabel`.
   */
  text?: string | null;
  /**
   * The type of item that was mentioned, stored as a `data-item-type` attribute.
   * Every valid mention carries this discriminant. Missing or null values are malformed mention
   * data and must not be interpreted as a person mention.
   * @example "person"
   * @example "circle"
   * @example "post"
   */
  itemType: Mentionable;
  /** Optional emoji persisted for circle-style mention visuals. */
  emoji?: string | null;
  /** Optional parent label persisted for hierarchical mention visuals. */
  contextLabel?: string | null;
}

export interface MentionSuggestionItem {
  id: string;
  type: Mentionable;
  text: string;
  imageUrl?: string | null;
  emoji?: string | null;
  contextLabel?: string | null;
  subtitle?: string | null;
}

export interface MentionOptions<
  Item = MentionSuggestionItem,
  SelectedItem = MentionSuggestionItem,
> {
  /**
   * The HTML attributes for a mention node.
   * @default {}
   * @example { class: 'foo' }
   */
  HTMLAttributes: Record<string, any>;
  /**
   * Svelte contexts forwarded from the editor (set per-preset via
   * `Mention.configure({ contexts })`). Carries the mention adapter context.
   */
  contexts?: MentionContexts;
  /**
   * Factory that receives the forwarded {@link MentionContexts} and returns the
   * suggestion render lifecycle. Invoked by the suggestion plugin on start.
   * @default undefined
   */
  renderSuggestion?: (
    contexts: MentionContexts,
  ) => ReturnType<NonNullable<Parameters<typeof Suggestion<Item, SelectedItem>>[0]["render"]>>;
}
