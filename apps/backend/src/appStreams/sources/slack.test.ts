import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import blocksFixture from "#appStreams/__fixtures__/slack/blocks.json";
import interactiveFixture from "#appStreams/__fixtures__/slack/interactive.json";
import legacyAttachmentsFixture from "#appStreams/__fixtures__/slack/legacy-attachments.json";
import textOnlyFixture from "#appStreams/__fixtures__/slack/text-only.json";
import { AppStreamInvalidPayloadError } from "#appStreams/errors";
import { mrkdwnToMarkdown } from "./mrkdwn";
import { decodeSlackStreamEvent, isSlackPayload } from "./slack";

const markdownOf = (json: unknown) =>
  decodeSlackStreamEvent(json).pipe(
    Effect.map((event) =>
      event.body._tag === "Markdown" ? event.body.markdown : "unexpected document",
    ),
  );

describe("mrkdwnToMarkdown", () => {
  it.each([
    ["bold", "a *bold* word", "a **bold** word"],
    ["italic", "an _italic_ word", "an *italic* word"],
    ["italic inside identifiers", "snake_case_name stays", "snake_case_name stays"],
    ["strike", "a ~struck~ word", "a ~~struck~~ word"],
    [
      "labelled link",
      "see <https://example.com/a?b=1&amp;c=2|the docs>",
      "see [the docs](https://example.com/a?b=1&c=2)",
    ],
    ["bare link", "<https://example.com>", "[https://example.com](https://example.com)"],
    ["mailto with label", "<mailto:ops@example.com|Ops>", "[Ops](mailto:ops@example.com)"],
    [
      "mailto without label",
      "<mailto:ops@example.com>",
      "[ops@example.com](mailto:ops@example.com)",
    ],
    ["user mention", "ping <@U024BE7LH>", "ping @U024BE7LH"],
    ["channel mention", "in <#C024BE7LR|general>", "in #general"],
    ["channel without name", "in <#C024BE7LR>", "in #C024BE7LR"],
    ["here", "<!here> deploy", "@here deploy"],
    ["channel broadcast", "<!channel>", "@channel"],
    ["everyone", "<!everyone>", "@everyone"],
    ["subteam", "<!subteam^SAZ94GDB8|@oncall> look", "@oncall look"],
    ["date", "due <!date^1392734382^{date_short}|Feb 18, 2014>", "due Feb 18, 2014"],
    ["bullets", "• one\n• two", "- one\n- two"],
    ["inline code untouched", "run `*not bold* _nor_ <x>`", "run `*not bold* _nor_ <x>`"],
    ["code block untouched", "```\n*raw* _text_\n```", "```\n*raw* _text_\n```"],
    ["inline fenced block", "log: ```a *b*```", "log: \n```\na *b*\n```"],
    ["entities last", "a &lt;b&gt; &amp;amp;", "a <b> &amp;"],
    ["entities not reparsed as links", "&lt;https://example.com|x&gt;", "<https://example.com|x>"],
    ["bold link", "*<https://example.com|Release>*", "**[Release](https://example.com)**"],
  ])("converts %s", (_, input, expected) => {
    expect(mrkdwnToMarkdown(input)).toBe(expected);
  });
});

describe("isSlackPayload", () => {
  it("requires text, blocks, or attachments", () => {
    expect(isSlackPayload({ text: "hi" })).toBe(true);
    expect(isSlackPayload({ blocks: [] })).toBe(true);
    expect(isSlackPayload({ attachments: [] })).toBe(true);
    expect(isSlackPayload({ username: "bot" })).toBe(false);
    expect(isSlackPayload("text")).toBe(false);
  });
});

describe("decodeSlackStreamEvent", () => {
  it.effect("renders a text-only payload", () =>
    Effect.gen(function* () {
      const event = yield* decodeSlackStreamEvent(textOnlyFixture);

      expect(event.source).toBe("slack");
      expect(event.title).toEqual(
        Option.some("Deploy of api to production finished in 42s & all checks passed View run"),
      );
      expect(event.threadKey).toEqual(Option.none());
      expect(event.idempotencyKey).toEqual(Option.none());
      expect(yield* markdownOf(textOnlyFixture)).toBe(
        [
          "Deploy of **api** to *production* finished in 42s & all checks passed [View run](https://ci.example.com/runs/981)",
          "- 3 migrations applied",
          "- cache warmed for @here",
        ].join("\n"),
      );
    }),
  );

  it.effect("renders Block Kit blocks instead of the fallback text", () =>
    Effect.gen(function* () {
      expect(yield* markdownOf(blocksFixture)).toBe(
        [
          "## TypeError: Cannot read properties of undefined",
          "",
          "**[CHECKOUT-WEB-1Z](https://sentry.io/organizations/acme/issues/4521/)** in `cart/summary.tsx`",
          "First seen 2 minutes ago, affecting 18 users",
          "",
          "- **Environment:** production",
          "- **Release:** checkout-web@2026.09.24-3",
          "",
          "---",
          "",
          "Assigned to @U02ABCDEF · Project checkout-web",
          "",
          "[View issue](https://sentry.io/organizations/acme/issues/4521/)",
        ].join("\n"),
      );
    }),
  );

  it.effect("renders legacy attachments as quoted sections with the persona", () =>
    Effect.gen(function* () {
      const event = yield* decodeSlackStreamEvent(legacyAttachmentsFixture);

      expect(event.persona).toEqual({
        displayName: Option.some("GitHub Actions"),
        avatarUrl: Option.some(
          "https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png",
        ),
      });
      expect(yield* markdownOf(legacyAttachmentsFixture)).toBe(
        [
          "Workflow **CI** failed on `main`",
          "",
          "> [octocat](https://github.com/octocat)",
          ">",
          "> **[CI #1287](https://github.com/acme/web/actions/runs/1287)**",
          ">",
          "> Job `test (node 22)` failed after 4m 12s",
          ">",
          "> - **Repository:** [acme/web](https://github.com/acme/web)",
          "> - **Commit:** [9f8e7d6](https://github.com/acme/web/commit/9f8e7d6)",
          ">",
          "> GitHub Actions · 2026-09-21T14:13:20.000Z",
        ].join("\n"),
      );
    }),
  );

  it.effect("keeps url buttons and images and skips interactive-only elements", () =>
    Effect.gen(function* () {
      expect(yield* markdownOf(interactiveFixture)).toBe(
        [
          "**Release v4.2.0** is waiting for approval from @release-managers",
          "",
          "[Open release](https://deploy.example.com/releases/4.2.0)",
          "",
          "[Release diff](https://deploy.example.com/releases/4.2.0/diff.png)",
        ].join("\n"),
      );
    }),
  );

  it.effect("falls back to the attachment fallback and ignores non-https icons", () =>
    Effect.gen(function* () {
      const payload = {
        icon_url: "http://example.com/icon.png",
        attachments: [{ fallback: "Nightly *backup* done", color: "good" }],
      };
      const event = yield* decodeSlackStreamEvent(payload);

      expect(event.persona.avatarUrl).toEqual(Option.none());
      expect(yield* markdownOf(payload)).toBe("> Nightly **backup** done");
    }),
  );

  it.effect("rejects a payload that renders nothing", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        decodeSlackStreamEvent({ text: "  ", blocks: [{ type: "rich_text" }] }),
      );

      expect(exit).toEqual(Exit.fail(new AppStreamInvalidPayloadError({ reason: "empty" })));
    }),
  );
});
