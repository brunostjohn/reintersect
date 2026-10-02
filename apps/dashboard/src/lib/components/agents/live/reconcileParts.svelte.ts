import type { LivePart } from "./types";
import { Array, Predicate } from "effect";
import {
  getClosedReasoningHeading,
  getReasoningFlags,
} from "$lib/components/agents/parts/reasoningActivity";

const reconcileArray = (target: unknown[], source: readonly unknown[]) => {
  for (const [index, next] of source.entries()) {
    if (index >= target.length) target.push($state.snapshot(next));
    else if (!reconcileValue(target[index], next)) target[index] = $state.snapshot(next);
  }

  if (target.length > source.length) target.length = source.length;
};

const reconcileRecord = (
  target: Record<string, unknown>,
  source: Readonly<Record<string, unknown>>,
) => {
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(source, key)) delete target[key];
  }

  for (const [key, next] of Object.entries(source)) {
    if (key in target && reconcileValue(target[key], next)) continue;

    target[key] = $state.snapshot(next);
  }
};

export const reconcileValue = (target: unknown, source: unknown) => {
  if (Array.isArray(target) && Array.isArray(source)) {
    reconcileArray(target, source);
    return true;
  }
  if (
    Predicate.isRecord(target) &&
    Predicate.isRecord(source) &&
    target.type === source.type &&
    target.toolCallId === source.toolCallId
  ) {
    reconcileRecord(target, source);
    return true;
  }

  return target === source;
};

export const createLiveParts = (initial: readonly LivePart[] = []) => {
  const parts = $state<LivePart[]>([...initial]);

  return parts;
};

const stampOf = (part: unknown, key: "startedAt" | "finishedAt") => {
  const stamp = Predicate.isRecord(part) ? part[key] : undefined;

  return Predicate.isNumber(stamp) ? stamp : undefined;
};

const earliest = (stored: number | undefined, incoming: number | undefined) =>
  stored === undefined || incoming === undefined
    ? (stored ?? incoming)
    : Math.min(stored, incoming);

type TimedPart = Extract<LivePart, { type: "reasoning" | "step-start" }>;

const isTimedPart = (part: LivePart): part is TimedPart =>
  part.type === "reasoning" || part.type === "step-start";

const withStoredTiming = (stored: unknown, part: LivePart) => {
  if (!(isTimedPart(part) && Predicate.isRecord(stored)) || stored.type !== part.type) return part;

  const startedAt = earliest(stampOf(stored, "startedAt"), part.startedAt);
  const finishedAt = stampOf(stored, "finishedAt") ?? stampOf(part, "finishedAt");

  if (startedAt === part.startedAt && finishedAt === stampOf(part, "finishedAt")) return part;

  return {
    ...part,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(finishedAt === undefined ? {} : { finishedAt }),
  };
};

export const reconcileParts = (target: LivePart[], sourceParts: readonly LivePart[]) => {
  reconcileArray(
    target,
    Array.map(sourceParts, (part, index) => withStoredTiming(target[index], part)),
  );
};

const reasoningShape = (part: LivePart) => {
  if (part.type !== "reasoning") return "";

  const { headed, hasDetail } = getReasoningFlags(part);

  return [
    headed ? "headed" : "",
    getClosedReasoningHeading(part.text) === undefined ? "" : "closed",
    hasDetail ? "detail" : "",
  ].join(",");
};

export const partSignature = (part: LivePart) =>
  [
    part.type,
    "state" in part ? part.state : "",
    "toolCallId" in part ? part.toolCallId : "",
    "preliminary" in part && part.preliminary === true ? "preliminary" : "",
    "text" in part && part.text.trim() !== "" ? "text" : "",
    "errorText" in part && part.errorText !== undefined ? "error" : "",
    reasoningShape(part),
  ].join(":");

export const stepSignature = (parts: readonly LivePart[]) => parts.map(partSignature).join("|");
