import type { ChatFileUpload } from "./types";
import { getContext, setContext } from "svelte";

const CHAT_FILE_UPLOAD_KEY = Symbol("chatFileUpload");

export const provideChatFileUpload = (upload: ChatFileUpload) =>
  setContext<ChatFileUpload>(CHAT_FILE_UPLOAD_KEY, upload);

export const useChatFileUpload = () => {
  const upload = getContext<ChatFileUpload | undefined>(CHAT_FILE_UPLOAD_KEY);
  if (upload === undefined) throw new Error("Chat file upload context not found");

  return upload;
};
