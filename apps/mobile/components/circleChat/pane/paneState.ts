export type PaneLoadState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready" }
  | { readonly kind: "merged"; readonly postId: string }
  | { readonly kind: "missing" }
  | { readonly kind: "error" };

export interface PaneRead<A> {
  readonly value: A | undefined;
  readonly settled: boolean;
  readonly failed: boolean;
}

export interface PanePostRead {
  readonly id: string;
  readonly mergedIntoPostId: string | null;
}

interface PaneLoadOptions {
  readonly postId: string;
  readonly card: PaneRead<unknown>;
  readonly post: PaneRead<PanePostRead>;
}

const LOADING: PaneLoadState = { kind: "loading" };
const READY: PaneLoadState = { kind: "ready" };
const MISSING: PaneLoadState = { kind: "missing" };
const ERROR: PaneLoadState = { kind: "error" };

export const paneLoadState = ({ postId, card, post }: PaneLoadOptions): PaneLoadState => {
  if (card.value !== undefined) return READY;
  if (card.failed) return ERROR;
  if (!card.settled) return LOADING;

  const target = post.value?.mergedIntoPostId ?? null;

  if (target !== null && target !== postId) return { kind: "merged", postId: target };
  if (post.failed) return ERROR;

  return post.settled ? MISSING : LOADING;
};
