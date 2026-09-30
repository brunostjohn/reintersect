import type { CallSeams } from "./types";
import { getContext, setContext } from "svelte";

const CALL_SEAMS_CTX_KEY = "callSeams";

const NO_SEAMS: CallSeams = {};

export const provideCallSeams = (seams: () => CallSeams) =>
  setContext(CALL_SEAMS_CTX_KEY, {
    get onRetry() {
      return seams().onRetry;
    },
    get onEnd() {
      return seams().onEnd;
    },
  } satisfies CallSeams);

export const useCallSeams = () => getContext<CallSeams | undefined>(CALL_SEAMS_CTX_KEY) ?? NO_SEAMS;
