import type { StarterMemory } from "./memory";
import type { ContinuityRow, DealtStarter } from "./types";
import { Array, Option } from "effect";
import { useEffect, useRef, useState } from "react";
import { useMe } from "@/hooks/useMe";
import { captureMobileEvent } from "@/lib/analytics";
import { useActiveMemberIds } from "@/lib/member";
import { dealStarters } from "./deal";
import { localDateKey } from "./localDate";
import {
  bumpShuffle,
  dismissConversation,
  dismissStarter,
  recordClick,
  recordDeal,
  recordImpressions,
} from "./memory";
import { rankUnfinishedConversations } from "./rankConversations";
import { STARTER_POOL } from "./starterPool";
import { useStarterMemory } from "./useStarterMemory";
import { useSuggestionSignals } from "./useSuggestionSignals";

const STARTER_WAIT_MS = 1000;

export type GithubHint = "connect" | "ask";

interface GithubHintOptions {
  codingEnabled: boolean;
  githubConnected: boolean;
  isAdminOrOwner: boolean;
}

const githubHintFor = ({
  codingEnabled,
  githubConnected,
  isAdminOrOwner,
}: GithubHintOptions): GithubHint | undefined => {
  if (!codingEnabled || githubConnected) return undefined;

  return isAdminOrOwner ? "connect" : "ask";
};

export interface AgentSuggestionsOptions {
  startersHidden: boolean;
  onPickStarter: (text: string) => void;
}

interface ReplaceDismissedOptions {
  survivors: ReadonlyArray<DealtStarter>;
  fresh: ReadonlyArray<DealtStarter>;
  position: number;
}

const replaceDismissed = ({ survivors, fresh, position }: ReplaceDismissedOptions) => {
  const survivorKeys = new Set(survivors.map((candidate) => candidate.key));
  const candidates = fresh.filter((candidate) => !survivorKeys.has(candidate.key));
  const survivorCategories = new Set(survivors.map((candidate) => candidate.category));
  const replacement =
    candidates.find((candidate) => !survivorCategories.has(candidate.category)) ?? candidates[0];
  if (replacement === undefined) return { next: survivors, replacement };

  const next = Option.getOrElse(Array.insertAt(survivors, position, replacement), () => [
    ...survivors,
    replacement,
  ]);

  return { next, replacement };
};

export const useAgentSuggestions = ({ startersHidden, onPickStarter }: AgentSuggestionsOptions) => {
  const { memberId } = useActiveMemberIds();
  const { isAdminOrOwner } = useMe();
  const signals = useSuggestionSignals();
  const [mountedAt] = useState(Date.now);
  const today = localDateKey(mountedAt);
  const memory = useStarterMemory({ memberId, now: mountedAt });
  const [waitExpired, setWaitExpired] = useState(false);
  const [deal, setDeal] = useState<ReadonlyArray<DealtStarter> | null>(null);
  const [settledAtMount] = useState(
    () => signals.continuityReady && signals.startersSettled && !startersHidden,
  );
  const impressedKey = useRef<string | null>(null);
  const reported = useRef(false);

  const ranked = rankUnfinishedConversations({
    rows: signals.continuityReady ? signals.candidates : [],
    favouriteIds: signals.favouriteIds,
    memory: memory.read(),
    now: mountedAt,
  });
  const startersReady = signals.startersSettled || waitExpired;
  const showContinuity = ranked.rows.length > 0;
  const starters = startersHidden ? null : deal;
  const settled = signals.continuityReady && starters !== null;
  const ready = settled || (waitExpired && (showContinuity || starters !== null));
  const dealKey = String(memory.read().shuffleCount);

  const dealFresh = (current: StarterMemory) => {
    const shownPullRequests = new Set(
      ranked.rows.flatMap((row) => (row.pullRequest === null ? [] : [row.pullRequest.number])),
    );

    return dealStarters({
      pool: STARTER_POOL,
      entities: {
        ...signals.entities,
        openPullRequests: signals.entities.openPullRequests.filter(
          (pullRequest) => !shownPullRequests.has(pullRequest.number),
        ),
      },
      memory: current,
      memberId,
      today,
      now: Date.now(),
    });
  };

  const dealNow = () => {
    const next = dealFresh(memory.read());

    memory.update((current) =>
      recordDeal({ memory: current, keys: next.map((starter) => starter.key), today }),
    );
    setDeal(next);
  };

  useEffect(() => {
    const timeout = setTimeout(() => setWaitExpired(true), STARTER_WAIT_MS);

    return () => clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (startersReady && deal === null) dealNow();
  });

  useEffect(() => {
    if (starters === null || !ready) return;

    const keys = starters.map((starter) => starter.key);
    const key = `${dealKey}:${keys.join(",")}`;
    if (impressedKey.current === key) return;

    impressedKey.current = key;
    memory.update((current) =>
      recordImpressions({ memory: current, keys, today, now: Date.now() }),
    );
  });

  useEffect(() => {
    if (reported.current || !(ready && (showContinuity || starters !== null))) return;

    reported.current = true;
    captureMobileEvent("empty_state_shown", {
      kind: "agents_new_conversation",
      continuity_count: ranked.rows.length,
      starter_count: starters?.length ?? 0,
    });
  });

  const shuffle = () => {
    memory.update(bumpShuffle);
    dealNow();
  };

  const pickStarter = (starter: DealtStarter) => {
    memory.update((current) => recordClick(current, starter.key));
    captureMobileEvent("agent_suggestion_clicked", {
      source: "starter",
      position: starter.position,
      starter_key: starter.key,
      category: starter.category,
    });
    onPickStarter(starter.text);
  };

  const dismissDealt = (starter: DealtStarter) => {
    memory.update((current) =>
      dismissStarter({ memory: current, key: starter.key, now: Date.now() }),
    );
    captureMobileEvent("agent_suggestion_dismissed", {
      source: "starter",
      position: starter.position,
      starter_key: starter.key,
      category: starter.category,
    });

    const survivors = (deal ?? []).filter((candidate) => candidate.key !== starter.key);
    const { next, replacement } = replaceDismissed({
      survivors,
      fresh: dealFresh(memory.read()),
      position: starter.position,
    });
    const keys = next.map((candidate) => candidate.key);

    memory.update((current) => {
      const dealt = recordDeal({ memory: current, keys, today });

      return replacement === undefined
        ? dealt
        : recordImpressions({ memory: dealt, keys: [replacement.key], today, now: Date.now() });
    });
    setDeal(next.map((candidate, position) => ({ ...candidate, position })));
  };

  const openRow = (row: ContinuityRow, position: number) =>
    captureMobileEvent("agent_suggestion_clicked", {
      source: "continuity",
      position,
      conversation_id: row.conversationId,
      reason: row.reason,
    });

  const dismissRow = (row: ContinuityRow, position: number) => {
    memory.update((current) =>
      dismissConversation({
        memory: current,
        conversationId: row.conversationId,
        lastMessageAt: row.lastMessageAt,
        now: Date.now(),
      }),
    );
    captureMobileEvent("agent_suggestion_dismissed", {
      source: "continuity",
      position,
      conversation_id: row.conversationId,
      reason: row.reason,
    });
  };

  return {
    ready,
    revealInstantly: settledAtMount,
    continuity: ranked.rows,
    hasMoreContinuity: ranked.hasMore,
    starters,
    githubHint: githubHintFor({
      codingEnabled: signals.codingEnabled,
      githubConnected: signals.githubConnected,
      isAdminOrOwner,
    }),
    shuffle,
    pickStarter,
    dismissStarter: dismissDealt,
    openRow,
    dismissRow,
  };
};
