/// <reference types="jest" />

import { catchUpFingerprint, selectCatchUpLines } from "./catchUpLines";

const memory = (values: {
  id: string;
  kind: "decision" | "profile" | "commitment";
  createdAt: number;
  salience?: "core" | "high";
  validUntil?: number | null;
  postId?: string | null;
}) => ({
  ...values,
  text: values.id,
  salience: values.salience ?? "high",
  validUntil: values.validUntil ?? null,
  provenance: values.postId ? { postId: values.postId } : undefined,
});

it("prefers a live core fact on first visit, then the newest fact since the visit", () => {
  const rows = [
    memory({ id: "old-core", kind: "decision", createdAt: 10, salience: "core", postId: "post" }),
    memory({ id: "new-high", kind: "decision", createdAt: 20 }),
    memory({ id: "expired", kind: "profile", createdAt: 30, validUntil: 40 }),
    memory({ id: "commitment", kind: "commitment", createdAt: 25 }),
  ];

  const first = selectCatchUpLines(rows as never, 50, true);
  const later = selectCatchUpLines(rows as never, 50, false);

  expect(first.map((line) => line.sourceId)).toEqual(["post", "commitment"]);
  expect(later.map((line) => line.sourceId)).toEqual(["new-high", "commitment"]);
  expect(catchUpFingerprint(first)).toBe("decision:post|commitment:commitment");
});
