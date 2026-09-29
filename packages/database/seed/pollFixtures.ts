import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "./ids";

export const POLL_PLAYGROUND_TEAM_ID = "pollplaycircle00000000000";
export const POLL_PLAYGROUND_SLUG = "poll-playground";

export const pollPlaygroundId = (kind: string, key: string) =>
  `pollplay${kind}${key}`.padEnd(24, "0");

interface PollFixtureOptions {
  key: string;
  question?: string;
  labels?: readonly string[];
  allowMultiple?: boolean;
  responses?: readonly (readonly number[])[];
  state?: "manual" | "expired" | "reopened";
  closesAt?: number;
}

export const pollFixtures = (now: number) => {
  const poll = ({
    key,
    question = "When should we run the team demo?",
    labels = ["Monday morning", "Wednesday afternoon", "Friday lunchtime"],
    allowMultiple = false,
    responses = [],
    state,
    closesAt,
  }: PollFixtureOptions) => {
    const id = pollPlaygroundId("poll", key);
    const options = labels.map((label, position) => ({
      id: pollPlaygroundId("option", `${key}${String(position).padStart(2, "0")}`),
      label,
    }));
    const votes = responses.flatMap((choices, index) =>
      choices.map((position) => ({
        memberId: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID, FABIA_MEMBER_ID][index],
        optionId: options[position].id,
      })),
    );

    return {
      attrs: {
        id,
        question,
        options,
        allowMultiple,
        closesAt: state === "expired" ? now - 60_000 : (closesAt ?? null),
        published: true,
      },
      votes,
      firstVotedAt: votes.length > 0 ? new Date(now - 120_000) : null,
      closedAt: state === "manual" || state === "expired" ? new Date(now - 30_000) : null,
      manuallyClosed: state === "manual",
      closureVersion: state === "manual" || state === "expired" || state === "reopened" ? 1 : 0,
    };
  };

  return {
    posts: [
      {
        key: "01",
        title: "01 · Unanswered single choice and reply polls",
        instructions:
          "Edit this post to change the question, move choices with the arrow buttons, or add options with Enter. Escape returns to the surrounding editor. The first response locks wording. Try the reply and nested reply polls below too.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "01" })],
      },
      {
        key: "02",
        title: "02 · Unanswered multiple choice",
        instructions:
          "Choose more than one answer. Tab moves through controls; Space toggles a checkbox. Before the first response, edit the post to change the question, choices, or selection mode.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "02", allowMultiple: true })],
      },
      {
        key: "03",
        title: "03 · Named responses and your selected answer",
        instructions:
          "Bruno, Austin, and Fabia have responded. Open View responses, change Bruno's selection, then remove it. Counts and percentages update without changing the authored text.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "03", responses: [[0], [1], [0]] })],
      },
      {
        key: "04",
        title: "04 · Multiple selections and respondent percentages",
        instructions:
          "Bruno has two selections. Toggle either one and inspect the named responses. Percentages use people as the denominator, so the option percentages can total more than 100%.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "04", allowMultiple: true, responses: [[0, 2], [1, 2], [2]] })],
      },
      {
        key: "05",
        title: "05 · Withdraw the only vote to unlock wording",
        instructions:
          "Only Bruno has responded, so the wording is locked and removing the poll asks for confirmation. As Bruno, remove the vote and edit the post: with every vote withdrawn, the question, choices, order, and selection mode are editable again. Responding again locks them.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "05", responses: [[1]] })],
      },
      {
        key: "06",
        title: "06 · Manually closed without responses",
        instructions:
          "Voting is disabled. Open Poll settings to reopen with no deadline or a future deadline. No one has responded yet, so wording remains editable in the post editor.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "06", state: "manual" })],
      },
      {
        key: "07",
        title: "07 · Manually closed with named responses",
        instructions:
          "Results stay visible after closing. Reopen from Poll settings to accept more responses; previous votes and the wording lock remain.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "07", state: "manual", responses: [[0], [1], [0]] })],
      },
      {
        key: "08",
        title: "08 · Expired deadline with responses",
        instructions:
          "The deadline has passed, so voting is disabled. To reopen, clear the old deadline or choose a future time. The seed has already marked this closure as notified.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "08", state: "expired", responses: [[1], [1], [2]] })],
      },
      {
        key: "09",
        title: "09 · Reopened poll retaining earlier responses",
        instructions:
          "This poll has completed one closure and is open again. Earlier votes remain visible and the question cannot change. Try changing or withdrawing your response.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "09", state: "reopened", responses: [[0], [2]] })],
      },
      {
        key: "10",
        title: "10 · Future deadline",
        instructions:
          "This poll closes seven days after it was first seeded. Poll settings shows your local timezone. Change its deadline, clear it, or close it manually.",
        authorId: BRUNO_MEMBER_ID,
        polls: [poll({ key: "10", closesAt: now + 7 * 86_400_000 })],
      },
      {
        key: "11",
        title: "11 · Long text and twenty choices",
        instructions:
          "Resize the window to check wrapping and scroll through all twenty choices. Edit this unanswered poll to inspect disabled Add option at the limit, reorder controls, and keyboard navigation.",
        authorId: BRUNO_MEMBER_ID,
        polls: [
          poll({
            key: "11",
            allowMultiple: true,
            question:
              "Which parts of our onboarding should we improve before the next team starts using Reintersect across their conversations, decisions, and connected tools?",
            labels: Array.from(
              { length: 20 },
              (_, index) =>
                `${String(index + 1).padStart(2, "0")} · Help a new teammate find the conversations, project decisions, and connected references they need for their first week`,
            ),
          }),
        ],
      },
      {
        key: "12",
        title: "12 · Fabia's two polls and non-author controls",
        instructions:
          "Fabia owns both polls. As Bruno, you can respond and inspect results but cannot change the deadline, close, reopen, or edit the wording. Responses on one poll do not change the other.",
        authorId: FABIA_MEMBER_ID,
        polls: [
          poll({
            key: "12a",
            question: "Where should we meet?",
            labels: ["Office", "Remote", "Either"],
            responses: [[], [1], [0]],
          }),
          poll({
            key: "12b",
            question: "What should we cover?",
            labels: ["Product demo", "Customer feedback", "Next week's plan"],
            allowMultiple: true,
          }),
        ],
      },
    ],
    replies: [
      {
        key: "13",
        instructions:
          "A poll can live in a reply. Respond here or edit this reply to try its keyboard controls.",
        poll: poll({
          key: "13",
          question: "How long should the demo be?",
          labels: ["15 minutes", "30 minutes", "45 minutes"],
        }),
      },
      {
        key: "14",
        instructions:
          "This is a nested reply poll. Its responses are independent from the parent reply and post.",
        poll: poll({
          key: "14",
          question: "What should we share afterwards?",
          labels: ["Recording", "Written notes", "Slides"],
          allowMultiple: true,
          responses: [[], [0, 1]],
        }),
      },
    ],
    drafts: [
      {
        key: "01",
        title: "Poll draft · Blank and incomplete",
        poll: {
          ...poll({ key: "draft01" }).attrs,
          question: "",
          options: poll({ key: "draft01" })
            .attrs.options.slice(0, 2)
            .map((option) => ({ ...option, label: "" })),
          published: false,
        },
      },
      {
        key: "02",
        title: "Poll draft · Ready to publish",
        poll: { ...poll({ key: "draft02", closesAt: now + 86_400_000 }).attrs, published: false },
      },
    ],
  };
};
