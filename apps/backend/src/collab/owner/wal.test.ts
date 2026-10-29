import { describe, expect, it } from "@effect/vitest";
import * as Y from "yjs";
import { nextWalId, snapshotCovers } from "./wal";

const edit = (doc: Y.Doc, change: (text: Y.Text) => void) => {
  const before = Y.encodeStateVector(doc);

  change(doc.getText("story"));

  return Y.encodeStateAsUpdate(doc, before);
};

describe("nextWalId", () => {
  it("names the smallest id after a stream entry", () => {
    expect(nextWalId("1700000000000-0")).toBe("1700000000000-1");
    expect(nextWalId("1700000000000-41")).toBe("1700000000000-42");
    expect(nextWalId("1700000000000-18446744073709551614")).toBe(
      "1700000000000-18446744073709551615",
    );
  });

  it("keeps an id it can't read, so nothing past it is trimmed", () => {
    expect(nextWalId("not-an-id")).toBe("not-an-id");
  });
});

describe("snapshotCovers", () => {
  it("covers an edit the owner's doc holds and not one it hasn't received", () => {
    const owner = new Y.Doc();
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    const received = edit(alice, (text) => text.insert(0, "Ship"));
    const missing = edit(bob, (text) => text.insert(0, "Hold"));

    Y.applyUpdate(owner, received);

    const covers = snapshotCovers(Y.snapshot(owner));

    expect(covers(received)).toBe(true);
    expect(covers(missing)).toBe(false);
  });

  it("covers a deletion only once the owner has applied it", () => {
    const owner = new Y.Doc();
    const alice = new Y.Doc();
    const typed = edit(alice, (text) => text.insert(0, "Ship Friday"));

    Y.applyUpdate(owner, typed);

    const deleted = edit(alice, (text) => text.delete(4, 7));
    const before = snapshotCovers(Y.snapshot(owner));

    Y.applyUpdate(owner, deleted);

    expect(before(deleted)).toBe(false);
    expect(snapshotCovers(Y.snapshot(owner))(deleted)).toBe(true);
  });

  it("never covers bytes it can't read", () => {
    expect(snapshotCovers(Y.snapshot(new Y.Doc()))(Uint8Array.from([255, 1, 2]))).toBe(false);
  });
});
