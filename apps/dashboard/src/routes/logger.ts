import type {
  ExtendedLoggerFnOptions,
  Operation,
  OperationResultEnvelope,
} from "@ap0nia/eden-svelte-query";

export const reintersect = `
                             ########                            
                           ###########                           
                          #############                          
                          ##############                         
                          #############                          
                           ############                          
                            #########                            
                                                                 
  #########                                           #########  
#############                                       #############
#############                                       #############
##############                                     ##############
#############                                       #############
 ###########                                         ########### 
   #######                                             #######   
                              #####                              
                           ###########                           
                          #############                          
                          ##############                         
                #######   ##############  #######                
              ########### ############# ###########              
             ############# ########### #############             
             ##############   #####   ##############             
   #######   ##############  #######   #############   #######   
 ########### ############# ########### ############# ########### 
#############  ########## ############# ########### #############
##############   #####    ##############   #####   ##############
##############            #############             #############
#############             #############             #############
  #########                 #########                 #########  
                                                                 
                            #########                            
                           ############                          
                          #############                          
                          ##############                         
                          #############                          
                           ###########                           
                             ########                            
`
  .split("\n")
  .slice(1)
  .join("\n");

export const cowsay = `  _______________________________________
/ someone's snooping! if you like hacking \\
| things and making cool stuff, apply for |
| a job here:                             |
\\ https://join.com/companies/reintersect  /
  ---------------------------------------
         \\   ^__^ 
          \\  (oo)\\_______
             (__)\\       )\\/\\
                 ||----w |
                 ||     ||
    `;

export const printConsoleWelcomeMessage = () => {
  console.log(`%c${reintersect}`, "color: #ffffff; background: #9068F7;");
  console.log(cowsay);
};

const palettes = {
  css: {
    query: ["72e3ff", "3fb0d8"],
    mutation: ["c5a3fc", "904dfc"],
    subscription: ["ff49e1", "d83fbe"],
  },
  ansi: {
    regular: {
      // Cyan background, black and white text respectively
      query: ["\x1b[30;46m", "\x1b[97;46m"],

      // Magenta background, black and white text respectively
      mutation: ["\x1b[30;45m", "\x1b[97;45m"],

      // Green background, black and white text respectively
      subscription: ["\x1b[30;42m", "\x1b[97;42m"],
    },
    bold: {
      query: ["\x1b[1;30;46m", "\x1b[1;97;46m"],
      mutation: ["\x1b[1;30;45m", "\x1b[1;97;45m"],
      subscription: ["\x1b[1;30;42m", "\x1b[1;97;42m"],
    },
  },
} as const;

function constructPartsAndArgs(opts: ExtendedLoggerFnOptions) {
  const { direction, type, withContext, id, params } = opts;

  const parts: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const args: any[] = [];

  const path = params.path ?? "";

  if (opts.colorMode === "none") {
    parts.push(direction === "up" ? ">>" : "<<", type, `#${id}`, path);
  } else if (opts.colorMode === "ansi") {
    const [lightRegular, darkRegular] = palettes.ansi.regular[type];
    const [lightBold, darkBold] = palettes.ansi.bold[type];
    const reset = "\x1b[0m";

    parts.push(
      direction === "up" ? lightRegular : darkRegular,
      direction === "up" ? ">>" : "<<",
      type,
      direction === "up" ? lightBold : darkBold,
      `#${id}`,
      path,
      reset
    );
  } else {
    // css color mode
    const [light, dark] = palettes.css[type];
    const css = `
      background-color: #${direction === "up" ? light : dark};
      color: ${direction === "up" ? "black" : "white"};
      padding: 2px;
    `;

    parts.push("%c", direction === "up" ? ">>" : "<<", type, `#${id}`, `%c${path}%c`, "%O");
    args.push(css, `${css}; font-weight: bold;`, `${css}; font-weight: normal;`);
  }

  if (direction === "up") {
    args.push(withContext ? { params, context: opts.context } : { params });
  } else {
    args.push({
      params,
      result: opts.result,
      elapsedMs: opts.elapsedMs,
      ...(withContext && { context: opts.context }),
    });
  }

  return { parts, args };
}

type ColorMode = "ansi" | "css" | "none";

type ConsoleEsque = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  log: (...args: any[]) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  error: (...args: any[]) => void;
};

export type LoggerOptions = {
  c?: ConsoleEsque;
  colorMode?: ColorMode;
  withContext?: boolean;
};

type LoggerLinkFnOptions = Operation &
  (
    | {
        /**
         * Request result
         */
        direction: "down";
        result: OperationResultEnvelope<unknown>;
        elapsedMs: number;
      }
    | {
        /**
         * Request was just initialized
         */
        direction: "up";
      }
  );

type LoggerLinkFn = (opts: LoggerLinkFnOptions) => void;

/**
 * Maybe this should be moved to it's own package?
 */
export function defaultLogger(options: LoggerOptions): LoggerLinkFn {
  const { c = console, colorMode = "css", withContext } = options;

  return (props) => {
    const { params } = props;

    const { parts, args } = constructPartsAndArgs({ ...props, colorMode, params, withContext });

    const fn: "error" | "log" =
      props.direction === "down" &&
      props.result &&
      (props.result instanceof Error || ("error" in props.result && props.result.error))
        ? "error"
        : "log";

    c[fn].apply(null, [parts.join(" ")].concat(args));
  };
}
