import { Activity, MapPin, Leaf, Utensils, UserRound, Box, Component, Flag } from "lucide-svelte";
import type { Category } from "./types";

export const getEmojiCategoryPrettyName = ({ id }: Category) => {
  switch (id) {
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

export const getEmojiCategoryIcon = ({ id }: Category) => {
  switch (id) {
    case "people":
      return UserRound;
    case "nature":
      return Leaf;
    case "foods":
      return Utensils;
    case "activity":
      return Activity;
    case "places":
      return MapPin;
    case "objects":
      return Box;
    case "symbols":
      return Component;
    case "flags":
      return Flag;
  }
};
