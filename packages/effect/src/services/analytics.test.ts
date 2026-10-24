import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { AnalyticsTestLayer } from "#testFixtures/analytics";
import { PosthogTest } from "#testFixtures/posthog";

describe("AnalyticsService", () => {
  it.effect(
    "builds capture payloads from Zero mutation context",
    Effect.fn(function* () {
      const analytics = yield* AnalyticsService;
      const posthog = yield* PosthogTest;

      const occurredAt = new Date("2026-05-22T10:00:00.000Z");

      yield* analytics
        .sessionFromCtx(
          {
            memberId: "member_1",
            orgId: "workspace_1",
            userId: "user_1",
          },
          { circleId: "circle_1" },
        )
        .capture(
          "message_board_post_created",
          {
            post_id: "post_1",
            quote_count: 0,
            table_count: 0,
            $set: {
              ignored: undefined,
              nested: {
                keep: "yes",
                omit: undefined,
              },
              removed_value: null,
              tags: ["a", undefined, "b"],
              when: occurredAt,
            },
            $set_once: {
              first_post_at: occurredAt,
              omitted_once: undefined,
            },
          },
          { timestamp: occurredAt },
        );

      const [event] = yield* posthog.getCapturedEvents;

      expect(event).toMatchObject({
        distinctId: "user_1",
        event: "message_board_post_created",
        groups: {
          organization: "workspace_1",
          team: "circle_1",
        },
        properties: {
          app_version: expect.any(String),
          circle_id: "circle_1",
          environment: expect.any(String),
          member_id: "member_1",
          post_id: "post_1",
          surface: "backend",
          user_id: "user_1",
          workspace_id: "workspace_1",
          $set: {
            nested: { keep: "yes" },
            removed_value: null,
            tags: ["a", "b"],
            when: "2026-05-22T10:00:00.000Z",
          },
          $set_once: {
            first_post_at: "2026-05-22T10:00:00.000Z",
          },
        },
        timestamp: occurredAt,
      });
      expect(event?.properties?.$set).not.toHaveProperty("ignored");
    }, Effect.provide(AnalyticsTestLayer)),
  );

  it.effect(
    "builds subjects from auth-like context",
    Effect.fn(function* () {
      const analytics = yield* AnalyticsService;
      const posthog = yield* PosthogTest;

      yield* analytics
        .sessionFromAuth(
          {
            member: { id: "member_2" },
            org: { id: "workspace_2" },
            user: { id: "user_2" },
          },
          { circleId: "circle_2" },
        )
        .capture("circle_created", {
          target_circle_id: "circle_2",
          circle_visibility: "private",
          circle_external: false,
          circle_kind: "chat",
        });

      const [event] = yield* posthog.getCapturedEvents;

      expect(event).toMatchObject({
        distinctId: "user_2",
        groups: {
          organization: "workspace_2",
          team: "circle_2",
        },
        properties: {
          circle_id: "circle_2",
          member_id: "member_2",
          user_id: "user_2",
          workspace_id: "workspace_2",
        },
      });
    }, Effect.provide(AnalyticsTestLayer)),
  );

  it.effect(
    "captures agent events without a person profile",
    Effect.fn(function* () {
      const analytics = yield* AnalyticsService;
      const posthog = yield* PosthogTest;

      yield* analytics
        .forAgent({ orgId: "workspace_3", circleId: "circle_3" })
        .capture("circle_agent_watch_matched", { conversation_count: 2, posted: true });
      yield* analytics
        .forAgent({ orgId: "workspace_3" })
        .capture("circle_agent_routine_fired", { outcome: "quiet", late_minutes: 0 });

      const [inCircle, inWorkspace] = yield* posthog.getCapturedEvents;

      expect(inCircle).toMatchObject({
        distinctId: "reintersect",
        event: "circle_agent_watch_matched",
        groups: {
          organization: "workspace_3",
          team: "circle_3",
        },
        properties: {
          $process_person_profile: false,
          circle_id: "circle_3",
          conversation_count: 2,
          posted: true,
          surface: "backend",
          workspace_id: "workspace_3",
        },
      });
      expect(inCircle?.properties).not.toHaveProperty("user_id");
      expect(inCircle?.properties).not.toHaveProperty("member_id");
      expect(inWorkspace?.groups).toEqual({ organization: "workspace_3" });
      expect(inWorkspace?.properties).toMatchObject({ $process_person_profile: false });
    }, Effect.provide(AnalyticsTestLayer)),
  );

  it.effect(
    "keeps person profiles on member events",
    Effect.fn(function* () {
      const analytics = yield* AnalyticsService;
      const posthog = yield* PosthogTest;

      yield* analytics
        .forSubject({ memberId: "member_4", orgId: "workspace_4", userId: "user_4" })
        .capture("circle_agent_level_changed", { level: "high", previous_level: null });

      const [event] = yield* posthog.getCapturedEvents;

      expect(event?.distinctId).toBe("user_4");
      expect(event?.properties).toMatchObject({ member_id: "member_4", user_id: "user_4" });
      expect(event?.properties).not.toHaveProperty("$process_person_profile");
    }, Effect.provide(AnalyticsTestLayer)),
  );

  it.effect(
    "stores identify and group identify transport payloads",
    Effect.fn(function* () {
      const analytics = yield* AnalyticsService;
      const posthog = yield* PosthogTest;

      const session = analytics.forSubject({
        memberId: "member_1",
        orgId: "workspace_1",
        userId: "user_1",
      });

      yield* session.identify(
        { email: "user@example.com", optional: undefined },
        { first_workspace_member_created_at: new Date("2026-05-22T10:00:00.000Z") },
      );
      yield* session.groupIdentify("organization", "workspace_1", {
        name: "Reintersect",
        optional: undefined,
      });

      const [identify] = yield* posthog.getIdentifies;
      const [groupIdentify] = yield* posthog.getGroupIdentifies;

      expect(identify).toEqual({
        distinctId: "user_1",
        properties: {
          email: "user@example.com",
          member_id: "member_1",
          user_id: "user_1",
          workspace_id: "workspace_1",
        },
        propertiesOnce: {
          first_workspace_member_created_at: "2026-05-22T10:00:00.000Z",
        },
      });
      expect(groupIdentify).toEqual({
        groupKey: "workspace_1",
        groupType: "organization",
        properties: { name: "Reintersect" },
      });
    }, Effect.provide(AnalyticsTestLayer)),
  );

  it.effect(
    "swallows transport failures",
    Effect.fn(function* () {
      const analytics = yield* AnalyticsService;
      const posthog = yield* PosthogTest;

      const session = analytics.forSubject({ orgId: "workspace_1", userId: "user_1" });

      yield* posthog.failCaptures;
      yield* posthog.failIdentifies;
      yield* posthog.failGroupIdentifies;

      yield* session.capture("workspace_created", {
        target_workspace_id: "workspace_1",
        workspace_slug: "workspace-1",
        access_via: "invite_code",
      });
      yield* session.identify({ email: "user@example.com" });
      yield* session.groupIdentify("organization", "workspace_1", { name: "Reintersect" });

      const [captureAttempt] = yield* posthog.getCaptureAttempts;
      const [identifyAttempt] = yield* posthog.getIdentifyAttempts;
      const [groupIdentifyAttempt] = yield* posthog.getGroupIdentifyAttempts;

      expect(captureAttempt).toMatchObject({
        event: "workspace_created",
        properties: { workspace_id: "workspace_1", workspace_slug: "workspace-1" },
      });
      expect(identifyAttempt).toMatchObject({
        distinctId: "user_1",
        properties: { email: "user@example.com" },
      });
      expect(groupIdentifyAttempt).toEqual({
        groupKey: "workspace_1",
        groupType: "organization",
        properties: { name: "Reintersect" },
      });

      expect(yield* posthog.getCapturedEvents).toHaveLength(0);
      expect(yield* posthog.getIdentifies).toHaveLength(0);
      expect(yield* posthog.getGroupIdentifies).toHaveLength(0);
    }, Effect.provide(AnalyticsTestLayer)),
  );
});

describe("analytics target correlations", () => {
  it.effect(
    "keeps search targets distinct from the acting subject",
    Effect.fn(function* () {
      const analytics = yield* AnalyticsService;
      const posthog = yield* PosthogTest;

      yield* analytics
        .sessionFromCtx(
          { memberId: "actor", orgId: "workspace", userId: "user" },
          { circleId: "actor-circle" },
        )
        .capture("search_result_opened", {
          query_length: 4,
          result_type: "circle",
          target_circle_id: "selected-circle",
        });
      const [event] = yield* posthog.getCapturedEvents;
      expect(event?.properties).toMatchObject({
        member_id: "actor",
        workspace_id: "workspace",
        target_circle_id: "selected-circle",
        circle_id: "actor-circle",
        surface: "backend",
      });
      expect(event?.groups).toHaveProperty("team", "actor-circle");
    }, Effect.provide(AnalyticsTestLayer)),
  );
});

describe("analytics event identity", () => {
  it.effect(
    "reuses a valid UUID and occurrence time for identical insert keys",
    Effect.fn(function* () {
      const analytics = yield* AnalyticsService;
      const posthog = yield* PosthogTest;

      const session = analytics.forSubject({ userId: "user-1" });
      const timestamp = new Date("2026-09-04T12:00:00Z");
      yield* session.capture(
        "file_download_url_issued",
        { file_id: "file-1", $insert_id: "request-1" },
        { timestamp },
      );
      yield* session.capture(
        "file_download_url_issued",
        { file_id: "file-1", $insert_id: "request-1" },
        { timestamp },
      );
      yield* session.capture(
        "file_download_url_issued",
        { file_id: "file-1", $insert_id: "request-2" },
        { timestamp },
      );
      const [first, repeated, distinct] = yield* posthog.getCapturedEvents;
      expect(first?.uuid).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(repeated?.uuid).toBe(first?.uuid);
      expect(repeated?.timestamp).toEqual(first?.timestamp);
      expect(distinct?.uuid).not.toBe(first?.uuid);
    }, Effect.provide(AnalyticsTestLayer)),
  );
});
