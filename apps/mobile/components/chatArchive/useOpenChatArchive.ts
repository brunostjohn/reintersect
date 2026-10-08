import type { ChatArchiveHrefOptions } from "./archiveProvider";
import type { ChatArchiveOpenSource } from "./types";
import { useRouter } from "expo-router";
import { captureMobileEvent } from "@/lib/analytics";
import { chatArchiveHref } from "./archiveProvider";

export interface OpenChatArchiveOptions extends ChatArchiveHrefOptions {
  readonly source: ChatArchiveOpenSource;
}

export const useOpenChatArchive = () => {
  const router = useRouter();

  return ({ source, ...target }: OpenChatArchiveOptions) => {
    captureMobileEvent("import_archive_opened", { provider: target.provider, source });
    router.push(chatArchiveHref(target));
  };
};
