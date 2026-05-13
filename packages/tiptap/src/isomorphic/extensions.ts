import type { Extensions } from "@tiptap/core";
import type { TiptapContentType } from "./contentTypes";

export interface BaseExtensionOptions {
  type: TiptapContentType;
}

export const getBaseExtensions = (_options: BaseExtensionOptions): Extensions => [];
