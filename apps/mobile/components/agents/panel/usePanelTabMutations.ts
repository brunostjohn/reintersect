import type { MutatorResult } from "@reintersect/database/zero";
import type { AddPanelTabArgsSchema } from "@reintersect/zero/mutations";
import type { ReorderIntent } from "./types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { showToast } from "@/lib/toast";

type AddPanelTabArgs = typeof AddPanelTabArgsSchema.Type;

const settle = (mutation: MutatorResult, failure: string) => {
  awaitAgentMutation(mutation).catch((error: unknown) => {
    captureException(error);
    showToast({ title: failure, kind: "error" });
  });
};

export const usePanelTabMutations = () => {
  const zero = useZero();

  return {
    add: (args: AddPanelTabArgs) =>
      settle(zero.mutate(mutators.panelTab.add(args)), m.agents_panel_open_tab_failed()),
    remove: (id: string) =>
      settle(zero.mutate(mutators.panelTab.remove({ id })), m.agents_panel_close_tab_failed()),
    rename: (id: string, title: string) =>
      settle(
        zero.mutate(mutators.panelTab.rename({ id, title })),
        m.agents_panel_rename_tab_failed(),
      ),
    reorder: (intent: ReorderIntent) =>
      settle(zero.mutate(mutators.panelTab.reorder(intent)), m.agents_panel_move_tab_failed()),
  };
};
