import { getContext, setContext } from "svelte";
import { useOpenAppInvocations } from "./openAppInvocations.svelte";

const BOARD_APP_INVOCATIONS_KEY = Symbol("board-app-invocations");

type OpenAppInvocations = ReturnType<typeof useOpenAppInvocations>;

export const provideBoardAppInvocations = (teamId: () => string) =>
  setContext<OpenAppInvocations>(
    BOARD_APP_INVOCATIONS_KEY,
    useOpenAppInvocations(() => ({ teamId: teamId() })),
  );

export const useBoardAppInvocations = () =>
  getContext<OpenAppInvocations | undefined>(BOARD_APP_INVOCATIONS_KEY);
