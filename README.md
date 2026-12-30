# OpenCode Project Memory

> **Research branch, based on v1.5.1.** See [Learning pilot](LEARNING.md) for experimental behavior and limits. Use `main` for installation.

[![Windows checks](https://github.com/Sanz2610/opencode-project-memory/actions/workflows/test.yml/badge.svg)](https://github.com/Sanz2610/opencode-project-memory/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Give OpenCode a small, searchable memory for each project. Save decisions as local Markdown, bring relevant notes into a conversation, and pick up where you left off with a short list of recently edited files.

**Windows · OpenCode V2 · Node.js 22+ · PowerShell**

Works with or without [Context Mode](https://github.com/mksglu/context-mode). No `npm install`, database setup, or background model required. Notes included in a request count toward token usage and may reach your model provider.

**New in 1.5:** Manage permissions and notes in the [Desktop dashboard](#desktop-dashboard-experimental). Each project now defaults to 100 active notes. Automatic context still has an 800-character JSON budget. New stores start locked. Updates preserve existing grants. [Provider exposure](PRIVACY.md) · [Security](SECURITY.md)

## Install with an agent

Paste this into OpenCode:

> Install https://github.com/Sanz2610/opencode-project-memory globally for my Windows account. Follow the README, preserve my existing configuration and notes, and verify the installation.

## Installation and verification

These steps are for both agents and human users. Run them as your regular Windows user. The installer targets `%USERPROFILE%\.config\opencode`. If you use a custom config directory, review the paths before installing.

1. Check `node --version` (22 or later). Clone the repository **outside** your project and OpenCode configuration directories:

   ```powershell
   git clone https://github.com/Sanz2610/opencode-project-memory.git
   cd opencode-project-memory
   ```

2. Review [the installer](install.cjs), [server plugin](plugins/project-memory) and [Desktop panel](plugins/project-memory-panel). Run each command below, stopping if any step fails:

   ```powershell
   node release-test.cjs
   node panel-test.cjs
   node install.cjs
   node install.cjs check
   node auto-test.mjs "$HOME\.config\opencode"
   ```

3. In OpenCode, verify that `local-project-memory` is active and the four commands below are available. Check for the separate `project-memory-panel` entry with GUI support on Desktop. Server discovery alone does not verify that a window has enabled the panel. OpenCode normally reloads changes automatically. Use `/reload` if needed. If the host doesn't expose plugin status, report which local checks passed and leave runtime activation unverified.

The installer checks for conflicting files before copying anything. If it finds a conflict, inspect the differences before proceeding. Installing this project requires no provider changes or Context Mode installation.

## Desktop dashboard (experimental)

1. In a local project session, open **Project Memory** from the side panel launcher (More in narrow windows) or choose **Project Memory: Open dashboard** in the command palette. The Desktop shortcut is `/project-memory`. If missing, check **Settings → Extensions → Plugins** and reload the GUI plugin. Desktop may ask you to trust its `process` capability.
2. Opening the panel loads local settings. After session restoration or a provider change, select **Load settings** if shown. Check the resolved folder, the selected provider and its endpoint. To enable automatic recall and edit drafts, choose **Trust current provider** and confirm.
3. **Settings → Manual access** enables skills, CLI and dashboard note management across **all providers** for that folder. Leave it off if you only want automatic recall. Once enabled, the dashboard shows the active count, **Browse notes** and **New note**. Open a note to edit, reconfirm, archive or restore it. Use lowercase hyphenated IDs such as `build-ci`.
4. **Settings** also lets you remove providers and choose a note limit of **40**, **100** (default) or **200**. Lowering the limit keeps existing notes searchable and editable. Additions and restores stop until there is space. **Lock all** revokes both grants without deleting notes. Close the panel and start a new chat after revocation.

The optional panel targets OpenCode Desktop GUI contract 1.22 and the standard Windows installation. It launches a short-lived Node process for each local action. It does not open a web port or post actions to chat. Use a trusted Node installation on PATH. The panel shows a snapshot: refresh after external changes. Use the terminal fallback below on unsupported clients or when process access is unavailable.

## Authorize a project (user action)

Agents: leave permissions unchanged. Never use the dashboard or helper scripts to grant yourself access. Tests use an isolated store.

In your own PowerShell terminal, open the exact project directory. Check your provider's ID and endpoint in OpenCode first. Replace `example-provider` with the actual ID, **never an API key**.

```powershell
$access = "$HOME\.config\opencode\skills\memo-recall\access.cjs"
node $access status
node $access set example-provider
```

This permits automatic hints and draft tracking for that provider ID. The four manual commands and the save skill remain locked. Each `set` replaces all previous grants in the current directory. More options:

| PowerShell command | Effect |
| --- | --- |
| `node $access set example-provider second-provider` | Permit automatic hooks for two provider IDs. |
| `node $access set example-provider --manual` | Also allow manual memory reads and writes **under any provider**. |
| `node $access set --manual` | Manual access only, under any provider. |
| `node $access lock` | Revoke both grants. Existing notes remain on disk. |
| `node $access capacity 200` | Set the active note limit to 40, 100 or 200 independently of grants. |

Manual tools have no verified provider identity. Enable `--manual` only if you trust every model and tool that might receive the results. Grants cover the entire project store. They persist across reinstalls. Start a new conversation after changing providers or revoking access. These controls govern the plugin, not an agent with unrestricted shell or filesystem access.

## Everyday use

Open the project folder and work as usual. For example:

- **“From now on, use pnpm here because CI checks the lockfile.”** With both grants, the plugin prompts the current agent to save an explicit project rule. Look for a note ID to confirm it was saved.
- **“Update the SQLite migration.”** The plugin looks for relevant notes and includes up to two in the outgoing request.
- **“Continue where we left off.”** The agent can see a recent checkpoint and up to four recently edited file paths. An edit alone says nothing about whether tests passed.

Older notes need a stronger match to appear automatically. Short technical terms such as `pnpm`, `CSS`, and `Vite` can match note text even when the ID is different. Reading a note never boosts its priority. To refresh a rule, say “I confirm that the `build-ci` rule still applies” or use `/memo-review confirm build-ci`. Confirmation updates the date without rewriting the rule. All active notes remain searchable.

Automatic recall uses keywords. For precise control, use the commands directly:

| Command | What it does |
| --- | --- |
| `/remember Use pnpm because CI checks pnpm-lock.yaml.` | Save a project decision. Run `/remember` without arguments to review up to three suggestions before saving. |
| `/checkpoint` | Replace the project's handoff note with the goal, verified progress, open questions, and next step. |
| `/recall` | Show the checkpoint first. Try `/recall SQLite`, `/recall SQLite page 2`, or `/recall review all matches for SQLite`. |
| `/memo-review` | List notes by ID. Try `/memo-review inspect build-ci`, `/memo-review archive build-ci`, or `/memo-review restore build-ci`. |

## What stays on your machine?

Starting in 1.2, explicitly confirmed notes get a checksum in their Markdown header and priority for relevant queries for 90 days. Older notes still work. Before downgrading, back up the store: earlier readers skip notes with the new header.

Use `<private>...</private>` to skip this plugin's automatic memory handling for the entire turn. This does **not** redact the prompt sent to the model or disable other tools, chat history, or Context Mode. Never paste secrets.

| Data | Location | Retention |
| --- | --- | --- |
| Decisions, lessons, preferences, and manual checkpoint | `%LOCALAPPDATA%\OpenCodeNotes\` | Kept until you change or remove them. Checkpoints older than 30 days remain available through `/recall`. |
| Temporary edit drafts | `%LOCALAPPDATA%\OpenCodeMemoryAuto\` | Scoped to one provider ID. Excluded after 14 days; disk cleanup needs eligible automatic activity. |

Each folder has its own store. Git branches in the same folder share notes. Moving a project or switching machines does **not** transfer its memory. Files are plain text; keep credentials and sensitive data out of notes and filenames.

See [Automation and privacy](AUTOMATION.md) for matching rules, storage limits, troubleshooting, and how to disable automatic recall or writes.

## Update or uninstall

Run these commands from your clone. To update, fetch the latest code, review the changes, and run `node install.cjs update` only after approving replacements. Verify with `node install.cjs check`.

To uninstall, use the **same version you installed** and run `node install.cjs uninstall`. It removes matching program files and preserves your memory stores. Modified files cause the operation to stop for review.

Updates and uninstallations back up affected files under `%USERPROFILE%\.config\opencode\memory-backups\`. Restoring an earlier customization is a manual step.

## Development

The tests use temporary data. Windows CI runs on Node.js 22 and 24.

| Command | Coverage |
| --- | --- |
| `node test.cjs` | Project isolation, search, revisions, archiving, and malformed notes |
| `node race.cjs` | Concurrent writes and abandoned lock recovery |
| `node contention.cjs` | Stress test with eight processes updating separate notes 300 times each |
| `node release-test.cjs` | Clean install, conflicts, updates, backups, uninstall, simulated hooks, and standalone PowerShell use |
| `node benchmark.cjs` | Retrieval calls, JSON size, and median cold vs. warm lookup time for 40 synthetic notes; this does not measure billed tokens |
| `node scale-test.cjs` | 40/100/200 notes, ambiguous queries, cache bounds, latency, lowering capacity and restoring notes |
| `node panel-test.cjs` | Simulated Desktop controls driving the installed Node helper in a temporary Windows profile |

## License

[MIT](LICENSE) © 2026 Sanz2610.
