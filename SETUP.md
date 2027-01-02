# Windows setup

Use OpenCode V2, Node.js 22+ on PATH and PowerShell. Context Mode is optional. Review the installer, server plugin and Desktop panel first. The panel uses Desktop's `process` capability to launch a local Node helper.

From a reviewed checkout outside the OpenCode configuration folder:

```powershell
node isolation-test.cjs
node release-test.cjs
node panel-test.cjs
node install.cjs
node install.cjs check
node auto-test.mjs "$HOME\.config\opencode"
```

Stop on errors. Check **Settings → Extensions → Plugins** for Project Memory. The default destination is `%USERPROFILE%\.config\opencode`. Installation does not grant access. Agents should leave project permissions unchanged.

## Optional terminal controls

In the exact project directory, run `node "$HOME\.config\opencode\skills\memo-recall\access.cjs" status`. Replace `status` with one of:

- `set example-provider` — allow automatic recall for that provider ID. Use an ID, never a key. Each `set` replaces existing grants.
- `set example-provider --manual` — also allow skills and CLI under **every provider** in this folder. Leave this off unless needed. Manual commands are `/recall`, `/remember`, `/checkpoint` and `/memo-review`.
- `capacity 100` — choose 40, 100 or 200 active notes. Lowering the limit preserves existing notes.
- `lock` — revoke grants. Start a new chat to avoid reusing previous results.

## Maintenance

Back up `%LOCALAPPDATA%\OpenCodeNotes` and `%LOCALAPPDATA%\OpenCodeMemoryAuto` privately before upgrading. Existing grants stay in place. Learning, suggestions and global access are off unless explicitly enabled. After updating, use **Settings → Extensions → Plugins → Project Memory → Reload** if Desktop still shows the old panel. Check for **Project Memory · 1.7 preview**. Replacing a policy with CLI `set` clears learning, suggestions, separate local review and both global grants. Older versions can reject policies containing new fields. Preserve a matching data backup for rollback.

Review differences before `node install.cjs update`, then run `node install.cjs check`. To remove program files, run `node install.cjs uninstall` from the installed version. The installer backs up replacements under `memory-backups` and preserves stored notes and permissions.

Windows CI runs tests on Node 22 and 24. `node scale-test.cjs` measures local retrieval on synthetic data. `node panel-test.cjs` simulates Desktop callbacks against a disposable installation. Neither verifies live model behavior.
