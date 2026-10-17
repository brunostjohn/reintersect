/// <reference types="jest" />

import type { NativeMenuItem } from "@/components/native/types";
import { dmExtraMenuItems } from "./dmExtraMenu";

const item = (label: string): NativeMenuItem => ({ label });

const labelsOf = (items: ReadonlyArray<NativeMenuItem>) =>
  items.map(({ inline, submenu }) => ({
    inline,
    labels: (submenu ?? []).map(({ label }) => label),
  }));

describe("dmExtraMenuItems", () => {
  it("adds nothing when a message has no extras", () => {
    expect(dmExtraMenuItems({ followUp: [], move: [], agentReactions: [] })).toEqual([]);
  });

  it("orders the reminder, then Move to a circle, then Reintersect's reactions in one group", () => {
    const items = dmExtraMenuItems({
      followUp: [{ inline: true, label: "", submenu: [item("Remind me if no reply")] }],
      move: [item("Move to a circle")],
      agentReactions: [item("Remove Reintersect's 👍 reaction")],
    });

    expect(labelsOf(items)).toEqual([
      {
        inline: true,
        labels: ["Remind me if no reply", "Move to a circle", "Remove Reintersect's 👍 reaction"],
      },
    ]);
  });

  it("keeps Move to a circle on its own when nothing else applies", () => {
    const items = dmExtraMenuItems({
      followUp: [],
      move: [item("Move to a circle")],
      agentReactions: [],
    });

    expect(labelsOf(items)).toEqual([{ inline: true, labels: ["Move to a circle"] }]);
  });
});
