import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
import { Schema } from "effect";

const START_SEGMENT = "start"; // i18n-ignore: dashboard route segment

export const CONNECT_START_INVITE_PARAM = "connectInvite";

export const CONNECT_START_FAILURE_PARAM = "failure";

export const ViewerStartFailureSchema = Schema.Literal("ended", "rate_limited", "failed");

export type ViewerStartFailure = Schema.Schema.Type<typeof ViewerStartFailureSchema>;

export const viewerStartFailureParam = (searchParams: URLSearchParams) =>
  Schema.decodeUnknownOption(ViewerStartFailureSchema)(
    searchParams.get(CONNECT_START_FAILURE_PARAM),
  );

export const connectStartPath = (view: ConnectViewPathOptions) =>
  `${connectViewPath(view)}/${START_SEGMENT}`;
