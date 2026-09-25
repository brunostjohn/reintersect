import { CustomEmoji as CustomEmojiBase } from "#isomorphic/index.ts";
import { createServerNode } from "#lib/server/index.ts";

export const CustomEmoji = createServerNode(CustomEmojiBase)();
