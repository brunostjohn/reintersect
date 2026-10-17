import type { HomeCircleRef } from "./types";
import { Option } from "effect";
import { useRouter } from "expo-router";
import { conversationRouteId, rememberConversationCircle } from "@/lib/routeSeeds";
import { redirectUrlToRoute } from "@/lib/routes";

export const NEEDS_YOU_HREF = "/activity?from=home_needs_line";

export const useOpenHomeHref = () => {
  const router = useRouter();

  return (href: string, circle: HomeCircleRef | null = null) => {
    const route = redirectUrlToRoute(href);

    if (route === null) return;

    const postId = conversationRouteId(route);

    if (circle !== null && Option.isSome(postId)) rememberConversationCircle(postId.value, circle);
    router.push(route);
  };
};
