import { PollAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";

export const canonicalizePolls = (root: HTMLElement) => {
  const polls = Array.from(root.querySelectorAll<HTMLElement>('[data-type="poll"]'));

  for (const poll of polls) {
    const attrs = Schema.decodeUnknownOption(Schema.parseJson(PollAttrsSchema))(poll.dataset.poll);
    if (Option.isNone(attrs)) {
      poll.remove();
      continue;
    }

    const canonical = root.ownerDocument.createElement("div");
    canonical.dataset.type = "poll";
    canonical.dataset.poll = JSON.stringify(attrs.value);
    const question = root.ownerDocument.createElement("p");
    question.textContent = attrs.value.question;
    const options = root.ownerDocument.createElement("ul");
    options.append(
      ...attrs.value.options.map(({ label }) => {
        const option = root.ownerDocument.createElement("li");
        option.textContent = label;
        return option;
      }),
    );
    canonical.append(question, options);
    poll.replaceWith(canonical);
  }

  return polls.length > 0;
};
