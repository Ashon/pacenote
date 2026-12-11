---
title: Todo
summary: What people ask of you in Slack and what you said you would do, gathered for you, with a click to finish or continue each.
kind: screen
order: 1
shot: todo
---

Todo keeps a short list of what people ask of you in Slack, and what you said you would do, so you do not keep it in
your head or scroll back for it.

![Todo with two open tasks, one opened to what came before it](shot:todo)

## Turn it on

1. Sign in to Claude Code on this Mac, and connect Slack in claude.ai's Settings > Connectors. Codex with ChatGPT's
   Slack app works too.
2. In Settings > Todo, turn on **Gather my tasks from Slack**. DMs stay out unless you turn on **Count DMs and group
   DMs**.
3. On Todo, choose **Collect now**. It takes a minute or two; the screen shows how far it got, and what it added.

Collect now reads Slack read only, through your AI tool's own Slack connector. Pacenote holds no Slack token for it.

## Today

Above the tabs, up to three lines: the ask that waits on you (one with a due date first, else the oldest), the task in
progress to pick up, and the one waiting longest on someone else. A line shows only when it has a task. With Sessions
on and one open, a fourth line, **Sessions**, says how many are your turn or working.

## The tabs

- **Open**: what someone asked you by name, in a DM or through a group that means you, and what you said you would do.
  A task in progress comes first.
- **Waiting**: what waits on someone else, the longest first. A task comes back to Open when a collection finds
  something new in its thread, or with **Back to open**. The tab shows once a task waits.
- **Maybe**: what the collection was not sure of, such as an `@here`. It stays out of the list until you keep it.
- **Done**: what you settled, with why, ten at a time. **Reopen** brings one back.
- **Collections**: the collections of the last 7 days, each opening its run.

## A task's buttons

- **Done** and **Dismiss** are one click. Dismiss can say why: not for me, already done, not worth it.
  With a task open, ⌘↩ is Done and ⌘⌫ Dismiss. Hold ⌘ to see each control's key.
- **Continue here** opens a Claude Code or Codex session right here in Pacenote, in the task's repository, with the
  task and what came before it written in, shown as the task's card with a note of yours under it, for you to start.
  The menu beside it opens Claude Code, Codex or opencode in your terminal or their app instead. On the session's page,
  **Wrap up** closes the task with what was done, as your AI reads it, and keeps what is left as tasks; **Close** closes
  the session. Until you close it or the task closes, the task opens that session again, the next day too, and typing
  there goes on from where it stopped.
- **Draft a reply** writes a reply for you to send in the thread. Pacenote never posts it.
- **More** has **Mark in progress** and **Waiting on someone else**. A task is in progress by itself when a session
  worked on it in the last day.

## Add a task of your own

**New task** (⌘N) adds one to Open, kept on This Mac. Its project is guessed from its words and can be changed; only a
project with a repository is offered, as a task joins a project by its repository.

With an AI set up, your AI fills in a task you add a moment later: its project, what kind it is, what to know and the
open task it carries on from, from your projects, your open tasks and the recent work in its repository. The row says
when it is filling it in; open the task to see what it filled in, with **Undo**. A task that looks like one you have
asks **Same task** or **Keep both**. Turn it off in Settings > Todo > **Fill in new tasks**.

## Group tasks that are one piece of work

Tasks that go together, such as a change, its test and its docs, can be one group: a row with its tasks under it, who
waits and what comes first. Its arrow folds the group, tasks and all, and Todo keeps it folded. With an AI set up, when three or more open tasks in one project look like one piece of
work, Todo asks above the list: **Group them** or **Not one piece**. You can also group a task yourself with More >
**Group with…**, and take one out with More > **Move out of the group**.

Your AI fills each group in from its tasks: what the work is, who waits for what, the earliest due and what to do
first. Open the group to see it, with **Undo**. **Continue here** on the group starts one session for all its open
tasks, and **Done all** closes them together with one note of what you did. Each task keeps its own row, and its own
reply to draft. Turn it off in Settings > Todo > **Group similar tasks**.

## Sort out with Pace, and plans across projects

**Sort out with Pace** above the list starts a conversation with Pace about your open tasks and projects. Pace only
reads: what it suggests comes as a card, **Pace suggests**, and nothing changes until you apply a line.

Work that crosses projects can be a plan: a group whose tasks are steps in order, each in its own project. Pace suggests
one on its card, and applying it makes the group a plan. Open the group to see each step done, next or waiting; **Prepare session** opens the
next step's session in its project, starting with how the steps before it ended. With **Start the next step when I wrap
one up** on, wrapping up a step starts the next one, unless another session works in its project.

Each project also keeps a note on Areas, which its new sessions start from and Pace keeps up to date as you wrap up.

Open tasks fade after 7 days and drop after 14.

## More

Who you are in Slack, the sessions you start yourself and when a task looks done are in
[Your tasks from Slack](../../tasks.md).
