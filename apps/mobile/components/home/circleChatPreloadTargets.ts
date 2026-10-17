import type { CircleChatReadTarget } from "@/components/circleChat/circleChatPreload";
import type { CircleSignal } from "@/components/circlesAll/circleSignals";
import { Array } from "effect";
import {
  circleChatOpenTarget,
  isPreloadableChatCircle,
} from "@/components/circleChat/circleChatOpenTarget";
import { likelyCircles } from "@/lib/prefetch/circleLikelihood";

interface PreloadCirclesOptions<S extends CircleSignal> {
  readonly circles: ReadonlyArray<S>;
  readonly chatEnabled: boolean;
}

export const circleChatPreloadCircles = <S extends CircleSignal>({
  circles,
  chatEnabled,
}: PreloadCirclesOptions<S>) =>
  chatEnabled
    ? Array.dedupeWith(
        Array.filter(likelyCircles(circles), isPreloadableChatCircle),
        (first: S, second: S) => first.teamId === second.teamId,
      )
    : [];

export const circleChatPreloadTargets = <S extends CircleSignal>(
  options: PreloadCirclesOptions<S>,
) => Array.map(circleChatPreloadCircles(options), circleChatOpenTarget);

export const preloadTargetKey = ({ teamId, readEntryId, landing }: CircleChatReadTarget) =>
  `${teamId}:${readEntryId ?? ""}:${landing ? 1 : 0}`;

export const preloadTargetsKey = (targets: ReadonlyArray<CircleChatReadTarget>) =>
  Array.map(targets, preloadTargetKey).join("|");

interface HeldTargetsOptions {
  readonly focused: boolean;
  readonly held: ReadonlyArray<CircleChatReadTarget>;
  readonly targets: ReadonlyArray<CircleChatReadTarget>;
}

export const nextHeldTargets = ({ focused, held, targets }: HeldTargetsOptions) =>
  focused && preloadTargetsKey(held) !== preloadTargetsKey(targets) ? targets : held;
