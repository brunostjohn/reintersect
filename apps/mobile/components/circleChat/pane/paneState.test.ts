/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { type PanePostRead, type PaneRead, paneLoadState } from "./paneState";

const read = <A>(value: A | undefined, settled = true, failed = false): PaneRead<A> => ({
  value,
  settled,
  failed,
});

const NO_POST = read<PanePostRead>(undefined, false);

describe("paneLoadState", () => {
  it("is ready as soon as the card is there", () => {
    expect(paneLoadState({ postId: "a", card: read({}, false), post: NO_POST })).toEqual({
      kind: "ready",
    });
  });

  it("waits while the card is still loading", () => {
    expect(paneLoadState({ postId: "a", card: read(undefined, false), post: NO_POST })).toEqual({
      kind: "loading",
    });
  });

  it("fails when the card query errors", () => {
    expect(
      paneLoadState({ postId: "a", card: read(undefined, true, true), post: NO_POST }),
    ).toEqual({ kind: "error" });
  });

  it("redirects a merged conversation to the one it merged into", () => {
    expect(
      paneLoadState({
        postId: "a",
        card: read(undefined),
        post: read({ id: "a", mergedIntoPostId: "b" }),
      }),
    ).toEqual({ kind: "merged", postId: "b" });
  });

  it("never redirects a conversation into itself", () => {
    expect(
      paneLoadState({
        postId: "a",
        card: read(undefined),
        post: read({ id: "a", mergedIntoPostId: "a" }),
      }),
    ).toEqual({ kind: "missing" });
  });

  it("checks the conversation itself before calling it missing", () => {
    expect(paneLoadState({ postId: "a", card: read(undefined), post: NO_POST })).toEqual({
      kind: "loading",
    });
    expect(
      paneLoadState({ postId: "a", card: read(undefined), post: read<PanePostRead>(undefined) }),
    ).toEqual({ kind: "missing" });
    expect(
      paneLoadState({
        postId: "a",
        card: read(undefined),
        post: read<PanePostRead>(undefined, true, true),
      }),
    ).toEqual({ kind: "error" });
  });
});
