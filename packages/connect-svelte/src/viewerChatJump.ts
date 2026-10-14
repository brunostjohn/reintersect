import type { ViewerChatJump } from "./types";
import { getContext, setContext } from "svelte";

const VIEWER_CHAT_JUMP_KEY = Symbol("viewerChatJump");

export const provideViewerChatJump = (jump: ViewerChatJump) =>
  setContext(VIEWER_CHAT_JUMP_KEY, jump);

export const useViewerChatJump = () => getContext<ViewerChatJump | undefined>(VIEWER_CHAT_JUMP_KEY);
