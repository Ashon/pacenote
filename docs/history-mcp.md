# Run history for AI tools (MCP)

Pacenote records each mention Pace answered: the request and where it came from, every tool call with its result, and the
answer. With **Settings > History & logs > Share with AI tools** on, the other AI tools on your Mac (Claude Code, Codex and
anything else that speaks MCP) can read that history through Pacenote's MCP server, and pick up where Pace left off: "what did
Pace find about web-01 this morning?", or the background of a draft PR Pace opened.

Pacenote only offers its own history. Which tools use it is up to you: Pacenote adds itself to a tool only when you click
Add for that tool. How it fits with your tasks is drawn in [Architecture](architecture.md#your-tasks-and-ai-tools).

## Adding it to a tool

Turn on **Share with AI tools** (or, for your tasks, Settings > Todo > Gather my tasks from Slack). The same settings card then
lists Claude Code, Codex and opencode, each with its state and one button:

| State | What it means | Button |
| --- | --- | --- |
| Not added | The tool does not have Pacenote | Add |
| Connected | The tool has this app's server, and it answers | Remove |
| Runs another Pacenote | The tool has a server from a moved app or a dev build | Use this app |
| Does not reach Pacenote | The tool has this app's server, but it does not start or answer | Add again |
| Not installed | The tool's CLI is not on the PATH | |

The buttons run the tools' own CLIs: `claude mcp add-json --scope user` (after `claude mcp remove`, since Claude Code does not
replace a server of the same name), `codex mcp add` and `opencode mcp add --global`, so every project has the server. To
check, Pacenote asks Claude Code (`claude mcp get pacenote`, which starts the server), and for Codex and opencode starts the
server they have registered and lists its tools over MCP. opencode's CLI cannot take a server out, so Remove takes it out of
opencode's global config (`~/.config/opencode/opencode.jsonc` or `opencode.json`, or under `$XDG_CONFIG_HOME`) itself,
leaving its comments and other servers as they were. Check again runs them once more.

To add it by hand instead, **Add it by hand** under the list shows the commands, filled in with the paths of the app you are
running:

```sh
# Claude Code
claude mcp add pacenote --scope user --env ELECTRON_RUN_AS_NODE=1 -- \
  '/Applications/Pacenote.app/Contents/MacOS/Pacenote' \
  '/Applications/Pacenote.app/Contents/Resources/app/tools/history-mcp.mjs'
```

```toml
# Codex: ~/.codex/config.toml
[mcp_servers.pacenote]
command = "/Applications/Pacenote.app/Contents/MacOS/Pacenote"
args = ["/Applications/Pacenote.app/Contents/Resources/app/tools/history-mcp.mjs"]
env = { ELECTRON_RUN_AS_NODE = "1" }
```

The server runs with the app's own Node (`ELECTRON_RUN_AS_NODE=1`), so no Node install is needed, and the tool starts it only
when it needs it (stdio, no port). Pacenote does not need to be running.

### In a sandboxed tool

A tool that runs its MCP servers in a sandbox, such as opencode in a Seatbelt profile, can keep the settings file
(`~/.pacenote/settings.json`, which holds the Slack tokens) from the server. The server then starts without it and reads
its switches from its environment: set `TASKS=on` for the task tools and `HISTORY_SHARE=on` for the run tools there,
beside `ELECTRON_RUN_AS_NODE=1`. It reads only `tasks*.json`, `tasks-activity.jsonl`, `you.json`, `desktop.json`,
`recaps.json`, `spent.json`, `skills.json`, `skills-uses.json`, `skills/` and `runs/` in `~/.pacenote`, and writes only
the task files, `you.json`, `skills.json` and `skills/` (`save_skill`), with their `.tmp` and `.lock` files, so the
sandbox can allow those and deny the rest. The skills the app links into the tool's skills folders lead into
`~/.pacenote/skills`, so the tool needs to read that folder to load them. `my_skills` looks at each tool's folders
(`~/.claude`, `~/.codex`, `~/.agents`, `~/.config/opencode` and the repositories' skills folders) to say which tools
have a skill linked; a sandbox that denies one of those shows that tool as not on the Mac there, though the app still
links it. `my_work`, `my_recap` and the session tools also read Claude Code's and Codex's session logs
(`~/.claude/projects`, `~/.codex/sessions`); a sandbox that denies those gets shorter answers from them.

## Tools

The run tools return Pace's answers to mentions. The task collections the app keeps in the run history stay out: they read
your own Slack.

| Tool | What it returns |
| --- | --- |
| `recent_runs` | The latest runs, newest first: id, status, when, channel, requester, the request, the reasoner, how many tools it used. `limit` (default 10, at most 50), `status` |
| `search_runs` | Runs whose request, channel, requester, answer or error contains `query`. `status`, `since` (ISO 8601), `limit` |
| `get_run` | One run in full: the request and its Slack link, each tool call and command with its result (cut to 1500 characters), the answer or error (and its cause, such as `auth` or `limit`), outputs, token use. `include_prompt` adds the prompt Pace sent to the reasoner |
| `collect_context`, `add_tasks`, `close_task`, `add_followup`, `my_tasks` | Your tasks from Slack, collected by the tool with its own Slack connector, and the ones a session keeps: see [Your tasks from Slack](tasks.md). These answer only while Settings > Todo > Gather my tasks from Slack is on, separately from sharing the run history, and `add_tasks`, `close_task` and `add_followup` write |
| `my_work` | Where you contribute, from your tasks and sessions: your areas, how you contribute to each, what is open there and what you did lately; see [Where you contribute](you.md). It answers with the task tools and only reads |
| `my_recap` | What you did in a day, a week or a month, by area: done tasks, your commits' subjects, days of work, what is still open, and what was written up; see [Recap](recap.md). It answers with the task tools and only reads |
| `my_skills` | The skills you keep in Pacenote: what each is for, where it applies (all your work, or an area and its repositories) and whether it applies in this folder, its state (draft, in use, resting), which tools have it linked, how many sessions used it in the last 30 days, when it was last used and whether you said it helped. `state` lists only those. It answers with the task tools and only reads |
| `save_skill` | Saves a new skill as a draft (name, a line on what it is for, the instructions; for all your work or `here`, the area of this folder's repository). It is linked into no tool: you read it and turn it on in Pacenote (Areas > Skills) |

The run tools are read-only. The history is the one the desktop app shows (`PACENOTE_DATA_DIR`, by default `~/.pacenote`).

## Privacy and safety

- **Off by default.** The switch is read from the settings file on every call, so turning it off stops the tools at once, even
  in a session that already started the server. While it is off, every call answers with how to turn it on.
- **Secrets are redacted** in everything the tools return, with the same patterns as the broker's output (tokens, keys,
  passwords). The history can still hold your team's Slack messages and what the tools saw, such as logs and file contents,
  so share it only with tools you would show that to.
- **Run content is data.** Requests come from Slack users and results from tools, so a run can contain text that reads like an
  instruction. The server says so in its instructions and in every result, for the tool's model to treat it as data.
- **Local only.** The server talks to the tool that started it over stdio. It opens no port and sends nothing anywhere.

## From the repository

`pnpm mcp` runs the server from source (`src/tools/history-mcp.ts`). `pnpm bundle` builds `build/tools/history-mcp.mjs`,
which a development run's settings card points to. `HISTORY_SHARE` set in the environment at launch overrides the settings
file.
