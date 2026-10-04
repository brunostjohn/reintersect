import { describe, expect, it } from "vitest";
import { resolveInviterAvatar } from "./inviterAvatar";

const BACKEND_URL = "https://api.reintersect.test/";

const inviter = (avatarUrl: string | null) => ({
  connectionId: "connection-1",
  invitedBy: { id: "member-1", name: "Mara Quinn", avatarUrl },
});

describe("resolveInviterAvatar", () => {
  it("resolves a backend-relative avatar against the backend", () => {
    expect(
      resolveInviterAvatar(inviter("/connect/avatar/member-1/key-1"), BACKEND_URL),
    ).toStrictEqual(inviter("https://api.reintersect.test/connect/avatar/member-1/key-1"));
  });

  it("keeps an absolute avatar and a missing one as they are", () => {
    expect(
      resolveInviterAvatar(inviter("https://cdn.reintersect.test/a.png"), BACKEND_URL),
    ).toStrictEqual(inviter("https://cdn.reintersect.test/a.png"));
    expect(resolveInviterAvatar(inviter(null), BACKEND_URL)).toStrictEqual(inviter(null));
  });

  it("keeps an invite without an inviter", () => {
    expect(
      resolveInviterAvatar({ connectionId: "connection-1", invitedBy: null }, BACKEND_URL),
    ).toStrictEqual({ connectionId: "connection-1", invitedBy: null });
  });
});
