import type { ActivityLinkSource, ActivityTab } from "./types";
import { ActivityTierSchema } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";

const ActivityLinkSourceSchema = Schema.Literal("home_needs_line", "home_brief", "push");

export interface ActivityRouteParams {
  readonly tab?: string | string[];
  readonly item?: string | string[];
  readonly subject?: string | string[];
  readonly from?: string | string[];
}

export interface ActivityLocation {
  readonly tab: ActivityTab | null;
  readonly item: string | null;
  readonly subject: string | null;
  readonly from: ActivityLinkSource | null;
}

const single = (value: string | string[] | undefined) =>
  typeof value === "string" && value.length > 0 ? value : null;

const decoded = <A, I>(schema: Schema.Schema<A, I>, value: string | string[] | undefined) =>
  Option.getOrNull(Schema.decodeUnknownOption(schema)(single(value)));

export const readActivityLocation = (params: ActivityRouteParams): ActivityLocation => ({
  tab: decoded(ActivityTierSchema, params.tab),
  item: single(params.item),
  subject: single(params.subject),
  from: decoded(ActivityLinkSourceSchema, params.from),
});
