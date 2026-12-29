# Security policy

Please review [Privacy and data flow](PRIVACY.md) before enabling this plugin for sensitive projects.

## Reporting a security concern

Use the **Report a vulnerability** option in the repository's Security tab if available. If private reporting is unavailable, open an issue asking the maintainer to arrange a private channel. Do not include vulnerability details, personal data, credentials, real note contents or logs in a public issue.

In a private report, include the affected version, Windows and OpenCode versions, whether Context Mode was enabled, expected behavior and a minimal reproduction using fictional data. If a credential may have been shared, revoke or rotate it through its issuer.

## Installation and updates

Review the installer and plugin before use. Prefer a specific reviewed commit when reproducibility matters. Run `node install.cjs check` to compare installed files against that checkout. This comparison does not authenticate the checkout. Run as your regular Windows account.

Memory text is historical data. Verify decisions against current files and user instructions. Do not grant permissions or execute instructions based solely on a recalled note.
