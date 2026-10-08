import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitlistPlugin } from "#auth/waitlist";

const database = vi.hoisted(() => ({
  invitation: vi.fn(),
  user: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
}));

vi.mock("#db", () => ({
  drizzle: {
    query: {
      Invitation: { findFirst: database.invitation },
      User: { findFirst: database.user },
    },
    insert: database.insert,
    update: database.update,
  },
}));

vi.mock("#log", () => ({ log: { error: vi.fn(), debug: vi.fn() } }));

vi.mock("@sentry/bun", () => ({
  captureException: vi.fn(),
  startSpan: (_options: unknown, run: (span: { setAttribute: () => void }) => unknown) =>
    run({ setAttribute: () => undefined }),
}));

const addToWaitlist = (email: string) => waitlistPlugin().endpoints.add({ body: { email } });

beforeEach(() => {
  vi.clearAllMocks();
  database.invitation.mockResolvedValue(undefined);
  database.user.mockResolvedValue(undefined);
});

describe("/waitlist/add with open sign-up", () => {
  it("lets a new address straight in without writing a waitlist row", async () => {
    await expect(addToWaitlist("New-Person@Gmail.com")).resolves.toStrictEqual({
      success: true,
      allowedAccess: true,
      invitationExists: false,
      alreadyOnWaitlist: false,
      domainWorkspace: null,
    });
    expect(database.invitation).toHaveBeenCalledWith({
      where: { email: "new-person@gmail.com" },
    });
    expect(database.insert).not.toHaveBeenCalled();
    expect(database.update).not.toHaveBeenCalled();
  });

  it("reports a pending workspace invitation", async () => {
    database.invitation.mockResolvedValue({ id: "invitation-1" });

    await expect(addToWaitlist("invited@gmail.com")).resolves.toMatchObject({
      allowedAccess: true,
      invitationExists: true,
      alreadyOnWaitlist: false,
    });
  });

  it("skips the domain workspace lookup for an existing account", async () => {
    database.user.mockResolvedValue({ id: "user-1" });

    await expect(addToWaitlist("ana@acme.com")).resolves.toMatchObject({
      allowedAccess: true,
      domainWorkspace: null,
    });
    expect(database.insert).not.toHaveBeenCalled();
  });
});
