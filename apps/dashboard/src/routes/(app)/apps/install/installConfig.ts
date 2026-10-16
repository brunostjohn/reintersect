import type {
  PropsField,
  PropsForm,
  PropsIssue,
  UnsupportedField,
} from "$lib/components/editor/adapters/integrationPropsForm";
import type { ConfigIssue, ConfigIssueProblem, ConfigProblems } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Record } from "effect";
import { propsFormOf } from "$lib/components/editor/adapters/integrationPropsForm";

export const INSTALL_CONFIG_ID_PREFIX = "app-install-config";

const PROBLEM_OF_ISSUE = {
  required: "missing",
  number: "type",
} satisfies Record<PropsIssue, ConfigIssueProblem>;

interface InstallConfigFormOptions {
  readonly schema: unknown;
  readonly configuredKeys?: ReadonlyArray<string>;
}

interface MissingConfigOptions {
  readonly schema: unknown;
  readonly configuredKeys: ReadonlyArray<string>;
}

interface ConfigFieldLinesOptions {
  readonly form: PropsForm;
  readonly problems: ConfigProblems["fields"];
  readonly appName: string;
}

interface ConfigFieldLineOptions {
  readonly field: PropsField | UnsupportedField;
  readonly problem: ConfigIssueProblem;
  readonly appName: string;
}

export const installConfigFormOf = ({ schema, configuredKeys = [] }: InstallConfigFormOptions) =>
  propsFormOf(schema, { savedKeys: configuredKeys });

export const missingConfigFormOf = ({ schema, configuredKeys }: MissingConfigOptions) => {
  const form = installConfigFormOf({ schema, configuredKeys });
  const missing = ({ key, required }: PropsField | UnsupportedField) =>
    required && !Array.contains(configuredKeys, key);

  return {
    ...form,
    fields: Array.filter(form.fields, missing),
    unsupported: Array.filter(form.unsupported, missing),
  } satisfies PropsForm;
};

export const configFieldsOf = (form: PropsForm) => [...form.fields, ...form.unsupported];

export const configIssuesOf = (issues: Readonly<Record<string, PropsIssue>>) =>
  Array.map(
    Record.toEntries(issues),
    ([key, issue]): ConfigIssue => ({ key, problem: PROBLEM_OF_ISSUE[issue] }),
  );

export const configProblemsOf = (
  form: PropsForm,
  issues: ReadonlyArray<ConfigIssue>,
): ConfigProblems => {
  const keys = Array.map(configFieldsOf(form), ({ key }) => key);
  const [onForm, onFields] = Array.partition(issues, ({ key }) => Array.contains(keys, key));

  return {
    fields: Record.fromEntries(Array.map(onFields, ({ key, problem }) => [key, problem] as const)),
    form: Array.dedupe(Array.map(onForm, ({ problem }) => problem)),
  };
};

export const configFieldLine = ({ field, problem, appName }: ConfigFieldLineOptions) =>
  Match.value({ field, problem }).pipe(
    Match.when({ problem: "too-large" }, () => m.apps_install_config_error_too_large()),
    Match.when({ problem: "missing", field: { kind: "choice" } }, () =>
      m.apps_install_config_error_choose(),
    ),
    Match.when({ problem: "missing" }, () => m.apps_install_config_error_missing()),
    Match.when({ field: { kind: "number", integer: true } }, () =>
      m.apps_install_config_error_integer(),
    ),
    Match.when({ field: { kind: "number" } }, () => m.apps_install_config_error_number()),
    Match.orElse(() => m.apps_install_config_error_type({ app: appName })),
  );

export const configFormLine = (problem: ConfigIssueProblem, appName: string) =>
  Match.value(problem).pipe(
    Match.when("too-large", () => m.apps_install_config_error_too_large()),
    Match.when("unknown", () => m.apps_install_config_error_unknown({ app: appName })),
    Match.orElse(() => m.apps_install_config_errors_summary()),
  );

export const configFieldLines = ({ form, problems, appName }: ConfigFieldLinesOptions) =>
  Record.fromEntries(
    Array.filterMap(configFieldsOf(form), (field) =>
      Option.map(
        Record.get(problems, field.key),
        (problem) => [field.key, configFieldLine({ field, problem, appName })] as const,
      ),
    ),
  );
