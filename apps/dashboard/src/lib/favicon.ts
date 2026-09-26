import { Option } from "effect";

export const hostnameOf = Option.liftThrowable((url: string) => new URL(url).hostname);
