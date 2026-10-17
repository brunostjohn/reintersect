import { useState } from "react";
import { sameWithin } from "@/components/lists/rowEquality";

const ITEMS_DEPTH = 4;

const sameItems = sameWithin(ITEMS_DEPTH);

export const useStableItems = <T>(items: ReadonlyArray<T>) => {
  const [held, setHeld] = useState(items);

  if (held === items || sameItems(held, items)) return held;

  setHeld(items);

  return items;
};
