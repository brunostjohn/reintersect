import { CIRCLE_PIN_LIMIT } from "@reintersect/zero/mutations";
import { Array } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CirclePinsState } from "./circlePins.svelte";

interface Membership {
  readonly teamId: string;
  readonly pinPosition: string | null;
  readonly team: { readonly external: boolean };
}

interface CircleOptions {
  readonly teamId: string;
  readonly external?: boolean;
  readonly pinPosition?: string | null;
}

const { Query, mutations } = vi.hoisted(() => {
  class FakeQuery {
    current = $state.raw<ReadonlyArray<Membership>>([]);
  }

  return { Query: FakeQuery, mutations: { pin: vi.fn(), unpin: vi.fn(), move: vi.fn() } };
});

const query = new Query();

vi.mock("@reintersect/zero", () => ({
  queries: { circles: { myCircles: vi.fn() } },
  mutators: { circleMembership: { pin: "pin", unpin: "unpin", movePin: "move" } },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => query,
  useZeroMutation: (options: () => { mutator: keyof typeof mutations }) => ({
    mutate: mutations[options().mutator],
    isPendingFor: () => false,
  }),
}));

const circle = ({ teamId, external = false, pinPosition = null }: CircleOptions) => ({
  teamId,
  pinPosition,
  team: { external },
});

afterEach(() => {
  query.current = [];
  vi.clearAllMocks();
});

describe("independent circle pin groups", () => {
  it.each([false, true])("checks capacity only in the target group (external=%s)", (external) => {
    query.current = [
      ...Array.makeBy(CIRCLE_PIN_LIMIT, (index) =>
        circle({ teamId: `pinned-${index}`, external, pinPosition: `a${index}` }),
      ),
      circle({ teamId: "same-group", external }),
      circle({ teamId: "other-group", external: !external }),
    ];
    const pins = new CirclePinsState();

    expect(pins.isFull("same-group")).toBe(true);
    expect(pins.isFull("other-group")).toBe(false);
  });

  it("appends relative to the target group's pins, not the other group's last pin", () => {
    query.current = [
      circle({ teamId: "internal", pinPosition: "a9" }),
      circle({ teamId: "external-first", external: true, pinPosition: "a0" }),
      circle({ teamId: "external-new", external: true }),
    ];
    const pins = new CirclePinsState();

    pins.pin("external-new");

    expect(mutations.pin).toHaveBeenCalledWith({
      teamId: "external-new",
      position: expect.any(String),
    });
    const position = mutations.pin.mock.calls[0]?.[0].position;

    expect(position > "a0").toBe(true);
    expect(position < "a9").toBe(true);
  });

  it("moves pins only between neighbours in the same group", () => {
    query.current = [
      circle({ teamId: "internal-first", pinPosition: "a0" }),
      circle({ teamId: "external-first", external: true, pinPosition: "a1" }),
      circle({ teamId: "internal-last", pinPosition: "a2" }),
      circle({ teamId: "external-last", external: true, pinPosition: "a3" }),
    ];
    const pins = new CirclePinsState();

    expect(pins.canMove("external-first", "before")).toBe(false);
    expect(pins.canMove("internal-last", "after")).toBe(false);
    expect(pins.canMove("internal-last", "before")).toBe(true);
    expect(pins.canMove("external-first", "after")).toBe(true);
    pins.move("internal-last", "before");
    pins.move("external-first", "after");

    expect(mutations.move).toHaveBeenNthCalledWith(1, {
      teamId: "internal-last",
      position: expect.any(String),
      beforeTeamId: null,
      afterTeamId: "internal-first",
      method: "menu",
    });
    expect(mutations.move).toHaveBeenNthCalledWith(2, {
      teamId: "external-first",
      position: expect.any(String),
      beforeTeamId: "external-last",
      afterTeamId: null,
      method: "menu",
    });
  });

  it("updates capacity when a pin is cleared without affecting the other group", () => {
    query.current = [false, true].flatMap((external) =>
      Array.makeBy(CIRCLE_PIN_LIMIT, (index) =>
        circle({ teamId: `${external}-${index}`, external, pinPosition: `a${index}` }),
      ),
    );
    const pins = new CirclePinsState();

    expect(pins.isFull("false-0")).toBe(true);
    expect(pins.isFull("true-0")).toBe(true);
    query.current = query.current.map((membership) =>
      membership.teamId === "true-0" ? { ...membership, pinPosition: null } : membership,
    );
    expect(pins.isFull("true-0")).toBe(false);
    expect(pins.isFull("false-0")).toBe(true);
  });
});
