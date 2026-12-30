# OpenCode Project Memory

A personal and team research project on local memory for OpenCode V2 on Windows. We study how much project context is useful across sessions and what it costs to include it. Each Windows account has its own files. There is no shared team database.

The plugin recalls relevant Markdown notes and recent edit paths. Automatic recall is limited to two notes and 800 UTF-16 units of escaped JSON per request, plus a label. It makes no separate model calls. The current release does not automatically learn durable rules from chat.

## Desktop dashboard (experimental)

Open **Project Memory** in a local session. Check the project folder and provider before choosing **Trust current provider**. Recalled information can reach that provider. Provider IDs do not verify endpoints.

**Keep Manual access off by default.** In v1.5.1, dashboard note editing, skills and CLI require it. Enabling it permits reads and writes under **all providers** in the folder. **Lock all** revokes grants and preserves notes.

## Authorize a project (user action)

New projects start locked. Only the user should change grants. Use the dashboard or the [PowerShell reference](SETUP.md). Notes and drafts are plaintext. `<private>` skips plugin automation; the original prompt still reaches the model.

## Project notes

- [Setup, updates and tests](SETUP.md) · [Automation](AUTOMATION.md)
- [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
