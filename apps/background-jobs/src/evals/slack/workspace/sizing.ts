import type { WorkspaceChannelCount } from "#evals/slack/workspace/types";
import { Array, Order, pipe } from "effect";

interface SizeProfile {
  readonly companyWide: number;
  readonly socialGeneral: number;
  readonly socialTopics: number;
  readonly departmentExtras: readonly [number, number];
  readonly officeChannels: readonly [number, number];
  readonly standingProjects: number;
}

export const SIZE_PROFILES: Readonly<Record<WorkspaceChannelCount, SizeProfile>> = {
  120: {
    companyWide: 2,
    socialGeneral: 2,
    socialTopics: 4,
    departmentExtras: [0, 1],
    officeChannels: [1, 2],
    standingProjects: 0,
  },
  400: {
    companyWide: 3,
    socialGeneral: 3,
    socialTopics: 12,
    departmentExtras: [1, 2],
    officeChannels: [1, 3],
    standingProjects: 1,
  },
  905: {
    companyWide: 5,
    socialGeneral: 4,
    socialTopics: 26,
    departmentExtras: [1, 3],
    officeChannels: [2, 3],
    standingProjects: 2,
  },
  2000: {
    companyWide: 8,
    socialGeneral: 6,
    socialTopics: 45,
    departmentExtras: [2, 5],
    officeChannels: [2, 4],
    standingProjects: 4,
  },
};

export const quota = (channelCount: number, fraction: number) =>
  Math.max(1, Math.round(channelCount * fraction));

export const allocate = (total: number, weights: ReadonlyArray<number>) => {
  const base = total >= weights.length * 2 ? 2 : 1;
  const spare = Math.max(0, total - base * weights.length);
  const sum = Array.reduce(weights, 0, (acc, weight) => acc + weight);
  const raw = Array.map(weights, (weight) => (spare * weight) / sum);
  const floors = Array.map(raw, Math.floor);
  const remainder = spare - Array.reduce(floors, 0, (acc, value) => acc + value);
  const bonus = pipe(
    Array.map(raw, (value, index) => [value - Math.floor(value), index] as const),
    Array.sort(
      Order.reverse(
        Order.mapInput(Order.number, ([fraction]: readonly [number, number]) => fraction),
      ),
    ),
    Array.take(remainder),
    Array.map(([, index]) => index),
  );

  return Array.map(floors, (floor, index) => base + floor + (bonus.includes(index) ? 1 : 0));
};
