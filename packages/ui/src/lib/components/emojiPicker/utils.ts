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

export const getEmojiCategoryPrettyName = (id: PickerCategoryId) => {
  switch (id) {
    case "custom":
      return "Custom";
    case "people":
      return "Smileys & People";
    case "nature":
      return "Animals & Nature";
    case "foods":
      return "Food & Drink";
    case "activity":
      return "Activity";
    case "places":
      return "Travel & Places";
    case "objects":
      return "Objects";
    case "symbols":
      return "Symbols";
    case "flags":
      return "Flags";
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
