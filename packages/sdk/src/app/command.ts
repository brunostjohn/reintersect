import type { BlocksRecord, BlocksRequire } from "./blockBase";
import type { Scope } from "./catalogTypes";
import type { CommandContext, CommandDef, CommandOptions, CommandOptionsOf } from "./commandTypes";
import type {
  InvocationHandlerResult,
  InvocationResult,
  ProgressOptions,
  ResultRequires,
} from "./invocationTypes";
import type { CheckEnv, ConfigNeed, ConfigOf, EnvOf, EnvRecord, NoEnv } from "./needsTypes";
import type { RuntimeHandler, RuntimePieceOptions } from "./pieces";
import type { CheckSchema } from "./schemaTypes";
import type { CommandSpec } from "./specTypes";
import { commandOptionsOf } from "./commandOptions";
import { assertName } from "./names";
import { needsOf, progressVisibility } from "./pieces";

export interface DefineCommandOptions<O, Sc, BR, E, ConfigSchema> {
  readonly description: string;
  readonly options?: O;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly blocks?: BR;
  readonly env?: E & CheckEnv<E>;
  readonly config?: CheckSchema<ConfigSchema>;
  readonly progress?: ProgressOptions;
}

interface RuntimeCommandOptions extends RuntimePieceOptions {
  readonly description: string;
  readonly options?: unknown;
}

export function defineCommand<
  const Name extends string,
  R extends InvocationResult,
  O extends CommandOptions | undefined,
  const Sc extends Scope = never,
  const BR extends BlocksRecord = NoEnv,
  const E extends EnvRecord = NoEnv,
  ConfigSchema = undefined,
>(
  name: Name,
  options: DefineCommandOptions<O, Sc, BR, E, ConfigSchema>,
  handler: (
    context: CommandContext<CommandOptionsOf<O>, Sc, BR, EnvOf<E>, ConfigOf<ConfigSchema>>,
  ) => InvocationHandlerResult<R>,
): CommandDef<Name, Sc, ResultRequires<R> | BlocksRequire<BR>, EnvOf<E>, ConfigNeed<ConfigSchema>>;
export function defineCommand(
  name: string,
  options: RuntimeCommandOptions,
  handler: RuntimeHandler,
): object {
  const label = `Command "${name}"`;
  const commandOptions = commandOptionsOf(label, options.options);

  const spec: CommandSpec = {
    name: assertName("command name", name),
    description: options.description,
    options: commandOptions.fields,
    parseOptions: commandOptions.parse,
    progress: progressVisibility(options.progress),
    handle: handler,
    ...needsOf(label, options),
  };

  return Object.freeze({ "~kind": "command", name, "~id": `command:${name}`, "~spec": spec });
}
