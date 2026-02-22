# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# WSL Raycast Extension

## Project Overview

A Raycast extension for Windows that executes commands in WSL (Windows Subsystem for Linux). Provides inline command execution with streaming output, WSL shell history browsing, distro management, and Windows Terminal integration.

**Platform:** Windows only.
**Runtime:** Raycast's Node.js environment on Windows.

## Architecture

```
src/
├── execute-command.tsx      # Main "Execute WSL Command" - List + Detail view
├── list-distros.tsx         # "List WSL Distros" - shows installed distros
├── open-terminal.tsx        # "Open WSL Terminal" - no-view, launches wt.exe
├── lib/
│   ├── wsl.ts               # ALL wsl.exe interactions (exec, list, history)
│   ├── terminal.ts           # Windows Terminal (wt.exe) launch logic
│   └── preferences.ts       # Typed preference helpers
└── hooks/
    └── use-wsl-history.ts   # Hook: merges Raycast persistent state + WSL shell history
```

### Key Design Principles

1. **All WSL interaction goes through `src/lib/wsl.ts`** -- never call `wsl.exe` directly from components.
2. **Use `execFile` with argument arrays, not `exec` with string interpolation** -- prevents shell injection on the Windows side.
3. **Accumulate streaming output** -- append chunks to state, do not replace.
4. **Graceful degradation** -- if WSL is not installed, show a helpful error, do not crash.

## Tech Stack

- **@raycast/api** -- UI components (List, Detail, Action, ActionPanel, etc.)
- **raycast-toolkit** -- `usePersistentState` for persisting recently-used commands
- **child_process** (Node built-in) -- `execFile` and `spawn` for running `wsl.exe`
- **TypeScript** with React JSX

### What We Do NOT Use (and why)

- `shell-history` npm package -- reads macOS/Linux shell history from the host. We read history from inside WSL via `wsl.exe -- cat ~/.bash_history`.
- `shell-env` npm package -- resolves host shell environment. Not needed since commands run inside WSL.
- `run-applescript` -- macOS only.

## Critical Technical Details

### UTF-16LE from wsl.exe -l

`wsl.exe -l -v` and `wsl.exe -l -q` output **UTF-16LE with a BOM**. You MUST handle this:

```typescript
const { stdout } = await execFile("wsl.exe", ["-l", "-v"], { encoding: "buffer" });
const text = stdout.toString("utf16le").replace(/^\uFEFF/, "");
```

Regular command execution (`wsl.exe -- <cmd>`) outputs normal UTF-8.

### Command Execution Pattern

```typescript
// Correct: use execFile with args array
execFile("wsl.exe", ["-d", "Ubuntu", "--", "bash", "-ic", "ls -la /home"], callback);

// WRONG: never do string interpolation with exec
exec(`wsl.exe -d ${distro} -- ${command}`);  // SHELL INJECTION RISK
```

### Working Directory

The working directory preference is applied by prepending `cd '<dir>' && ` to the command string that runs inside WSL's bash. It is NOT set as the `cwd` option of `execFile` (that would be a Windows path). The path is single-quoted with embedded single quotes escaped using the POSIX `'\''` pattern to handle spaces.

### Distro Listing Parser

`wsl -l -v` uses fixed-width columns. Parse by reading column offsets from the header line (`indexOf("NAME")`, `indexOf("STATE")`, `indexOf("VERSION")`) then `substring()`. Do NOT split on whitespace -- distro names can contain spaces (e.g. "Ubuntu 22.04").

### Destructive Actions

Always gate mutations behind `confirmAlert()`. Use `Alert.ActionStyle.Destructive` (NOT `Action.Style.Destructive`) for the primary action style. This applies to "Remove from Recently Used" and "Set as Default Distro".

### Shortcut Conventions

- `Cmd+Shift+C` for Copy (never bare `Cmd+C` in List views -- conflicts with OS clipboard)
- `Cmd+T` for Open in Terminal
- `Cmd+E` for Edit Command
- `Cmd+D` for Set as Default
- `Cmd+R` for Refresh
- `Ctrl+X` for destructive remove actions

### Zsh History Parsing

Zsh with `EXTENDED_HISTORY` prefixes lines with `: timestamp:duration;`. Strip with:
```typescript
line.replace(/^:\s*\d+:\d+;/, "")
```

### Fish History Parsing

Fish history is YAML-like. Extract commands from lines matching `- cmd: (.+)`.

## Preferences

| Name | Type | Default | Description |
|------|------|---------|-------------|
| `defaultDistro` | textfield | (empty = WSL default) | WSL distribution name |
| `workingDirectory` | textfield | `~` | Default working directory inside WSL |
| `shellType` | dropdown | `bash` | Which history file to read (bash/zsh/fish) |

## Commands

| File | Command Title | Mode | Description |
|------|---------------|------|-------------|
| `execute-command.tsx` | Execute WSL Command | view | Type & run commands in WSL with inline output |
| `list-distros.tsx` | List WSL Distros | view | Show installed WSL distros with status |
| `open-terminal.tsx` | Open WSL Terminal | no-view | Launch Windows Terminal with WSL |

## Patterns to Follow

### Adding a new WSL interaction

1. Add the function to `src/lib/wsl.ts`.
2. Use `execFile("wsl.exe", [...args], { encoding: "buffer" })` for list commands, or `execFile("wsl.exe", [...args])` for regular commands.
3. Always handle the case where WSL is not installed (catch ENOENT).

### Adding a new command

1. Create `src/<command-name>.tsx`.
2. Register it in `package.json` under `commands`.
3. Use existing hooks and lib functions; do not duplicate WSL logic.

### Streaming command output

Use the `execWslStreaming()` function from `wsl.ts`. It returns a ChildProcess. Always kill it in the React `useEffect` cleanup:

```typescript
useEffect(() => {
  const child = execWslStreaming(cmd, distro, {
    onStdout: (data) => setOutput(prev => prev + data),
    onStderr: (data) => setOutput(prev => prev + data),
    onExit: () => setFinished(true),
  });
  return () => child.kill("SIGTERM");
}, [cmd]);
```

## Common Issues

- **"wsl.exe not found"**: WSL is not installed. The extension should detect this and show an error.
- **Garbled output from `wsl -l`**: You forgot UTF-16LE decoding. See the section above.
- **Command hangs**: Some interactive commands (like `top`, `vim`) will never exit. The 30-second timeout in `execWsl` prevents infinite hangs. For the streaming variant, the user can navigate away (triggers cleanup).
- **Empty history**: The history file might not exist, or the shell type preference might not match the distro's actual shell. Fail silently and return `[]`.

## Build & Development

```bash
npm install
npm run dev      # ray develop - hot reload
npm run build    # ray build
npm run lint     # ray lint
npm run fix-lint # ray lint --fix
```

## Gotchas

- **`@types/react@19`** is required to match the Raycast API peer dependency. React 18 types will cause build errors.
- **`platforms` in `package.json`** must use `"Windows"` (capitalized), not `"windows"`. The Raycast schema validator rejects lowercase.
- **No test framework** — Raycast extensions don't ship with a test runner. Verify changes via `npm run lint` + `npm run build` + manual testing in dev mode (`npm run dev`).
