import type { ApiKeyFilters } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useEffect, useState } from "react";
import { useMyMemberId } from "@/lib/member";
import {
  countApiKeyRows,
  deriveApiKeyRow,
  filterApiKeyRows,
  nextApiKeyExpiryAt,
  scopeApiKeysToMember,
} from "./apiKeyRows";

const MAX_TIMEOUT_MS = 2_147_483_647;

export const useApiKeyRows = (filters: ApiKeyFilters) => {
  const myMemberId = useMyMemberId();
  const [now, setNow] = useState(Date.now);
  const [rows, details] = useQuery(queries.developer.apiKeys({}));
  const sources = scopeApiKeysToMember(rows ?? [], myMemberId);
  const keys = Array.map(sources, (source) => deriveApiKeyRow(source, now));
  const nextExpiryAt = nextApiKeyExpiryAt(sources, now);

  useEffect(() => {
    if (nextExpiryAt === null) return undefined;

    const delay = Math.min(Math.max(nextExpiryAt - Date.now() + 1, 0), MAX_TIMEOUT_MS);
    const timer = setTimeout(() => setNow(Date.now()), delay);

    return () => clearTimeout(timer);
  }, [nextExpiryAt]);

  return {
    keys,
    visible: filterApiKeyRows(keys, filters),
    counts: countApiKeyRows(keys),
    loading: details.type === "unknown" && keys.length === 0,
    failed: details.type === "error" && keys.length === 0,
  };
};
