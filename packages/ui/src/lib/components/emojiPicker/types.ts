export interface EmojiMartData {
  categories: Category[];
  emojis: { [key: string]: Emoji };
  aliases: { [key: string]: string };
  sheet: Sheet;
}

export interface Category {
  id: EmojiCategory;
  emojis: string[];
}

export type EmojiCategory =
  | "people"
  | "nature"
  | "foods"
  | "activity"
  | "places"
  | "objects"
  | "symbols"
  | "flags";

export interface Emoji {
  id: string;
  name: string;
  keywords: string[];
  skins: Skin[];
  version: number;
  emoticons?: string[];
}

export interface Skin {
  unified: string;
  native: string;
  x?: number;
  y?: number;
}

export interface Sheet {
  cols: number;
  rows: number;
}

export interface CustomEmojiPickerItem {
  readonly id: string;
  readonly name: string;
  readonly aliases: ReadonlyArray<string>;
  readonly src?: string;
  readonly srcset?: string;
  readonly animated: boolean;
}

export type CustomEmojiPickerSectionIcon =
  | { readonly kind: "emoji"; readonly glyph: string }
  | {
      readonly kind: "avatar";
      readonly id: string;
      readonly name: string;
      readonly src?: string;
      readonly srcset?: string;
    };

export type CustomEmojiPickerSectionSource =
  | { readonly kind: "workspace" }
  | { readonly kind: "circle"; readonly teamId: string };

export interface CustomEmojiPickerSection {
  readonly id: string;
  readonly label: string;
  readonly icon: CustomEmojiPickerSectionIcon;
  readonly source: CustomEmojiPickerSectionSource;
  readonly addable: boolean;
  readonly items: ReadonlyArray<CustomEmojiPickerItem>;
}

export interface CustomEmojiPickerProps {
  readonly sections: ReadonlyArray<CustomEmojiPickerSection>;
  readonly onSelect: (item: CustomEmojiPickerItem) => void;
  readonly onAdd?: (source: CustomEmojiPickerSectionSource) => void;
}

export type PickerCell =
  | { readonly kind: "standard"; readonly emoji: Emoji }
  | { readonly kind: "custom"; readonly item: CustomEmojiPickerItem }
  | { readonly kind: "add"; readonly source: CustomEmojiPickerSectionSource };

export type PickerCategoryId = EmojiCategory | "custom";
