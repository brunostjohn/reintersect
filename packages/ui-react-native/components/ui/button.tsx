import { cva, type VariantProps } from "class-variance-authority";
import { Platform, Pressable } from "react-native";
import { TextClassContext } from "#components/ui/text.tsx";
import { cn } from "#lib/utils.ts";

const buttonVariants = cva(
  cn(
    "group shrink-0 flex-row items-center justify-center gap-2",
    Platform.select({
      native: "rounded-full active:opacity-70",
      web: "rounded-md shadow-none focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive whitespace-nowrap outline-none transition-all focus-visible:ring-[3px] disabled:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
    }),
  ),
  {
    variants: {
      variant: {
        default: cn("bg-primary", Platform.select({ web: "hover:bg-primary/90" })),
        brand: cn("bg-brand-600", Platform.select({ web: "hover:bg-brand-700" })),
        destructive: cn("bg-destructive", Platform.select({ web: "hover:bg-destructive/90" })),
        outline: cn(
          Platform.select({
            native: "border border-border bg-background",
            web: "border-border bg-background border hover:bg-accent dark:bg-input/30 dark:border-input dark:hover:bg-input/50",
          }),
        ),
        secondary: cn("bg-muted", Platform.select({ web: "hover:bg-secondary/80" })),
        ghost: Platform.select({
          native: "active:bg-muted",
          web: "hover:bg-accent dark:hover:bg-accent/50",
        }),
        link: "",
      },
      size: {
        default: Platform.select({
          web: "h-10 px-4 py-2 sm:h-9 has-[>svg]:px-3",
          native: "min-h-[50px] px-5",
        }),
        sm: Platform.select({
          web: "h-9 gap-1.5 rounded-md px-3 sm:h-8 has-[>svg]:px-2.5",
          native: "min-h-9 gap-1.5 px-3.5",
        }),
        lg: Platform.select({
          web: "h-11 rounded-md px-6 sm:h-10 has-[>svg]:px-4",
          native: "min-h-[54px] px-6",
        }),
        icon: Platform.select({
          web: "h-10 w-10 sm:h-9 sm:w-9",
          native: "size-11",
        }),
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

const buttonTextVariants = cva(
  cn(
    Platform.select({
      native: "text-body font-semibold text-foreground",
      web: "text-foreground text-sm font-medium pointer-events-none transition-colors",
    }),
  ),
  {
    variants: {
      variant: {
        default: "text-primary-foreground",
        brand: "text-white",
        destructive: "text-white",
        outline: Platform.select({
          native: "text-foreground",
          web: "group-hover:text-accent-foreground",
        }),
        secondary: Platform.select({ native: "text-foreground", web: "text-secondary-foreground" }),
        ghost: Platform.select({
          native: "text-foreground",
          web: "group-active:text-accent-foreground",
        }),
        link: Platform.select({
          native: "font-medium text-foreground group-active:underline",
          web: "text-primary underline-offset-4 hover:underline group-hover:underline group-active:underline",
        }),
      },
      size: {
        default: "",
        sm: Platform.select({ native: "text-subhead", web: "" }),
        lg: "",
        icon: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

type ButtonProps = React.ComponentProps<typeof Pressable> &
  React.RefAttributes<typeof Pressable> &
  VariantProps<typeof buttonVariants>;

function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
      <Pressable
        className={cn(props.disabled && "opacity-40", buttonVariants({ variant, size }), className)}
        role="button"
        {...props}
      />
    </TextClassContext.Provider>
  );
}

export type { ButtonProps as Props, ButtonProps };
export {
  Button,
  buttonTextVariants as textVariants,
  buttonTextVariants,
  buttonVariants as variants,
  buttonVariants,
};
