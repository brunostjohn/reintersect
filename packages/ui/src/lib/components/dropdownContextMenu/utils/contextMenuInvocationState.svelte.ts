import type { ContextMenuInvocation, ContextMenuInvocationState } from "./contextMenuInvocation";

export const createContextMenuInvocationState = (): ContextMenuInvocationState => {
  let current = $state.raw<ContextMenuInvocation | null>(null);

  return {
    get current() {
      return current;
    },
    clear: () => {
      current = null;
    },
    setCurrent: (invocation) => {
      current = invocation;
    },
  };
};
