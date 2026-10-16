<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    BOLD,
    badge,
    block,
    CODE,
    footer,
    ITALIC,
    isoFromNow,
    line,
    link,
    status,
    text,
    time,
    uiText,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Text/Text",
    component: BlockUiStoryHarness,
  });

  const ROLES = block(
    "Body, muted and footer text",
    line("Body text carries the main content of a block."),
    line("Muted text is for owners, sources and other secondary details.", { muted: true }),
    footer(line("Footer text is always the quiet meta line.")),
  );

  const MARKS = block(
    "Text with inline marks",
    uiText(
      undefined,
      text("3 checks failed", [BOLD]),
      text(" on "),
      text("main", [CODE]),
      text(", last run "),
      time(isoFromNow(-12 * 60_000), "relative"),
      text(". "),
      text("Retrying", [ITALIC]),
      text(" is safe; see the "),
      text("runbook", [link("https://docs.example.com/runbooks/ci")]),
      text(". Old steps are "),
      text("struck through", [{ type: "strike" }]),
      text("."),
    ),
  );

  const ATOMS = block(
    "Atoms that sit next to each other without a space",
    uiText(
      undefined,
      status("success", "38 deployed"),
      badge({ label: "prod", tone: "info" }),
      time(isoFromNow(-3 * 60_000), "relative"),
      text(" and a long code run "),
      text("feat/review-tab-with-line-comments-and-live-updates-0f3c9a2", [CODE]),
      text(" that wraps with its border intact."),
    ),
  );

  const LONG =
    "This paragraph keeps going so the clamp has something to cut. The export worker restarted 214 times while the queue drained, the rollback finished at 11:30, and the incident review is booked for Thursday afternoon with billing, payments and the platform team. A-very-long-unbroken-identifier-like-feat/review-tab-with-line-comments-and-live-updates-0f3c9a2 should still wrap inside the block.";

  const CLAMPED = block(
    "Clamped text always offers Show more",
    line(LONG, { maxLines: 1 }),
    line(LONG, { maxLines: 2, muted: true }),
    line(LONG, { maxLines: 3 }),
    line("Short text with a clamp shows no toggle.", { maxLines: 2 }),
  );

  const UNCLAMPED = block("Long unbroken text", line(LONG));

  const RTL = block(
    "Text in a right-to-left language",
    line("השרת חזר לפעול אחרי שהגיבוי הסתיים. אין צורך בפעולה נוספת."),
    line("تمت إعادة تشغيل الخادم بعد اكتمال النسخ الاحتياطي.", { muted: true }),
  );
</script>

<Story name="Roles" args={{ tree: ROLES }} />
<Story name="Roles, dark" args={{ tree: ROLES, theme: "dark" }} />
<Story name="Roles, in a reply thread" args={{ tree: ROLES, surface: "thread" }} />
<Story name="Inline marks and links" args={{ tree: MARKS }} />
<Story name="Inline marks and links, dark" args={{ tree: MARKS, theme: "dark" }} />
<Story name="Adjacent atoms, narrow" args={{ tree: ATOMS, width: "narrow" }} />
<Story name="Clamped lines" args={{ tree: CLAMPED }} />
<Story name="Clamped lines, narrow" args={{ tree: CLAMPED, width: "narrow" }} />
<Story name="Long unbroken text, narrow" args={{ tree: UNCLAMPED, width: "narrow" }} />
<Story name="Right to left" args={{ tree: RTL, dir: "rtl" }} />
