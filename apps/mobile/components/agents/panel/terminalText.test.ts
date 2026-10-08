/// <reference types="jest" />

import { terminalText } from "./terminalText";

describe("terminal text", () => {
  const chunk = (content: string) => ({ cursor: 0, stream: "Stdout" as const, content });

  it("strips escape sequences and settles carriage returns", () => {
    const escape = String.fromCharCode(27);

    expect(
      terminalText([chunk(`${escape}[32mok${escape}[0m\n`), chunk("10%\r50%\r100%\n\n")]),
    ).toBe("ok\n100%");
  });
});
