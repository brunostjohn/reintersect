import { Mention as MentionBase } from "@/isomorphic";
import { createServerNode } from "@/lib/server";

export const Mention = createServerNode(MentionBase)();
