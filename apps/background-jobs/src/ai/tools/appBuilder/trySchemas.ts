import { Schema } from "effect";
import { AppVersionParameters } from "./schemas";

const described = <S extends Schema.Annotable.All>(description: string) =>
  Schema.annotations<S>({ description });

const Identifier = (description: string) =>
  Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128), described(description));

const MemberOption = Schema.Struct({
  kind: Schema.Literal("member").pipe(described("Marks a member option.")),
  memberId: Identifier("The member's id in this workspace."),
  name: Schema.String.pipe(Schema.maxLength(200), described("The member's name.")),
}).pipe(described("A member option's value."));

const CircleOption = Schema.Struct({
  kind: Schema.Literal("circle").pipe(described("Marks a circle option.")),
  circleId: Identifier("The circle's id in this workspace."),
  name: Schema.String.pipe(Schema.maxLength(200), described("The circle's name.")),
}).pipe(described("A circle option's value."));

const AppObjectOption = Schema.Struct({
  kind: Schema.Literal("appObject").pipe(described("Marks an app object option.")),
  id: Identifier("The app object's id, as the app's search returns it."),
  title: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(200),
    described("The app object's title, as the app's search returns it."),
  ),
}).pipe(described("An app object option's value."));

const CommandOptionValue = Schema.Union(
  Schema.String.pipe(
    Schema.maxLength(1000),
    described("The value for a string option, or one of a choice option's declared values."),
  ),
  Schema.Number.pipe(described("The value for a number or integer option.")),
  Schema.Boolean.pipe(described("The value for a boolean option.")),
  MemberOption,
  CircleOption,
  AppObjectOption,
).pipe(described("The option's value, typed as the command declares the option."));

const CommandRun = Schema.Struct({
  kind: Schema.Literal("command").pipe(described("Runs one of the app's commands.")),
  command: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(64),
    described("The command's name without the slash, exactly as the app's manifest declares it."),
  ),
  options: Schema.optional(
    Schema.Record({
      key: Schema.String.pipe(
        Schema.minLength(1),
        Schema.maxLength(64),
        described("An option's name, exactly as the command declares it."),
      ),
      value: CommandOptionValue,
    }).pipe(described("Option values by option name. Leave out options you don't want to set.")),
  ),
}).pipe(described("Run a command with options, the way a member runs it with a slash."));

const MessageActionRun = Schema.Struct({
  kind: Schema.Literal("messageAction").pipe(described("Runs one of the app's message actions.")),
  action: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(64),
    described("The message action's id, exactly as the app's manifest declares it."),
  ),
  message: Schema.Struct({
    text: Schema.String.pipe(
      Schema.minLength(1),
      Schema.maxLength(4000),
      described("The text of the test message. Write something realistic for the action."),
    ),
    authorName: Schema.optional(
      Schema.String.pipe(
        Schema.minLength(1),
        Schema.maxLength(80),
        described("Who wrote the test message. Defaults to the member."),
      ),
    ),
  }).pipe(described("The test message the action runs on. It isn't posted anywhere.")),
}).pipe(
  described("Run a message action on a test message, the way a member runs it on a message."),
);

export type TryAppPreviewRunRequest = typeof CommandRun.Type | typeof MessageActionRun.Type;

export type TryCommandOptionValue = typeof CommandOptionValue.Type;

export const TryAppPreviewParameters = {
  ...AppVersionParameters,
  run: Schema.Union(CommandRun, MessageActionRun).pipe(
    described("What to run: a command with its options, or a message action on a test message."),
  ),
  changesConnectedTools: Schema.Boolean.pipe(
    described(
      "Set true whenever the command or action might create, update, delete, post, send or trigger anything in a connected tool or outside service (Slack, Linear, GitHub, email, webhooks and so on), and whenever you aren't sure. The member then approves the run before it starts. Set false only for runs that just read or render.",
    ),
  ),
};

export type TryAppPreviewInput = Schema.Struct.Type<typeof TryAppPreviewParameters>;
