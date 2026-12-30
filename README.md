# OpenCode Project Memory

A personal and team research project on local memory for OpenCode V2 on Windows. We study how much project context is useful across sessions and what it costs to include it. Each Windows account has its own files. There is no shared team database.

Version 1.6 recalls relevant Markdown notes and recent edits. Optional [learning](LEARNING.md) drafts supported English and Vietnamese tool choices for local approval. Recognized changes pause outdated rules. Automatic recall uses up to two notes and 800 UTF-16 units of escaped JSON per request, plus a label and occasional status text. No separate model calls are made.

## Desktop dashboard (experimental)

Open **Project Memory** in a local session. Check the project folder and provider before choosing **Trust current provider**. Recalled information can reach that provider. Provider IDs do not verify endpoints.

On supported Desktop versions the panel opens as a background tab for local sessions in folders with grants. Settings stay open across changes. Use **Browse notes → Edit** to edit a regular note. The editor wraps long text and previews line breaks as spaces before saving.

**Keep Manual access off by default.** Use **Enable local review** for dashboard editing. Manual access enables skills and CLI under **all providers** in the folder. **Lock all** revokes grants and preserves notes.

Under **Settings**, enable learning or suggestions separately for each trusted provider. Review drafts in **Browse notes** and repeated observations in **Suggestions**. Approved notes may reach every trusted provider in this project. Check important decisions against the project files.

## Authorize a project (user action)

New projects start locked. Only the user should change grants. Use the dashboard or the [PowerShell reference](SETUP.md). Notes and drafts are plaintext. `<private>` skips plugin automation; the original prompt still reaches the model.

## Project notes

- [Setup, updates and tests](SETUP.md) · [Automation](AUTOMATION.md)
- [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
