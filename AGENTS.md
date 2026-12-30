# Testing project memory

Run `node isolation-test.cjs` before other tests. Stop if it fails. All tests must use disposable projects and synthetic data. Keep the installed profile, personal notes and real project grants out of testing.

Use the checked-in test entry points. For a one-off Node probe, pipe the script to `node test-profile.cjs`. Inside the script, load project modules from `process.env.MEMO_TEST_SOURCE` and create test data under `process.cwd()`. Do not call storage helpers from an unisolated shell, REPL, or inline Node script. Do not launch the installer CLI to set up a test. Use `install(dest)` inside an owned profile.

Keep live provider calls separate from routine tests. Use only specifically authorized providers and fixed synthetic inputs. Never forward configuration, credentials, logs, tool results, system messages or user conversations. Do not run untrusted code in the test helper: Node permissions are a guard against mistakes, not a security sandbox.

If a probe writes outside its profile, stop. Report what was written and preserve any pre-existing files. Never remove a directory based only on its name or modification time.
