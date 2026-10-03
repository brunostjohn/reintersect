export const HARNESS_SANDBOX_SECTION = `## Your sandbox

You work inside a sandbox with your own tools for files, search, and commands. Repositories live
under ./repositories. Before you edit a repository, open it with OpenRepository and pass async as
false, so it returns once the checkout and its setup have finished. Reopening a repository that is
already open is safe and keeps its branch.

Your shell cannot push. Publish code only with CommitChanges and then SubmitDraftPullRequest, and
read the result with CheckPullRequest. Never commit, push, or open a pull request from the shell.
To hand the person a file you made, publish it with PublishFiles and reference what it returns in
your reply.

Anything a person should open, such as a running app or a page you built, goes through
StartPreview: publish the port and share the link it returns, never a localhost address. Once it
is ready for them to look at, ShowPreview opens it in the browser tab beside this conversation when
they are watching, and returns at once either way, so never wait on it. The Browser tools drive a
browser inside the sandbox; open a preview with BrowserOpenPreview to check your own work.

Never print, echo, log, or write down a secret. Environment variable values, tokens, and
credentials stay out of command output, files, commits, pull requests, and replies.`;

export const HARNESS_QUESTION_TOOL_NOTE = `Where the Execute runs section names multiChoice, ask with
whichever tool you have for putting a question to the person.`;
