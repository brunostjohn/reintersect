import type { TurnChainItem, TurnSegment } from "@/lib/agents/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useEffect, useRef, useState } from "react";
import { loadedChains } from "@/components/agents/transcript/sightings";
import { mergeChainItems, persistedChainItems } from "@/lib/agents/chainItems";
import { connectorItemsOf, isWaitingConnectorStatus } from "@/lib/agents/connectorItems";

const ITEMS_TTL = "5m";

const NO_ITEMS: readonly TurnChainItem[] = [];

const isRemote = (segment: TurnSegment) =>
  segment.persisted && segment.itemCount > segment.items.length;

interface HeldOpenOptions {
  readonly wantOpen: boolean;
  readonly loaded: boolean;
  readonly loadedBefore: boolean;
}

const useHeldOpen = ({ wantOpen, loaded, loadedBefore }: HeldOpenOptions) => {
  const [heldOpen, setHeldOpen] = useState(() => wantOpen && loadedBefore);

  if (heldOpen && !wantOpen) setHeldOpen(false);
  if (!heldOpen && wantOpen && loaded) setHeldOpen(true);

  return wantOpen && (loaded || heldOpen);
};

interface ChainItemsOptions {
  readonly conversationId: string;
  readonly segment: TurnSegment;
  readonly active: boolean;
  readonly wantOpen: boolean;
  readonly chainKey: string;
}

export const useChainItems = ({
  conversationId,
  segment,
  active,
  wantOpen,
  chainKey,
}: ChainItemsOptions) => {
  const remote = isRemote(segment);
  const [loadedBefore] = useState(() => loadedChains.has(chainKey));
  const [queried, setQueried] = useState(() => remote && loadedBefore);

  if (remote && (wantOpen || active) && !queried) setQueried(true);

  const [persistedRows, details] = useQuery(
    remote && queried
      ? queries.ai.chainItems({ conversationId, segmentId: segment.id })
      : undefined,
    { ttl: ITEMS_TTL },
  );
  const handedOver = useRef(NO_ITEMS);

  useEffect(() => {
    if (segment.items.length > 0) handedOver.current = segment.items;
  }, [segment.items]);

  const items = mergeChainItems(
    segment.persisted ? handedOver.current : NO_ITEMS,
    persistedChainItems(persistedRows ?? []),
    segment.items,
  );
  const error = details?.type === "error" ? details : undefined;
  const needsInteraction =
    active &&
    items.some(({ part }) =>
      connectorItemsOf(part).some(
        ({ status }) => isWaitingConnectorStatus(status) || status === "connection-required",
      ),
    );
  const reveal = wantOpen || needsInteraction;
  const settled = queried && details !== undefined && details.type !== "unknown";
  const loaded = !remote || settled || items.length >= segment.itemCount;
  const open = useHeldOpen({ wantOpen: reveal, loaded, loadedBefore });

  useEffect(() => {
    if (remote && settled) loadedChains.mark(chainKey);
  }, [remote, settled, chainKey]);

  return { items, open, loading: reveal && !open, error };
};
