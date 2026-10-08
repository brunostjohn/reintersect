import { useColorScheme } from "nativewind";
import { Platform, TextInput, type TextInputProps } from "react-native";
import { cn } from "#lib/utils.ts";

const NATIVE_FIELD_TEXT = "font-sans text-[16px] text-foreground";

function Input({ className, ...props }: TextInputProps & React.RefAttributes<TextInput>) {
  const { colorScheme } = useColorScheme();

  return (
    <TextInput
      keyboardAppearance={colorScheme ?? "default"}
      className={cn(
        "font-sans text-foreground flex w-full min-w-0 flex-row items-center",
        Platform.select({
          native: cn(
            NATIVE_FIELD_TEXT,
            "h-11 rounded-md border border-input bg-transparent px-3 py-0",
          ),
          web: "dark:bg-input/30 border-input bg-background h-10 rounded-md border px-3 py-1 text-base leading-5 shadow-sm shadow-black/5 sm:h-9",
        }),
        props.editable === false &&
          cn(
            "opacity-50",
            Platform.select({ web: "disabled:pointer-events-none disabled:cursor-not-allowed" }),
          ),
        Platform.select({
          web: cn(
            "placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground outline-none transition-[color,box-shadow] md:text-sm",
            "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
            "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
          ),
          native: "placeholder:text-muted-foreground",
        }),
        className,
      )}
      {...props}
    />
  );
}

export { Input, NATIVE_FIELD_TEXT };
