import { describe, expect, it } from "vitest";
import { IntegrationBlockPreviews } from "./integrationBlockPreviews.svelte";

const PREVIEW = { blockId: "block-1", revision: 0, summary: "Ship it?", tree: { type: "uiBlock" } };

describe("IntegrationBlockPreviews", () => {
  it("serves an inserted block until the synced row takes over", () => {
    const previews = new IntegrationBlockPreviews();
    const query = previews.query(() => "block-1");

    expect(query.status).toBe("notFound");

    previews.remember(PREVIEW);

    expect(query.status).toBe("complete");
    expect(query.current).toMatchObject({ id: "block-1", summary: "Ship it?", final: false });

    previews.settle("block-1");

    expect(query.status).toBe("notFound");
    expect(query.current).toBeNull();
  });
});
