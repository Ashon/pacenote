---
title: Skills
summary: Turn work you repeat into a skill your AI tools load, drafted from your sessions and run the same way each time.
kind: screen
order: 3
---

Pacenote keeps your Agent Skills and links them into Claude Code, Codex and opencode. When a week's recap finds work you
did three times or more, it suggests a skill, and your AI drafts it from the sessions that did that work.

## Make a skill run the same way each time

A skill written only as prose leaves the agent to work out the commands again each time, and it may run them a little
differently. When the work always runs the same commands, Pacenote drafts them into the skill as written, so the agent
runs them in order instead of improvising.

A skill drafted this way has two sections:

- **Run**: first the values that change from one time to the next, each named once as a placeholder with what it is, such
  as `$VERSION: the version to cut`. Then one `bash` block with the exact commands, in the order your sessions ran them.
- **Checks**: commands with the result each must give, such as "exits 0", "the file exists" or "the output contains".
  When a check fails, the agent stops and asks you.

For a release, the block under Run might read:

```bash
git log --oneline "v$PREVIOUS..HEAD"
pnpm check
git tag "v$VERSION" && git push origin "v$VERSION"
```

The agent works things out on its own only outside the block. Work with no fixed commands, such as a review or a
write-up, gets no Run block.

## What Pacenote does

- **Drafts it from your sessions**: the commands come from what your sessions ran, with this version, this branch or
  this pull request turned into placeholders.
- **Sources for each line**: every line, commands included, names the sessions it came from. A line no session is behind
  is marked. A tune with such a line can't be saved until you edit that line or remove it.
- **Takes secrets out**: tokens, internal hosts, links and email addresses become placeholders before anything is
  saved, inside the block too.
- **Asks for care**: the draft doesn't put code that downloads and runs something (`curl ... | sh`), `sudo`, `rm -rf` on
  a variable or `eval` in the block unless every session ran exactly that, and then it says so in that step.
- **You review it**: the draft is yours to read, change and save. A tune later proposes changes line by line, in the
  same shape.

## Limits

- Nothing runs from Pacenote. The agent runs the block, and its own permission prompts still apply.
- The commands are what your sessions ran. Read the block before you save it, as you would any script, and read the
  steps outside it too: the care rule above binds only the block, and the agent may run what a step in prose asks for.
- A skill holds a single file, `SKILL.md`, so the commands live in its Run block rather than in a separate script file.
