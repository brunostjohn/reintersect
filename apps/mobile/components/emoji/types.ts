import type { Emoji, EmojiCategory } from "@/lib/emoji/types";

export type CustomEmojiPickSurface = "reaction" | "status" | "composer";

export interface CustomEmojiItem {
  readonly id: string;
  readonly name: string;
  readonly aliases: ReadonlyArray<string>;
  readonly teamId: string | null;
  readonly uri: string | undefined;
}

export interface CustomEmojiCircle {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly emoji: string | null;
}

export interface CustomEmojiWorkspace {
  readonly id: string | undefined;
  readonly name: string;
  readonly logoUri: string | undefined;
}

export type CustomEmojiSectionIcon =
  | { readonly kind: "emoji"; readonly glyph: string }
  | {
      readonly kind: "logo";
      readonly id: string;
      readonly name: string;
      readonly uri: string | undefined;
    };

export type CustomEmojiSource =
  | { readonly kind: "workspace" }
  | { readonly kind: "circle"; readonly slug: string };

export interface CustomEmojiSection {
  readonly id: string;
  readonly label: string;
  readonly icon: CustomEmojiSectionIcon;
  readonly source: CustomEmojiSource;
  readonly items: ReadonlyArray<CustomEmojiItem>;
}

export type PickerCell =
  | { readonly kind: "standard"; readonly emoji: Emoji }
  | { readonly kind: "custom"; readonly item: CustomEmojiItem }
  | { readonly kind: "add"; readonly source: CustomEmojiSource };

export type EmojiPick =
  | { readonly kind: "standard"; readonly native: string }
  | { readonly kind: "custom"; readonly item: CustomEmojiItem };

export type PickerCategoryId = EmojiCategory | "recent" | "custom" | "search";

export interface PickerSection {
  readonly key: string;
  readonly categoryId: PickerCategoryId;
  readonly title: string;
  readonly icon?: CustomEmojiSectionIcon;
  readonly cells: ReadonlyArray<PickerCell>;
  readonly emptyLabel?: string;
}

export interface PickerSlot {
  readonly slot: number;
  readonly cell: PickerCell;
}

export type EmojiRow =
  | {
      readonly type: "header";
      readonly key: string;
      readonly categoryId: PickerCategoryId;
      readonly title: string;
      readonly icon?: CustomEmojiSectionIcon;
    }
  | {
      readonly type: "cells";
      readonly key: string;
      readonly categoryId: PickerCategoryId;
      readonly slots: ReadonlyArray<PickerSlot>;
    }
  | {
      readonly type: "empty";
      readonly key: string;
      readonly categoryId: PickerCategoryId;
      readonly label: string;
    };

export interface CategoryEntry {
  readonly categoryId: PickerCategoryId;
  readonly label: string;
}
