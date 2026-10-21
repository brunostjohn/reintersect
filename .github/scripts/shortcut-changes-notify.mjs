// Keeps one label and one sticky comment on a pull request in step with the
// shortcut scan in shortcut-changes.mjs. The workflow runs this through
// actions/github-script, which supplies the Octokit client and event context.

export const SHORTCUT_COMMENT_MARKER = "<!-- shortcut-changes -->";

export const renderShortcutComment = ({ watchers, summary }) =>
  [
    SHORTCUT_COMMENT_MARKER,
    `${watchers} this pull request changes keyboard shortcuts.`,
    "",
    summary.trim(),
  ].join("\n");

export const renderShortcutClearedComment = () =>
  [SHORTCUT_COMMENT_MARKER, "This pull request no longer changes keyboard shortcuts."].join("\n");

const isConflict = (error) => error?.status === 422;

const ensureLabel = async ({ github, owner, repo, label }) => {
  try {
    await github.rest.issues.createLabel({
      owner,
      repo,
      name: label,
      color: "5319e7",
      description: "Adds, removes or remaps a keyboard shortcut",
    });
  } catch (error) {
    if (!isConflict(error)) throw error;
  }
};

// Posting the comment once per pull request is what notifies the watchers;
// later pushes update the same comment so nobody hears about a pull request
// twice.
export const syncShortcutNotice = async ({
  github,
  owner,
  repo,
  pullNumber,
  pullLabels,
  changed,
  label,
  watchers,
  summary,
}) => {
  const comments = await github.paginate(github.rest.issues.listComments, {
    owner,
    repo,
    issue_number: pullNumber,
    per_page: 100,
  });
  const existing = comments.find((comment) =>
    (comment.body ?? "").startsWith(SHORTCUT_COMMENT_MARKER),
  );
  const labelled = pullLabels.includes(label);

  if (changed) {
    const body = renderShortcutComment({ watchers, summary });
    if (!labelled) {
      await ensureLabel({ github, owner, repo, label });
      await github.rest.issues.addLabels({
        owner,
        repo,
        issue_number: pullNumber,
        labels: [label],
      });
    }
    if (existing === undefined) {
      await github.rest.issues.createComment({ owner, repo, issue_number: pullNumber, body });
      return { action: "notified" };
    }
    if (existing.body !== body) {
      await github.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body });
    }
    return { action: "updated" };
  }

  if (labelled) {
    await github.rest.issues.removeLabel({ owner, repo, issue_number: pullNumber, name: label });
  }
  if (existing !== undefined) {
    const body = renderShortcutClearedComment();
    if (existing.body !== body) {
      await github.rest.issues.updateComment({ owner, repo, comment_id: existing.id, body });
    }
    return { action: "cleared" };
  }
  return { action: "unchanged" };
};
