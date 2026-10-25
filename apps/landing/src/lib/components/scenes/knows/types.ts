import type { CircleId } from "$lib/story/types";

export interface KnowsState {
  circle: Extract<CircleId, "product" | "data">;
  data: number;
  question: number;
  tag: number;
  hint: number;
  hintFlash: number;
  flash: number;
  sheet: number;
  scrollX: number;
  reaction: number;
}
