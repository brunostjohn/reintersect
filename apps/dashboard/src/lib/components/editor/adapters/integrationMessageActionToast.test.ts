import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { messageActionErrorToastOf } from "./integrationMessageActionToast";

describe("messageActionErrorToastOf", () => {
  it("explains a rejected run, since no card under the message will", () => {
    expect(
      messageActionErrorToastOf({ outcome: { status: "failed", reason: "missing" } }, "Acme"),
    ).toEqual(Option.some("Acme no longer offers this action."));
    expect(
      messageActionErrorToastOf({ outcome: { status: "failed", reason: "unavailable" } }, "Acme"),
    ).toEqual(Option.some("Acme didn't answer. Try again in a moment."));
  });

  it("leaves an app's failure to the card under the message", () => {
    expect(
      messageActionErrorToastOf(
        { invocationId: "invocation_1", outcome: { status: "failed", reason: "unavailable" } },
        "Acme",
      ),
    ).toEqual(Option.none());
  });

  it("stays quiet for replies, notices, private answers and deferred runs", () => {
    expect(
      messageActionErrorToastOf(
        {
          invocationId: "invocation_1",
          outcome: {
            status: "completed",
            replyId: "message_9",
            notice: { tone: "success", text: "Filed" },
          },
        },
        "Acme",
      ),
    ).toEqual(Option.none());
    expect(
      messageActionErrorToastOf(
        { invocationId: "invocation_1", outcome: { status: "completed" } },
        "Acme",
      ),
    ).toEqual(Option.none());
    expect(messageActionErrorToastOf({ invocationId: "invocation_1" }, "Acme")).toEqual(
      Option.none(),
    );
  });
});
