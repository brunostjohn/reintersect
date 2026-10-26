import type { ActivityFilter, ActivityLinkSource } from "./types";
import { Option, Schema } from "effect";

const ActivityLinkSourceSchema = Schema.Literal("home_needs_line", "home_brief", "push");

export interface ActivityRouteParams {
  readonly filter?: string | string[];
  readonly item?: string | string[];
  readonly subject?: string | string[];
  readonly from?: string | string[];
}

export interface ActivityLocation {
  readonly filter: ActivityFilter | null;
  readonly item: string | null;
  readonly subject: string | null;
  readonly from: ActivityLinkSource | null;
}

const single = (value: string | string[] | undefined) =>
  typeof value === "string" && value.length > 0 ? value : null;

const decoded = <A, I>(schema: Schema.Schema<A, I>, value: string | string[] | undefined) =>
  Option.getOrNull(Schema.decodeUnknownOption(schema)(single(value)));

export const readActivityLocation = (params: ActivityRouteParams): ActivityLocation => ({
  filter: decoded(Schema.Literal("all", "unread"), params.filter),
  item: single(params.item),
  subject: single(params.subject),
  from: decoded(ActivityLinkSourceSchema, params.from),
});
