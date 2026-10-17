import type { ConversationType } from "@reintersect/database/browser";
import type { Href } from "expo-router";
import { Array, Option, Schema } from "effect";

const ROUTE_SEED_LIMIT = 24;

export interface ConversationSeed {
  readonly teamId: string;
  readonly slug: string;
  readonly circleName: string;
  readonly circleEmoji: string;
  readonly chat?: boolean;
}

export interface AgentSeed {
  readonly title: string | null;
  readonly conversationType?: ConversationType;
}

export interface SeedCircle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly chat?: boolean;
}

export const createRouteSeeds = <T>() => {
  const state = { seeds: new Map<string, T>() };
  const without = (id: string) => Array.filter([...state.seeds], ([key]) => key !== id);

  return {
    remember: (id: string, seed: T) => {
      state.seeds = new Map(
        Array.takeRight([...without(id), [id, seed] as const], ROUTE_SEED_LIMIT),
      );
    },
    get: (id: string) => state.seeds.get(id),
    forget: (id: string) => {
      if (state.seeds.has(id)) state.seeds = new Map(without(id));
    },
  };
};

export const conversationSeeds = createRouteSeeds<ConversationSeed>();

export const agentSeeds = createRouteSeeds<AgentSeed>();

export const rememberConversationCircle = (postId: string, circle: SeedCircle) =>
  conversationSeeds.remember(postId, {
    teamId: circle.id,
    slug: circle.slug,
    circleName: circle.name,
    circleEmoji: circle.emoji,
    chat: circle.chat,
  });

const ConversationRoute = Schema.Struct({
  pathname: Schema.Literal("/conversation/[id]"),
  params: Schema.Struct({ id: Schema.String }),
});

export const conversationRouteId = (route: Href) =>
  Option.map(Schema.decodeUnknownOption(ConversationRoute)(route), ({ params }) => params.id);
