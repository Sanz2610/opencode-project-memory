# Automation and privacy

[Back to the README](README.md) · [OpenCode server hooks](https://opencode.ai/docs/build/plugins/server/#hooks)

## How automatic recall works

Use the [Desktop dashboard](README.md#desktop-dashboard-experimental) or [local terminal](README.md#authorize-a-project-user-action) for project authorization. A provider grant covers automatic hints and drafts. Saving durable notes via skills also requires manual permission.

The experimental plugin uses four hooks and makes no separate model requests.

1. **`prompt`** keeps a message ID and a hash in memory. The plugin skips recognized opt-outs and manual memory commands.
2. **`context`** checks the active user message against that ID, falling back to the hash if an ID is missing. It checks the session directory and excludes child sessions. Relevant notes are marked as untrusted historical data and added to the outgoing request. The saved chat stays unchanged.
3. **`execute.after`** records recent edits only when a completed tool reports added or modified files in `result.metadata.files`. The plugin filters paths and skips deleted files, external paths, and unsupported file types. Edits made through a terminal or another application may be invisible to it.
4. **`compaction`** checks repeated, previously eligible project statements for [local review](LEARNING.md) when suggestions are enabled. It leaves the model request and result untouched.

The request can include up to two notes or a checkpoint and an edit draft. The budget is 800 UTF-16 code units of JSON after escaping, plus a short label. OpenCode may send the same context again during later tool steps. Included notes and paths may be processed by your model provider and count toward token usage.

When a message suggests a lasting project rule, the plugin reminds the current agent to use `memo-save`. The agent decides whether the request is explicit enough. Ask for the saved note ID if the decision matters. The plugin does not train a model or turn past responses into permanent rules.

## Which project and session?

Open the folder you want to work in. Each resolved directory has a separate store. Automatic lookup stays in that folder. From a parent workspace, manual commands can target a named child, for example `/recall for the demo-app folder`.

When you ask to resume work, the plugin looks for a manual checkpoint up to 30 days old. It prefers a draft from the same session (14 days). A different session's draft in the same folder is eligible for only 24 hours and marked `crossSession`. If several sessions are possible, the history flags that ambiguity. Confirm the target and inspect the current files before acting, especially after switching Git branches.

Drafts contain a timestamp, a derived project/provider/session identifier, and up to four filtered relative paths. They omit prompts, replies, file contents, and tool output. Paths can still reveal sensitive information. An edit may be recorded even if the overall turn is later cancelled. Deleted files are filtered out when resuming. A draft is only recalled under the same provider ID. Pre-1.5 drafts lack a provider binding and are skipped. Durable notes and the manual checkpoint remain shared across allowed providers.

## Search and storage limits

**Automatic hints.** Strong matches cover all ID terms or at least two distinct keywords. A relevant confirmation within 90 days gets priority, but a weak confirmation cannot displace a strong match. Exact IDs can break ties. When equally ranked ordinary matches outnumber the slots left, that group is omitted. Only a strong match can fill the second slot. A weak match expires after 90 days for lessons and 180 days for decisions and preferences. Notes are kept whole. Keyword ranking can miss semantically relevant rules; try an exact ID or manual search.

**Confirmation.** The agent reads the current revision and calls `confirm` on explicit request. This updates the UTC date and adds a `confirmed:` checksum in the Markdown header. It detects edits to the ID, date, kind or text; it is not authentication. A repeat confirmation on the same day is a no-op. A stale revision fails. Reading a note never boosts it. Existing notes without a marker stay searchable and can be reconfirmed. Older versions cannot parse the new header.

**Duplicate and conflict checks.** Creating, editing or restoring a durable note checks other readable active notes for exact duplicates of the same type (ignoring surrounding whitespace), opposite statements such as `Use pnpm` and `Never use pnpm`, and differing single-value assignments like `PORT=3000` and `PORT=3001`. The write stops for review. Automatic hints are withheld if another active rule contradicts them, even if that rule is too old to appear by itself. Manual search still shows both. These literal checks can miss paraphrases or flag legitimate exceptions. Review the two IDs and archive a superseded rule only when appropriate. Nothing is automatically merged or deleted.

**Local cache.** Each plugin instance can reuse as many parsed notes in RAM as the current capacity. The next lookup adjusts the cache to changes. Each lookup checks file identity, size, modification time and change time. Entries are re-read after 60 seconds of cache age, checked lazily on access. No background timer, new disk index or access log is required. Manual operations bypass the cache. A request already in progress can still reuse its original hint until the next prompt.

### Manual lookup

Explicit confirmation also checks other active notes before refreshing a rule. Exact duplicate checks normalize Unicode to NFC, so equivalent encodings of accented text match. Case and internal whitespace are preserved.

- The active limit is 100 by default, configurable to 40 or 200 via the panel or CLI (`capacity.txt` in the store). One checkpoint counts as one slot. Each note is a single line of up to 420 UTF-16 code units.
- Manual search checks IDs, note types, and content. An exact ID comes first, then results are ranked by matching terms and date. Search distinguishes `C`, `C++`, and `C#` and supports accent-insensitive Vietnamese text.
- If no exact terms match, manual search can suggest prefixes of at least four Latin letters, such as `deploy` for `deployment`. Automatic recall skips prefix-only results. Synonyms can be missed.
- Regular search returns three full notes per page and up to five short previews. An exhaustive scan returns eight notes per page without previews. Restart at page one if notes change during a scan.
- With Context Mode available, skills can use `ctx_execute`, `ctx_resume`, and session-scoped `ctx_search`. Otherwise, PowerShell passes JSON to the local Node.js CLI. Both paths use the same Markdown store.

## Retention and controls

Manual notes are plain Markdown in `%LOCALAPPDATA%\OpenCodeNotes\<folder-id>\`. Ask `/memo-review show storage path` for the exact directory. Archiving moves a note into `archive/` and is reversible. Replacing a note overwrites its previous contents. There is no built-in encryption, synchronization, or version history.

Temporary drafts are plain JSON in `%LOCALAPPDATA%\OpenCodeMemoryAuto\`. After 14 days without a recorded edit, a draft stops appearing in recall. Only eligible automatic activity with writes enabled periodically removes expired, validated drafts for the current project. Locked, disabled, inactive or read-only projects can retain files indefinitely. Cleanup skips malformed files, links, and unrelated files. It does not touch Markdown notes, source files, Git history, OpenCode chats, or Context Mode indexes.

For a persistent control, create an empty file in `%USERPROFILE%\.config\opencode\` for all projects, or in the specific project's **Markdown store** for just that project:

| File | Effect |
| --- | --- |
| `memo.off` | Disable automatic memory hooks. |
| `memo.readonly` | Allow automatic recall while suppressing automatic drafts and save reminders. |

Remove the file to resume permitted automation. These flags leave existing data and separate manual grants intact. A phrase such as “don't use memory” can skip automation for one turn, but natural-language detection is best effort. Neither option disables chat history or Context Mode.

## Troubleshooting

- **Diagnostics:** The plugin emits a generic console warning at most once per error category per plugin instance, without note text or filenames. Check server logs if available and use `/memo-review` to inspect skipped notes. This does not guarantee a visible chat notification.

- **Missing notes:** Check that you opened the same folder. Moving a folder changes its storage key. Check `/memo-review` for skipped files and `/recall` for older checkpoints.
- **Unreadable notes:** `/memo-review` can identify malformed or filtered notes by ID when safe. After explicit approval, quarantine moves the original to `archive/`. Repair it locally before restoring it. Oversized or linked files require manual inspection. Keep private contents out of chat.
- **Write lock:** Writers retry transient contention for up to about 2.5 seconds before reporting a busy lock. A busy response means the write did not start. Check the note again before retrying. The next write can recover a lock if its owner process has exited. For an unknown owner, stop all writers and inspect `.writing` in the affected store. Only after confirming no writer is active, rename the abandoned lock directory to preserve it for inspection.
- **Verification:** `node auto-test.mjs` uses simulated hooks and temporary notes. `node auto-test.mjs "$HOME\.config\opencode"` tests the installed files. These checks do not establish how a particular model will respond in live sessions.

## Background AI evaluation

No background model runs in this release. In a small design experiment, DeepSeek V4.1 Flash compressed three fictional English handoffs (CI, database migration, authentication) to at most 155 characters each. Using the `o200k_base` vocabulary as a common estimate, the three originals totaled 187 tokens and summaries 114. The batch prompt and response cost roughly 255 + 115 tokens. At 73 tokens saved per full reuse, all three summaries would need to be reused about six times each to offset that cost. We excluded wrappers, hidden reasoning, cache pricing and tool overhead. These are estimates, not provider billing or production measurements.

One summary called a missing 401 regression test “401 untested,” which overstates the available evidence. Shortening a handoff can change its meaning. A background feature would need explicit consent for its destination, a usage budget, verification of conditions and evidence that the summaries actually get reused.
