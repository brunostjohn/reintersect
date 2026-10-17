import { Array, Equivalence } from "effect";
import { useSyncExternalStore } from "react";

export interface RouteSnapshot {
  readonly pathname: string;
  readonly segments: ReadonlyArray<string>;
  readonly view?: string | undefined;
}

type RouteSelection = string | number | boolean | null | undefined;

const sameSegments = Array.getEquivalence(Equivalence.string);

const latest: { current: RouteSnapshot } = { current: { pathname: "", segments: [] } };

const listeners = new Set<() => void>();

export const readRouteSnapshot = () => latest.current;

export const subscribeRouteSnapshot = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const publishRouteSnapshot = (next: RouteSnapshot) => {
  const { pathname, segments, view } = latest.current;

  if (pathname === next.pathname && view === next.view && sameSegments(segments, next.segments)) {
    return;
  }

  latest.current = next;
  for (const listener of listeners) listener();
};

export const useRouteSelector = <T extends RouteSelection>(select: (route: RouteSnapshot) => T) =>
  useSyncExternalStore(subscribeRouteSnapshot, () => select(latest.current));
