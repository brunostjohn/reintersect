import type { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import type { CircleConnectionMark, CircleDetachment } from "./types";

interface CircleConnectionMarkOptions {
  readonly connection: ReturnType<typeof connectIdentity> | undefined;
  readonly detached?: CircleDetachment;
  readonly external?: boolean;
}

export const circleConnectionMark = ({
  connection,
  detached,
  external = false,
}: CircleConnectionMarkOptions): CircleConnectionMark | undefined => {
  if (connection?.readOnly) return { state: "disconnected" };
  if (connection?.paused) return { state: "paused" };
  if (connection?.counterpart) return { state: "connected", kind: connection.counterpart.kind };
  if (detached !== undefined) return { state: detached };
  if (external) return { state: "external" };

  return undefined;
};
