import type { ConnectorAuthor, ConnectorProvider } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, HashMap, Option } from "effect";
import { connectorAuthorMembers, connectorAuthorName } from "#memory/connectorAuthors";

const testLayer = createAllDbsLayer({ seed: true });

const seedConnections = Effect.fn("test.seedConnections")(function* () {
  const db = yield* PrismaService;

  yield* db.integrationConnection.create({
    data: {
      id: "connector-authors-github",
      memberId: BRUNO_MEMBER_ID,
      provider: "Github",
      githubProviderSpecifics: {
        create: { accessToken: "token", refreshToken: "refresh", login: "brunostjohn" },
      },
    },
  });
  yield* db.integrationConnection.create({
    data: {
      id: "connector-authors-linear",
      memberId: FABIA_MEMBER_ID,
      provider: "Linear",
      linearProviderSpecifics: {
        create: { accessToken: "token", refreshToken: "refresh", email: "fabia@reintersect.com" },
      },
    },
  });
});

const membersFor = (authors: ReadonlyArray<ConnectorAuthor>, provider: ConnectorProvider) =>
  connectorAuthorMembers({ authors, organizationId: REINTERSECT_ORG_ID, provider });

describe("connectorAuthorMembers", () => {
  it.effect(
    "maps a GitHub login onto the member who connected it",
    () =>
      Effect.gen(function* () {
        yield* seedConnections();

        const mapped = yield* membersFor(
          [{ login: "brunostjohn" }, { login: "someone-else" }],
          "github",
        );

        expect(Option.getOrNull(HashMap.get(mapped, "brunostjohn"))).toBe(BRUNO_MEMBER_ID);
        expect(HashMap.has(mapped, "someone-else")).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "maps a Linear email onto the member who connected it",
    () =>
      Effect.gen(function* () {
        yield* seedConnections();

        const mapped = yield* membersFor(
          [{ email: "fabia@reintersect.com", name: "Fabia" }],
          "linear",
        );

        expect(Option.getOrNull(HashMap.get(mapped, "fabia@reintersect.com"))).toBe(
          FABIA_MEMBER_ID,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "maps a Granola attendee email onto the member with that address whatever its case",
    () =>
      Effect.gen(function* () {
        const mapped = yield* membersFor(
          [{ email: "Fabia@Reintersect.com", name: "Fabia" }, { name: "A guest" }],
          "granola",
        );

        expect(Option.getOrNull(HashMap.get(mapped, "fabia@reintersect.com"))).toBe(
          FABIA_MEMBER_ID,
        );
        expect(HashMap.size(mapped)).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "asks the database for nothing when no author carries an identity",
    () =>
      Effect.gen(function* () {
        const mapped = yield* membersFor([{ name: "Anonymous" }], "github");

        expect(HashMap.size(mapped)).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("connectorAuthorName", () => {
  it("prefers the display name, then the login, then the email", () => {
    expect(connectorAuthorName({ name: "Bruno St John", login: "brunostjohn" })).toBe(
      "Bruno St John",
    );
    expect(connectorAuthorName({ login: "brunostjohn" })).toBe("brunostjohn");
    expect(connectorAuthorName({ email: "fabia@reintersect.com" })).toBe("fabia@reintersect.com");
    expect(connectorAuthorName({})).toBe("Someone");
  });
});
