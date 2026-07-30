import { Mention as MentionBase } from "#isomorphic/index.ts";
import { createServerNode } from "#lib/server/index.ts";

export const Mention = createServerNode(MentionBase)();
