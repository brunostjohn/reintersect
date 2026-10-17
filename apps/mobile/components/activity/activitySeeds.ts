import type { Href } from "expo-router";
import type { ActivityEntry } from "./types";
import { Option } from "effect";
import { agentSeeds, conversationRouteId, rememberConversationCircle } from "@/lib/routeSeeds";

export const rememberActivitySeeds = (entry: ActivityEntry, href: Href) => {
  const { circle, agentKind } = entry;
  const postId = conversationRouteId(href);

  if (circle !== null && Option.isSome(postId)) rememberConversationCircle(postId.value, circle);
  if (entry.subjectKind === "agentChat" && agentKind !== null) {
    agentSeeds.remember(entry.subjectId, { title: entry.title, conversationType: agentKind });
  }
};
