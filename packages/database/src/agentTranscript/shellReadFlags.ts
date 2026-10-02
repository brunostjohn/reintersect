export const NL_VALUE_FLAGS = new Set(["-b", "-d", "-f", "-h", "-i", "-l", "-n", "-s", "-v", "-w"]);

export const HEAD_VALUE_FLAGS = new Set(["-n", "-c", "--lines", "--bytes"]);

export const FOLLOW_FLAGS = ["-f", "-F", "--follow", "--retry"];

export const SED_VALUE_FLAGS = new Set([
  "-e",
  "-f",
  "-l",
  "--expression",
  "--file",
  "--line-length",
]);

export const SED_QUIET_FLAGS = ["-n", "--quiet", "--silent"];

export const SED_WRITE_FLAGS = ["-i", "--in-place", "-f", "--file"];

export const RG_VALUE_FLAGS = new Set([
  "-e",
  "-f",
  "-g",
  "-t",
  "-T",
  "-m",
  "-A",
  "-B",
  "-C",
  "-M",
  "-j",
  "-d",
  "-E",
  "-r",
  "--regexp",
  "--file",
  "--glob",
  "--iglob",
  "--type",
  "--type-not",
  "--type-add",
  "--type-clear",
  "--max-count",
  "--after-context",
  "--before-context",
  "--context",
  "--max-columns",
  "--threads",
  "--max-depth",
  "--encoding",
  "--replace",
  "--sort",
  "--sortr",
  "--color",
  "--colors",
  "--ignore-file",
  "--max-filesize",
  "--path-separator",
  "--context-separator",
  "--field-match-separator",
  "--field-context-separator",
  "--engine",
]);

export const RG_COMMAND_FLAGS = ["--pre", "--pre-glob", "--hostname-bin", "--search-zip", "-z"];

export const GREP_VALUE_FLAGS = new Set([
  "-e",
  "-f",
  "-m",
  "-A",
  "-B",
  "-C",
  "-D",
  "-d",
  "--regexp",
  "--file",
  "--max-count",
  "--after-context",
  "--before-context",
  "--context",
  "--include",
  "--exclude",
  "--exclude-dir",
  "--exclude-from",
  "--label",
  "--color",
  "--colour",
  "--devices",
  "--directories",
  "--binary-files",
]);

export const LS_VALUE_FLAGS = new Set([
  "-I",
  "-w",
  "-T",
  "--ignore",
  "--hide",
  "--width",
  "--tabsize",
  "--sort",
  "--time",
  "--time-style",
  "--format",
  "--color",
  "--quoting-style",
  "--indicator-style",
  "--block-size",
]);

export const FIND_ACTIONS = new Set([
  "-exec",
  "-execdir",
  "-ok",
  "-okdir",
  "-delete",
  "-fprint",
  "-fprint0",
  "-fprintf",
  "-fls",
]);

export const FIND_NAME_TESTS = new Set(["-name", "-iname", "-path", "-ipath", "-wholename"]);

export const OUTPUT_FLAGS = ["-o", "--output"];

export const NO_VALUE_FLAGS: ReadonlySet<string> = new Set();

export const PATTERN_FLAGS = ["-e", "--regexp"];

export const PATTERN_FILE_FLAGS = ["-f", "--file"];
