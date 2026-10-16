import type { AppInvocationAnswer, AppInvocationPlacementColumns } from "./types";
import { Array } from "effect";

const FAILURE_TONES: ReadonlyArray<string> = ["danger", "warning"];

export const isAppFailureAnswer = ({ content, block, notice }: AppInvocationAnswer) =>
  content === undefined &&
  block === undefined &&
  notice !== undefined &&
  Array.contains(FAILURE_TONES, notice.tone);

export const isAppPreviewTry = ({ teamId, partnerMemberId }: AppInvocationPlacementColumns) =>
  teamId === null && partnerMemberId === null;
