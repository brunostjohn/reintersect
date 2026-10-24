import type { EventMessage } from "posthog-node";
import type {
  AgentAnalyticsSession,
  AgentAnalyticsSubject,
  AnalyticsEventProperties,
  AnalyticsSession,
  AnalyticsSubject,
  AnalyticsSubjectExtras,
  BackendAnalyticsEvent,
  CaptureCall,
  CaptureOptions,
  CurrentAuthLike,
  GroupIdentifyCall,
  IdentifyCall,
  ZeroMutationCtxLike,
} from "./types";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
import { Effect, FiberRef } from "effect";
import { CurrentProduct } from "#product";
import { PosthogService } from "#services/posthog/index";
import { logAndIgnoreFailure } from "#utils/index";
import { analyticsEventUuid } from "./eventIdentity";
import {
  logAnalyticsFailure,
  normalizeGroups,
  normalizeProperties,
  normalizeTimestamp,
  standardProperties,
} from "./utils";

export * from "./types";

export class AnalyticsService extends Effect.Service<AnalyticsService>()(
  "@reintersect/effect/analytics/AnalyticsService",
  {
    effect: Effect.gen(function* () {
      const posthog = yield* PosthogService;

      const captureEvent = Effect.fn("analytics.captureEvent")(function* <
        E extends BackendAnalyticsEvent,
      >(
        event: E,
        subject: AnalyticsSubject,
        properties: AnalyticsEventProperties<E> | undefined,
        options: CaptureOptions | undefined,
      ) {
        const { timestamp } = options ?? {};
        const product = subject.product ?? (yield* FiberRef.get(CurrentProduct));

        const payload: EventMessage = {
          distinctId: subject.userId,
          event,
          groups: normalizeGroups(subject),
          properties: normalizeProperties({
            ...(properties ?? {}),
            ...standardProperties(subject),
            product,
          }),
          timestamp: normalizeTimestamp(timestamp),
          uuid:
            properties?.$insert_id === undefined
              ? undefined
              : analyticsEventUuid({
                  event,
                  userId: subject.userId,
                  insertId: properties.$insert_id,
                }),
        };

        return yield* posthog.capture(payload).pipe(
          logAndIgnoreFailure({
            label: "Analytics failure cause",
            onFailure: () => logAnalyticsFailure("capture", subject, { event }),
          }),
        );
      });

      const capture = Effect.fn("analytics.capture")(function* <E extends BackendAnalyticsEvent>({
        event,
        properties,
        subject,
        timestamp,
      }: CaptureCall<E>) {
        return yield* captureEvent(event, subject, properties, { timestamp });
      });

      const identify = Effect.fn("analytics.identify")(function* ({
        properties,
        propertiesOnce,
        subject,
      }: IdentifyCall) {
        return yield* posthog
          .identify({
            distinctId: subject.userId,
            properties: normalizeProperties({
              ...properties,
              member_id: subject.memberId,
              user_id: subject.userId,
              workspace_id: subject.orgId,
            }),
            propertiesOnce: propertiesOnce ? normalizeProperties(propertiesOnce) : undefined,
          })
          .pipe(
            logAndIgnoreFailure({
              label: "Analytics failure cause",
              onFailure: () => logAnalyticsFailure("identify", subject, {}),
            }),
          );
      });

      const groupIdentify = Effect.fn("analytics.groupIdentify")(function* ({
        groupKey,
        groupType,
        properties,
        subject,
      }: GroupIdentifyCall) {
        return yield* posthog
          .groupIdentify({
            groupKey,
            groupType,
            properties: normalizeProperties(properties),
          })
          .pipe(
            logAndIgnoreFailure({
              label: "Analytics failure cause",
              onFailure: () =>
                logAnalyticsFailure("group_identify", subject, {
                  group_key: groupKey,
                  group_type: groupType,
                }),
            }),
          );
      });

      const forSubject = (subject: CaptureCall["subject"]): AnalyticsSession => {
        const sessionCapture: AnalyticsSession["capture"] = (event, ...[properties, options]) =>
          captureEvent(event, subject, properties, options);

        return {
          capture: sessionCapture,
          groupIdentify: (groupType, groupKey, properties) =>
            groupIdentify({ groupKey, groupType, properties, subject }),
          identify: (properties, propertiesOnce) =>
            identify({ properties, propertiesOnce, subject }),
        };
      };

      const forAgent = ({ orgId, circleId }: AgentAnalyticsSubject): AgentAnalyticsSession => ({
        capture: forSubject({ circleId, orgId, personless: true, userId: CIRCLE_AGENT_ACTOR_ID })
          .capture,
      });

      return {
        capture,
        forAgent,
        forSubject,
        groupIdentify,
        identify,
        sessionFromAuth: (current: CurrentAuthLike, extras?: AnalyticsSubjectExtras) =>
          forSubject({
            circleId: extras?.circleId,
            memberId: current.member.id,
            orgId: current.org.id,
            userId: current.user.id,
            product: current.product,
          }),
        sessionFromCtx: (ctx: ZeroMutationCtxLike, extras?: AnalyticsSubjectExtras) =>
          forSubject({
            circleId: extras?.circleId,
            memberId: ctx.memberId,
            orgId: ctx.orgId,
            userId: ctx.userId,
            product: ctx.product,
          }),
      };
    }),
  },
) {}
