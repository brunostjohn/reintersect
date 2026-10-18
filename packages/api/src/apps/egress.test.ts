import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  isReintersectAppEgressEntry,
  ReintersectAppEgressHostSchema,
  reintersectAppEgressHostOf,
  reintersectAppSocketEgress,
  reintersectAppSocketEgresses,
} from "./egress";

describe("app egress entries", () => {
  it.each(["api.linear.app", "*.example.com", "tcp://cache.example.com:6379"])(
    "accepts %s",
    (entry) => {
      expect(isReintersectAppEgressEntry(entry)).toBe(true);
      expect(Schema.is(ReintersectAppEgressHostSchema)(entry)).toBe(true);
    },
  );

  it.each(["postgres://db.example.com:5432", "tls://*.redis.example.com:6380"])(
    "accepts the socket destination %s",
    (entry) => {
      expect(isReintersectAppEgressEntry(entry)).toBe(true);
    },
  );

  it.each([
    "https://api.linear.app",
    "API.linear.app",
    "localhost",
    "db.example.com:5432",
    "mysql://db.example.com:3306",
    "postgres://db.example.com",
    "postgres://db.example.com:0",
    "postgres://db.example.com:65536",
    "postgres://db.example.com:5432/app",
    "postgres://user@db.example.com:5432",
    "tcp://10.0.0.1:5432",
    "tcp://*.com.:80",
  ])("rejects %s", (entry) => {
    expect(isReintersectAppEgressEntry(entry)).toBe(false);
    expect(Schema.is(ReintersectAppEgressHostSchema)(entry)).toBe(false);
  });

  it("reads the protocol, host and port of a socket destination", () => {
    expect(reintersectAppSocketEgress("postgres://*.db.example.com:6432")).toEqual(
      Option.some({ protocol: "postgres", host: "*.db.example.com", port: 6432 }),
    );
    expect(reintersectAppSocketEgress("api.linear.app")).toEqual(Option.none());
  });

  it("gives the host an entry covers, for suffix checks", () => {
    expect(reintersectAppEgressHostOf("tls://*.vercel.app:443")).toBe("*.vercel.app");
    expect(reintersectAppEgressHostOf("*.example.com")).toBe("*.example.com");
  });

  it("keeps only the socket destinations of a list", () => {
    expect(
      reintersectAppSocketEgresses(["api.linear.app", "tcp://cache.example.com:6379"]),
    ).toEqual([{ protocol: "tcp", host: "cache.example.com", port: 6379 }]);
  });
});
