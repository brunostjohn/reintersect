import type { Component as SvelteComponent } from "svelte";
import type { PickerCategoryId } from "#lib/components/emojiPicker/types.js";
import Activity from "@lucide/svelte/icons/activity";
import Box from "@lucide/svelte/icons/box";
import Component from "@lucide/svelte/icons/component";
import Flag from "@lucide/svelte/icons/flag";
import Leaf from "@lucide/svelte/icons/leaf";
import MapPin from "@lucide/svelte/icons/map-pin";
import Sticker from "@lucide/svelte/icons/sticker";
import UserRound from "@lucide/svelte/icons/user-round";
import Utensils from "@lucide/svelte/icons/utensils";
import { m } from "@reintersect/copy/messages";

export const getEmojiCategoryPrettyName = (id: PickerCategoryId) => {
  switch (id) {
    case "custom":
      return m.ui_emoji_picker_category_custom();
    case "people":
      return m.ui_emoji_picker_category_people();
    case "nature":
      return m.ui_emoji_picker_category_nature();
    case "foods":
      return m.ui_emoji_picker_category_foods();
    case "activity":
      return m.ui_emoji_picker_category_activity();
    case "places":
      return m.ui_emoji_picker_category_places();
    case "objects":
      return m.ui_emoji_picker_category_objects();
    case "symbols":
      return m.ui_emoji_picker_category_symbols();
    case "flags":
      return m.ui_emoji_picker_category_flags();
  }
};

export const getEmojiCategoryIcon = (id: PickerCategoryId) => {
  switch (id) {
    case "custom":
      return Sticker as SvelteComponent;
    case "people":
      return UserRound as SvelteComponent;
    case "nature":
      return Leaf as SvelteComponent;
    case "foods":
      return Utensils as SvelteComponent;
    case "activity":
      return Activity as SvelteComponent;
    case "places":
      return MapPin as SvelteComponent;
    case "objects":
      return Box as SvelteComponent;
    case "symbols":
      return Component as SvelteComponent;
    case "flags":
      return Flag as SvelteComponent;
  }
};
