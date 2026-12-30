# Project learning in 1.6.0

Learning is optional and rule-based. Use synthetic projects for development. The sections below document release behavior and earlier pilot measurements.

## Question

Can a user establish a durable project tool choice in a short chat without granting manual reads and writes to every provider, calling a second model, or waiting for compaction?

## Reference experiment

We installed the source of [Working Memory 1.7.0](https://github.com/sdwolf4103/opencode-working-memory/tree/701cf8e74672ca62f14c77a89686ae0a25a4c808) in an isolated temporary profile. All 12 upstream V2 adapter tests passed under Node 24. We also used its V2 test fixture with fresh session state, one synthetic user message and a simulated `session.compaction.ended` event with no new candidates. No actual model ran.

| Prompt | Pending before compaction | Workspace entries after event |
| --- | ---: | ---: |
| Từ nay dùng pnpm cho CI | 0 | 0 |
| From now on use pnpm for CI | 1 | 1 |
| Remember: Always use pnpm for CI. | 1 | 1 |
| Remember: User prefers concise Traditional Chinese explanations for architecture reviews. | 1 | 0 |

The last case shows that pending status alone did not guarantee promotion in this fixture. These examples do not measure overall multilingual accuracy. The temporary installation and checkout were removed.

## Local experiment

### Desktop Beta 2

On eligible single prompts, the context hook supplies a short system notice when a draft was created, a choice was paused or a related choice awaits review. It distinguishes manual tools from automatic recall and discourages duplicate saves and history searches. The notice contains no note text, IDs or proposed tools. It can reveal that a related draft or conflict exists to an authorized recall provider. It does not control the model or other plugins. The CLI fixture verifies notices on outgoing requests; their effect on real tool selection and latency still needs Desktop observation.

A supported same-scope change to a `learned-` decision stores a proposed tool code and the previous note revision alongside the local hold identifier. Only review can accept it. The dashboard offers separate confirmation for keeping the current choice or approving the replacement. Acceptance replaces the old Markdown body with a standardized decision and does not keep a separate history. Legacy holds, withdrawals, exceptions, project-wide holds triggered by a scoped change and `choice-` notes do not infer a replacement. A Beta 1 hold can receive a proposal from a new explicit correction. No transcript is backfilled.

For a new, eligible tool choice, **Browse notes → Approve rule** displays the complete normalized decision and its sharing scope before one explicit approval. The old detail flow remains available. Only pending, valid, non-conflicting learned rules get the shortcut. The helper verifies the displayed text and revision, then checks permissions, revision and related active notes under the write lock. Paused rules require the full detail flow. There is no bulk or automatic approval. This reduces the simulated dashboard path from four clicks to two; an actual Desktop usability test is still needed.

Run `node isolation-test.cjs` first. The Node suites share `test-profile.cjs`, which creates a unique temporary profile and verifies its ownership marker before recursive cleanup. Worker processes validate the inherited profile. Installation targets in test mode must stay below the owned root. Ad hoc probes go through `node test-profile.cjs` on stdin. The child receives an allowlisted environment and Node filesystem permissions for the source tree (read) and the temporary profile (read/write). This does not isolate arbitrary scripts launched outside the helper. See [testing instructions](AGENTS.md).

`node auto-test.mjs` exercises the hooks in a temporary profile. `node panel-test.cjs` tests settings and revocation against the locally installed helper in a disposable profile.

The experimental **Settings → Enable learning** switch is opt-in per trusted provider. It is independent of manual access. Missing learning grants deny capture. Removing provider trust or locking the folder removes the associated learning grant. Existing CLI `set` replaces the entire policy and clears learning grants.

Only whole, single-part, matching prompt and message text with matching IDs can qualify. The parser accepts a limited set of explicit English and Vietnamese tool choices in `notes.cjs` (`explicitRule`). It writes a normalized, pending decision on the first eligible context request. Use **Enable local review → Browse notes → Approve** before automatic recall. Pending choices use active storage slots and remain on disk until edited, archived or deleted. Approved choices can be recalled by **all trusted providers for the folder**, even after learning is turned off.

If a later supported instruction changes the tool in the same group and scope, the existing Markdown is preserved and a `.review-<id>` marker pauses recall. An old approval request cannot resume the rule. Check the original decision, then edit and approve or archive it. Scoped choices require the scope plus a matching tool or group in the search terms. This is deliberately conservative. ID prefixes `learned-` and `choice-` have special handling in this prototype; check legacy IDs before testing. Do not use the same experimental store with an older release: it cannot recognize holds or pending choices.

The pilot recognizes narrow withdrawals such as “Stop using pnpm for CI” and “Từ nay không dùng pnpm nữa”. An unscoped withdrawal checks all supported scopes. “CI now uses yarn instead of pnpm” and “CI giờ chuyển sang Yarn thay cho pnpm rồi ông” pause the old learned choice when learning is enabled. The replacement is never inferred as approved. More conversational corrections and exceptions can still be missed. A hold cannot remove data already sent to a model. Pending and paused learned notes appear first in the active dashboard list.

New learned and structured choice files carry a `reviewed-format:1` header field. In a disposable downgrade test, v1.5.1 skipped pending, approved and held learned files even after restoring a compatible policy. The prototype read an ordinary v1.5.1 note. Earlier experimental files are not migrated. Continue to use separate stores: old versions can treat new files as malformed, and experimental grants are incompatible with v1.5.1.

## Standalone integration test

On Windows, run `node host-test.cjs <path-to-opencode.exe>` with the official V2.7.0 binary and repeat separately with `--invalid-summary` and `--burst`. The script installs into a disposable profile, instruments the installed copy, queues synthetic turns through the plugin API and serves fixed model responses on loopback. The real server emitted `session.compaction.ended` and queued exactly `vitest:ci` for the valid summary. An invalid template emitted `session.compaction.failed` and queued nothing. The burst fixture admitted three prompts before one context and retained two distinct pending choices. This test does not verify Desktop routing or human authorship.

Up to eight queued prompts are checked in order against consecutive user messages. Only IDs, digests, grant snapshots and expiry are retained before context. Private turns, overflow, ambiguous IDs and rewritten text discard the batch. A batch receives no automatic recall or save reminder. Writes are individually guarded, not a transaction. Lost events, cancellations and messages arriving during context preparation can still cause missed learning. A retry must still match the admitted text before any cached hint can be reused.

Supported corrections pause both explicit and suggestion-derived choices. Each new hold gets a distinct revision so an earlier review cannot approve a subsequent hold. The regression matrix checks fourteen corrections per tool and scope on suggestion-derived notes, including “Switch CI from pnpm to yarn” and “CI dùng yarn thay vì pnpm”. A whole supported instruction with a named exception (for example, “Always use pnpm for CI except on Windows”) pauses the matching group in CI and any project-wide rule for that group. It does not save a conditional replacement. Questions, quotations and unsupported combinations do not change the stored decision. Ambiguous exceptions and mixed-language switches may suppress only the current hint; review the stored rule before relying on later recall. A clipped query cannot retrieve a structured rule when the omitted terms include another supported scope or tool.

For additional burst checks, run the standalone test with `--burst-cancel`, `--burst-exception`, `--burst-private` and `--burst-conflict` separately. Each asserts that the first context actually includes all three prompts. A separate cancellation or unsupported qualifier discards the whole batch. Two incompatible explicit instructions leave a paused draft. Tests also cover eight versus nine queued messages, grants changing before context and corrections followed by a new session.

## Small provider and cost probes

The relay trial was repeated with the initial rule entered through the standalone CLI and the installed Desktop helper launched as a separate Node process. The four CLI outputs remained `UNKNOWN`, `pnpm`, `UNKNOWN`, `UNKNOWN`. An initial generation request returned HTTP 404; a retry succeeded. The helper rejected changed previews, duplicate approvals and shortcuts for conflicting rules. The Desktop UI itself was exercised separately with simulated callbacks. No live Desktop profile was modified.

For longer sessions, run `node host-test.cjs <path-to-opencode.exe> --long-session <path-to-js-tiktoken>` and repeat with `--dense-session`. The optional tokenizer was `js-tiktoken` 1.0.21 with `o200k_base`. The standalone host used fixed loopback replies. The test counts the difference between the serialized user text with and without the attached hint, excluding system prompts, other roles, request framing and auxiliary calls.

| 100-turn session | Turns with hints | Prior hints in outgoing user history | Estimated extra input tokens |
| --- | ---: | ---: | ---: |
| Two relevant questions per five turns, one approved choice | 40 | 0 | 2,520 |
| Every turn asks about two approved choices | 100 | 0 | 9,400 |

Both sessions produced 101 HTTP calls, including one outside the matched turns. The extra cost in these fixtures grew with relevant requests. A later request did not carry the earlier injected text, so suppressing repeated hints could remove useful context. These runs did not measure tool continuations, cache billing, output tokens, or information repeated by a real model in its own replies.

The optional `--provider-relay <port>` mode tested a two-way path with OpenCode CLI 2.7.0. A loopback test driver waited for each of four fixture requests, checked the full synthetic user text, sent it to Deploy DeepSeek V4.1 Flash through OpenCode's stateless generation API, and returned the reply to the waiting CLI session. The CLI printed `UNKNOWN`, `pnpm`, `UNKNOWN`, `UNKNOWN` in order. No model key is passed to the CLI. The adapter only accepts `pnpm` or `UNKNOWN`. Title and auxiliary calls use fixed responses. Only run this mode with an authorized driver on a trusted local machine. It has no built-in external provider integration. The CLI uses provider ID `fixture`; the trial does not exercise native Desktop provider selection, session grants for Deploy, or a production agent loop. Normal tests never call a paid model.

`node host-test.cjs <path-to-opencode.exe> --provider-fixture` prints four synthetic user messages captured from the local OpenAI-compatible request body across fresh standalone sessions. This command uses loopback only for the test model. In a separate experiment, we checked the exact messages against a fixed allowlist before replaying only these user messages through the OpenCode stateless generation endpoint with Deploy DeepSeek V4.1 Flash. Pending, approved, superseded and newly qualified states respectively returned `UNKNOWN`, `pnpm`, `UNKNOWN`, `UNKNOWN`. Three additional synthetic history prompts containing an earlier pnpm answer and a later switch to Yarn, withdrawal or Windows exception returned `Yarn`, `UNKNOWN`, `UNKNOWN`. These observations are single trials, not assertions about model accuracy. System messages and tools were not replayed. Desktop session routing and a live provider inside the installed plugin remain unverified. The Copilot Auto endpoint rejected the model for stateless generation.

In separate stateless calls through the running OpenCode server, Deploy DeepSeek returned `pnpm` with the synthetic approved hint and `UNKNOWN` with the hint removed. Copilot Auto was unavailable through that endpoint. This probes response behavior only; the research plugin was not installed into the live Desktop profile.

For 100 synthetic context calls cycling through two CI package manager questions, a Linux question and two unrelated requests, 40 hint strings added an estimated 2,520 tokens using `o200k_base` (63 each). This excludes request framing, provider caching, chat history and output. It is neither a billing figure nor an estimate of savings. No tokenizer dependency is required at runtime.

## Passive suggestions and review

With **Enable suggestions** on, two distinct user messages in one session stating the same supported choice (such as “This project uses vitest for CI.”) can produce a local suggestion. The compaction hook checks previously observed IDs and digests, suppresses competing choices in the same group, and stages codes in memory. A matching `session.compaction.ended` event within five minutes is required before writing to disk. Missing provider or directory metadata, failure or session deletion discards the batch. The hook leaves the summary and compaction prompt untouched. Restarting the plugin loses pending observations. The queue holds up to eight codes per provider. No suggestion is searchable until the user reviews and saves it.

The completion event is matched by session, directory and provider. It has no unique precomputation ID. Detected overlapping compactions discard both batches, even if one succeeds. Missing events can suppress later suggestions. Event loss, replay and eviction from the bounded session map still prevent reliable attribution in every case. Already queued suggestions and durable notes survive session deletion. Keep human review and leave the experiment off by default.

Use **Enable local review → Suggestions** for the selected provider. Local review permits dashboard editing even with manual skills and CLI off. Ordinary saved notes remain shared across the project's trusted providers.

An existing note mentioning a tool in the same group blocks saving the suggestion, including stale notes that would never rank for recall. The panel displays the related ID and checks the store again at write time. This deliberately blocks some compatible choices across scopes. An unreadable active note also prevents approval.

## Privacy probes

Isolated function tests, with synthetic strings only: `sanitizeMemoryContent` in `tickernelz/opencode-mem` at `6befa22845` changed private markup and a bearer token, leaving an email, OTP and Vietnamese privacy request unchanged. `fallbackCheckpoint` in `jadmadi/opencode-memory` at `91f8756696` retained a private canary. These probes cover individual functions and cannot establish end-to-end disclosure. Our prototype skips the entire detected turn and never falls back to a transcript.

The synthetic `Từ nay dùng pnpm cho CI` case now recalls across sessions after local approval with manual access off. `node learning-test.cjs` exercises 14 tools across five scopes, including 1,400 generated non-instructions and 280 mismatched scopes. These are template-based regression checks, not a real-world error-rate estimate.

## Remaining limitations and further testing

- Verify real Desktop prompt IDs, metadata, tool steps and cancellation behavior. Matching IDs do not authenticate a human author. A request can fail after a rule was saved.
- Make skipped and conflicting decisions visible locally. The prototype conservatively blocks a whole tool group if a related note exists, even across scopes, and can still miss paraphrased conflicts.
- Benchmark more natural Vietnamese, negatives, unrelated queries and larger rule sets. Test write latency under contention. The pilot runs synchronous local writes; zero extra model calls does not mean zero context cost.
- Test provider changes, session deletion and event replay in a real host before broadening the parser. Keep inferred knowledge separate.
