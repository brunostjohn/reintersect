import { describe, expect, it } from "@effect/vitest";
import { slackConnectedNotice, slackDisconnectedNotice } from "./slackCopy";

const READ_ONLY_URL = "https://shared.reintersect.test/connect/conn_1/key_1";

const HOSTILE_NAMES = ["<!channel>", "*bold*", "<https://x|y>", "<@U0ADMIN> & <!here>"];

const controlSequences = (text: string) => text.match(/<[^>]*>/gu) ?? [];

describe("Slack channel notices", () => {
  it.each(HOSTILE_NAMES)("never lets the name %s act as Slack markup", (name) => {
    const connected = slackConnectedNotice({
      circleName: name,
      workspaceName: name,
      readOnlyUrl: READ_ONLY_URL,
    });
    const disconnected = slackDisconnectedNotice({ circleName: name, workspaceName: name });

    expect(controlSequences(connected)).toStrictEqual([
      `<${READ_ONLY_URL}|Follow along on Reintersect>`,
    ]);
    expect(controlSequences(disconnected)).toStrictEqual([]);
    expect(connected).not.toContain("<!");
    expect(disconnected).not.toContain("<!");
  });

  it("escapes the names and keeps the rest of the copy", () => {
    expect(
      slackDisconnectedNotice({
        circleName: "<!channel>",
        workspaceName: "*bold* & <https://x|y>",
      }),
    ).toBe(
      "This channel is no longer connected to *bold* &amp; &lt;https://x|y&gt;'s &lt;!channel&gt; circle on Reintersect. Messages here stay in Slack and are no longer shared.",
    );
    expect(
      slackConnectedNotice({
        circleName: "Launch partners",
        workspaceName: "Acme",
        readOnlyUrl: READ_ONLY_URL,
      }),
    ).toBe(
      `This channel is now connected to Acme's Launch partners circle on Reintersect. Each message here opens a conversation their team can see; reply in threads to keep it together. To remove your own messages from Reintersect, use \`/reintersect forget-me\`. <${READ_ONLY_URL}|Follow along on Reintersect>`,
    );
  });
});
