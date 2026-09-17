import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Schema } from "effect";
import {
  CodingToolDependencies,
  CodingToolFailure,
  CommandCwd,
  CommandParameters,
  CommandWait,
  ExistingCommandParameters,
} from "./common";
import { CommandOutputPage, CommandResult } from "./schemas";

export const RunCommand = Tool.make("RunCommand", {
  dependencies: CodingToolDependencies,
  parameters: {
    ...CommandParameters,
    waitMilliseconds: CommandWait,
  },
  description:
    "Run a command visibly, stream its current output, and wait for completion for a bounded interval. A still-running result continues in the background.",
  success: CommandResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Run command")
  .annotate(InvocationStatus, { invoking: "Running a command", invoked: "Ran a command" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const StartCommand = Tool.make("StartCommand", {
  dependencies: CodingToolDependencies,
  parameters: CommandParameters,
  description:
    "Start a visible background command and return immediately. Use this for development servers and work that can continue while you do something else.",
  success: CommandResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Start command")
  .annotate(InvocationStatus, { invoking: "Starting a command", invoked: "Started a command" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const WaitCommand = Tool.make("WaitCommand", {
  dependencies: CodingToolDependencies,
  parameters: {
    ...ExistingCommandParameters,
    waitMilliseconds: CommandWait,
  },
  description:
    "Wait for more output or completion from an existing command for a bounded interval.",
  success: CommandResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Wait for command")
  .annotate(InvocationStatus, {
    invoking: "Waiting for a command",
    invoked: "Waited for a command",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const CheckCommand = Tool.make("CheckCommand", {
  dependencies: CodingToolDependencies,
  parameters: ExistingCommandParameters,
  description: "Read the latest status and bounded output for an existing command without waiting.",
  success: CommandResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Check command")
  .annotate(InvocationStatus, { invoking: "Checking a command", invoked: "Checked a command" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ReadCommandOutput = Tool.make("ReadCommandOutput", {
  dependencies: CodingToolDependencies,
  parameters: {
    ...ExistingCommandParameters,
    cursor: Schema.optional(
      Schema.String.pipe(
        Schema.maxLength(512),
        Schema.annotations({
          description:
            "Opaque continuation cursor from a previous ReadCommandOutput result. Omit to start from the beginning.",
        }),
      ),
    ),
    query: Schema.optional(
      Schema.String.pipe(
        Schema.minLength(1),
        Schema.maxLength(1000),
        Schema.annotations({
          description: "Text to search for in the complete output; returns the surrounding chunk.",
        }),
      ),
    ),
  },
  description:
    "Read another bounded page of a command's complete ordered output. Use the opaque continuation cursor, or search for specific diagnostic text, when the compact command result is insufficient.",
  success: CommandOutputPage,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Read command output")
  .annotate(InvocationStatus, {
    invoking: "Reading command output",
    invoked: "Read command output",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const SendCommandInput = Tool.make("SendCommandInput", {
  dependencies: CodingToolDependencies,
  parameters: {
    ...ExistingCommandParameters,
    input: Schema.String.pipe(
      Schema.maxLength(100_000),
      Schema.annotations({
        description: "Text written to the command's stdin, including any trailing newline.",
      }),
    ),
  },
  description: "Send stdin to an interactive command.",
  success: CommandResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Send command input")
  .annotate(InvocationStatus, { invoking: "Sending command input", invoked: "Sent command input" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const StopCommand = Tool.make("StopCommand", {
  dependencies: CodingToolDependencies,
  parameters: ExistingCommandParameters,
  description: "Stop an existing command and its isolated process session.",
  success: CommandResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Stop command")
  .annotate(InvocationStatus, { invoking: "Stopping a command", invoked: "Stopped a command" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const RunCode = Tool.make("RunCode", {
  dependencies: CodingToolDependencies,
  parameters: {
    language: Schema.Literal("python", "typescript", "javascript").pipe(
      Schema.annotations({ description: "Runtime for the program." }),
    ),
    code: Schema.String.pipe(
      Schema.minLength(1),
      Schema.maxLength(500_000),
      Schema.annotations({
        description: "Complete program source; it runs once from a temporary file.",
      }),
    ),
    cwd: CommandCwd,
  },
  description: "Run a visible ephemeral Python, TypeScript, or JavaScript program in the sandbox.",
  success: CommandResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Run code")
  .annotate(InvocationStatus, { invoking: "Running code", invoked: "Ran code" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);
