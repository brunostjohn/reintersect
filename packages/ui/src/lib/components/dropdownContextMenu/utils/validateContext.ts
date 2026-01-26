import { getContext } from "svelte";
import { contextMenuContextKey, dropdownMenuContextKey } from "./contextKeys";

export const whichOne = () => {
  const dropdownMenuContext = getContext(dropdownMenuContextKey);
  const contextMenuContext = getContext(contextMenuContextKey);

  if (dropdownMenuContext && contextMenuContext) {
    throw new Error("DropdownMenu and ContextMenu cannot be used together");
  }

  if (dropdownMenuContext) {
    return "dropdownMenu";
  }

  if (contextMenuContext) {
    return "contextMenu";
  }

  throw new Error("DropdownMenu or ContextMenu must be used");
};
