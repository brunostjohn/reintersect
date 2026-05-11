import type { Suggestion } from "@tiptap/suggestion";

export type Mentionable = "person" | "circle" | "conversation";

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
   * @default "person"
   * @example "person"
   * @example "circle"
   * @example "conversation"
   */
  itemType?: Mentionable | null;
}

export interface MentionSuggestionItem {
  id: string;
  type: Mentionable;
  text: string;
  imageUrl?: string | null;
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
   * Whether to delete the trigger character with backspace.
   * @default false
   */
  deleteTriggerWithBackspace: boolean;
  /**
   * Render the suggestion component.
   * @default undefined
   */
  renderSuggestion?: Parameters<typeof Suggestion<Item, SelectedItem>>[0]["render"];
}
