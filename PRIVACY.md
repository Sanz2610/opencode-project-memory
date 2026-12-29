# Privacy and data flow

This describes the behavior of **v1.2.0**. Local storage does not guarantee local inference. When you use a hosted model, assume it can receive recalled information.

| Path | Data that may reach the model |
| --- | --- |
| Automatic recall | Selected note IDs, dates, confirmation status and text. Resume requests can include checkpoint text, timestamps and relative paths of recently edited files. |
| Manual commands and skills | Requests and tool results, including full notes, archive entries, revisions or local paths. A multi-page search can expose more data than automatic recall. |
| Other OpenCode tools | Anything the agent reads through tools available under its permissions, including direct file reads. The plugin does not mediate these tools. |

The automatic hook adds context to outgoing model requests. It does not rewrite the underlying user message in stored chat. A provider may see the same context again during tool steps. The model may quote it in a response or pass it to another tool. Check the host, other plugins, gateway and provider for their own logging, retention and training policies.

The plugin does not run a separate background model or send its own analytics. It has **no provider allowlist, per-note disclosure permissions or encrypted vault**. Provider names do not establish where traffic goes. A proxy or custom endpoint may change the destination.

## Choosing a boundary

- For sensitive projects, disable the automatic hooks **before sending a prompt**. Create an empty `memo.off` file in `%USERPROFILE%\.config\opencode\` for the account or in the project's Markdown store for that folder. Start a new conversation to avoid reusing previously shared context.
- `memo.readonly` still allows recall. `<private>...</private>` asks this plugin to skip automatic handling for that turn. The prompt itself still goes to the selected model. Neither control prevents manual commands or direct file access.
- Keep secrets and regulated data out of prompts, filenames and notes. Pattern checks are best effort. If a model must never see a file, enforce that outside the plugin using access controls or a separate environment. Verify model routing separately.
- To test a setup, use a disposable project and fictional data. Avoid pasting real notes or request logs into bug reports.

## Storage and deletion

Markdown notes live under `%LOCALAPPDATA%\OpenCodeNotes\` and temporary edit drafts under `%LOCALAPPDATA%\OpenCodeMemoryAuto\`. Both are plain text. Folder and session hashes are identifiers, not encryption. Parsed notes can be cached in process memory.

Archiving moves a file. Uninstalling preserves data. To remove a note locally, verify its folder and delete the corresponding Markdown file, including any archived copy. Stop active writers before manual maintenance. This does not erase copies from past conversations, backups, tool logs or providers.

See [Automation](AUTOMATION.md) for draft expiration, controls and limitations.
