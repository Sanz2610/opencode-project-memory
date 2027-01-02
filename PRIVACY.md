# Privacy and data flow

This describes the **1.7 preview**. Local storage does not guarantee local inference. When you use a hosted model, assume it can receive recalled information.

| Path | Data that may reach the model |
| --- | --- |
| Automatic recall | Selected note IDs, dates, confirmation status and text. Resume requests can include checkpoint text, timestamps and relative paths of recently edited files. |
| Optional global recall | The text of one relevant, approved preference with a `global` label. |
| Manual commands and skills | Requests and tool results, including full notes, archive entries, revisions or local paths. A multi-page search can expose more data than automatic recall. |
| Desktop panel | Actions use a local Node helper via stdin/stdout. No chat message or inference request is created by the panel. The process capability is powerful; review the plugin before approving it. |
| Other OpenCode tools | Anything the agent reads through tools available under its permissions, including direct file reads. The plugin does not mediate these tools. |

The automatic hook adds context to outgoing model requests. It does not rewrite the underlying user message in stored chat. A provider may see the same context again during tool steps. The model may quote it in a response or pass it to another tool. Check the host, other plugins, gateway and provider for their own logging, retention and training policies.

The plugin does not run a separate background model or send its own analytics. It has **no per-note disclosure permissions or encrypted vault**. A provider ID is a configuration label, not proof of the endpoint or model. Verify project overrides, proxies, gateways and routing before granting access.

## Project grants

When a local session opens, the Desktop panel can ask the local helper whether the folder already has grants. This check returns a boolean, reads no note bodies and sends no model request. Where supported, a background tab is added once per eligible session per window. Focusing a restored tab refreshes its local status. Closing a tab does not revoke grants.

The plugin can send an authorized automatic recall provider a short status notice indicating that a related choice is pending or paused, or that a draft was created. The notice omits the stored content, tool names and IDs. A local hold file can also contain the proposed tool code and a fingerprint of the previous note revision. Accepting a proposal replaces the original note. Activity in other tools, including independent history searches, is outside this plugin's control.

The [local authorization command](README.md#authorize-a-project-user-action) and [Desktop dashboard](README.md#desktop-dashboard-experimental) write `access.json` inside the current folder's Markdown store, outside the repository. Missing, invalid or unreadable policies deny access. The installer does not create grants. The policy remains after uninstall.

Local review lets the Desktop helper count, browse and change notes. It leaves the standard CLI and skills locked. Manual access includes review. The helper cannot authenticate that a human clicked a button: a process with shell access can also launch it. Close the panel after use. Revocation does not redact past outputs or stop operations already in flight.

Global preferences live as plaintext Markdown in `%LOCALAPPDATA%\OpenCodeNotes\global-preferences`. Global review grants the dashboard in this folder access to **all** shared preferences, including archived and unapproved entries. It is independent of project review and manual access. Global recall requires both automatic trust and a separate grant for the same provider in this folder. Removing trust clears that grant. Approval applies across all opted-in folders and providers in the account. **Copy to Global** keeps the project original and creates an unapproved copy. Learning and suggestions never write global preferences. Archive or edit a preference to stop future recall everywhere; locking one folder leaves other grants intact.

Explicit learning and suggestions require independent provider grants. Learned rules are stored as pending Markdown and require local approval before automatic recall. Approved rules become available to other trusted providers in this project. Conflict markers and pending rules survive revocation. Older releases do not understand these restrictions; use isolated test stores. The local suggestion queue stores controlled tool and scope codes and timestamps. Items expire from view after seven days; disk cleanup occurs on the next queue write. See [Learning experiments](LEARNING.md).

The automatic privacy filter skips detected sensitive prompts and may also reject benign examples. It cannot detect every secret. It does not remove the original prompt from chat, hide it from providers or govern other tools. Explicit `<private>` remains available.

Provider-specific draft filenames prevent automatic reuse across provider IDs. Reauthorizing the same ID can make an unexpired draft available again. Notes and saved checkpoints are shared within the folder. A different model or endpoint under a trusted ID inherits the same automatic grant.

- Automatic recall checks the exact, case-sensitive provider ID supplied by OpenCode for each model request. A missing ID or a provider change stops further automatic hints for that turn. Draft writes recheck the grant for the last authorized request. Tool events may lack provider identity.
- Manual tools (including `ctx_execute` and the Node CLI) cannot verify who receives results. They require a separate `--manual` grant. **This is not scoped to an allowlisted provider.** It enables the save skill, search, archive access and writes across providers in that folder.
- An allowlist does not recall data from previous requests. It cannot prevent access by a process that can run arbitrary code or modify the policy, the plugin or the vault. Use OS permissions or an isolated environment for that boundary. Never put secrets into the policy.

## Choosing a boundary

- For sensitive projects, disable the automatic hooks **before sending a prompt**. Create an empty `memo.off` file in `%USERPROFILE%\.config\opencode\` for the account or in the project's Markdown store for that folder. Start a new conversation to avoid reusing previously shared context.
- `memo.readonly` still allows recall. `<private>...</private>` asks this plugin to skip automatic handling for that turn. The prompt itself still goes to the selected model. Neither control prevents manual commands or direct file access.
- Keep secrets and regulated data out of prompts, filenames and notes. Pattern checks are best effort. If a model must never see a file, enforce that outside the plugin using access controls or a separate environment. Verify model routing separately.
- To test a setup, use a disposable project and fictional data. Avoid pasting real notes or request logs into bug reports.

## Storage and deletion

Markdown notes live under `%LOCALAPPDATA%\OpenCodeNotes\` and temporary edit drafts under `%LOCALAPPDATA%\OpenCodeMemoryAuto\`. Both are plain text. Folder and session hashes are identifiers, not encryption. Parsed notes can be cached in process memory.

Archiving moves a file. Uninstalling preserves data. To remove a note locally, verify its folder and delete the corresponding Markdown file, including any archived copy. Stop active writers before manual maintenance. This does not erase copies from past conversations, backups, tool logs or providers.

See [Automation](AUTOMATION.md) for draft expiration, controls and limitations.
