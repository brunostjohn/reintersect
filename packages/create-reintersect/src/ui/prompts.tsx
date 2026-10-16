import type { ReactNode } from "react";
import type { ConfirmPrompt, SelectPrompt, TextPrompt } from "#types";
import { ConfirmInput, Select, TextInput } from "@inkjs/ui";
import { usePalette } from "@reintersect/sdk/internal/cli-kit";
import { Option } from "effect";
import { Box, Text } from "ink";
import { useState } from "react";

interface QuestionProps {
  readonly message: string;
  readonly children: ReactNode;
}

const Question = ({ message, children }: QuestionProps) => {
  const { accent } = usePalette();

  return (
    <Box gap={1}>
      <Text color={accent}>?</Text>
      <Text bold>{message}</Text>
      {children}
    </Box>
  );
};

const Answered = ({ message, answer }: { readonly message: string; readonly answer: string }) => {
  const { success } = usePalette();

  return (
    <Box gap={1}>
      <Text color={success}>✔</Text>
      <Text bold>{message}</Text>
      <Text dimColor>{answer}</Text>
    </Box>
  );
};

const ErrorLine = ({ text }: { readonly text: string }) => {
  const { danger } = usePalette();

  return <Text color={danger}>{text}</Text>;
};

interface QuestionView<P, A> {
  readonly prompt: P;
  readonly onAnswer: (value: A) => void;
}

export const TextQuestion = ({ prompt, onAnswer }: QuestionView<TextPrompt, string>) => {
  const [answer, setAnswer] = useState<string>();

  if (answer !== undefined) return <Answered message={prompt.message} answer={answer} />;
  return (
    <Box flexDirection="column">
      <Question message={prompt.message}>
        <TextInput
          placeholder={prompt.placeholder}
          onSubmit={(value) => {
            const chosen = value.trim() === "" ? prompt.placeholder : value.trim();

            setAnswer(chosen);
            onAnswer(chosen);
          }}
        />
      </Question>
      {Option.match(prompt.error, {
        onNone: () => null,
        onSome: (error) => <ErrorLine text={error} />,
      })}
    </Box>
  );
};

export const SelectQuestion = <A extends string>({
  prompt,
  onAnswer,
}: QuestionView<SelectPrompt<A>, A>) => {
  const [answer, setAnswer] = useState<A>();
  const ordered = [
    ...prompt.choices.filter((choice) => choice.value === prompt.initial),
    ...prompt.choices.filter((choice) => choice.value !== prompt.initial),
  ];

  if (answer !== undefined) {
    const label = ordered.find((choice) => choice.value === answer)?.label ?? answer;

    return <Answered message={prompt.message} answer={label} />;
  }
  return (
    <Box flexDirection="column">
      <Question message={prompt.message}>
        <Text dimColor>Use the arrow keys, then Enter</Text>
      </Question>
      <Select
        options={ordered.map((choice) => ({
          value: choice.value,
          label: choice.hint === undefined ? choice.label : `${choice.label}  ${choice.hint}`,
        }))}
        onChange={(value) => {
          const chosen = ordered.find((choice) => choice.value === value);

          if (chosen === undefined) return;
          setAnswer(chosen.value);
          onAnswer(chosen.value);
        }}
      />
    </Box>
  );
};

export const ConfirmQuestion = ({ prompt, onAnswer }: QuestionView<ConfirmPrompt, boolean>) => {
  const [answer, setAnswer] = useState<boolean>();
  const choose = (value: boolean) => () => {
    setAnswer(value);
    onAnswer(value);
  };

  if (answer !== undefined) {
    return <Answered message={prompt.message} answer={answer ? "Yes" : "No"} />;
  }
  return (
    <Question message={prompt.message}>
      <ConfirmInput
        defaultChoice={prompt.initial ? "confirm" : "cancel"}
        onConfirm={choose(true)}
        onCancel={choose(false)}
      />
    </Question>
  );
};
