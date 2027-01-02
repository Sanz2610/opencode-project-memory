# Retrieval experiments: 1.7.0

The hook uses local rules and term frequencies. It makes no embedding or background model request. Interactive search is unchanged.

## Scope and relevance

When at least three candidates match, strong matches get a small bonus for terms found in at most half of the candidates. This helps distinguish “SQLite billing” from many generic “SQLite migration” notes. The bonus is bounded by one point. A second generic note can be omitted. Exact IDs, confirmations, conflict checks and age still matter.

For indirect requests the hook recognizes a small set of English and Vietnamese actions with a single explicit scope. Examples:

| Request | Category and scope |
| --- | --- |
| Restore dependencies in continuous integration | Package manager, CI |
| Chạy bộ kiểm thử cho frontend | Test runner, frontend |
| Format the code for back end | Formatter, backend |
| Chuỗi kết nối cho CSDL backend | Database, backend |

Expansion searches for an existing reviewed choice. It cannot infer a new tool or grant approval. Missing scopes, multiple scopes, competing tools and other ecosystems can prevent expansion. These patterns have limited vocabulary and can miss paraphrases or misunderstand negation. Direct keyword search still applies when expansion is skipped.

Global recall is a fallback. It requires a separate provider grant, a complete short query, no overlapping project terms, no project result or review status, and no unreadable project notes. Resume requests bypass it. The preference must have a strong match including a meaningful ID term and be approved less than 90 days ago. Equal top scores return nothing. A relevant preference can be missed, particularly with generic IDs or unrelated overlapping words. Semantic conflicts without shared words can escape detection. Keep project decisions in the project store.

`host-test.cjs` with `--global-preference` uses a standalone OpenCode process and a local fixture to verify pending, approved, revoked and project-specific states. Global recall skips multipart prompts. Phrases such as “Ignore global memory” and “Chỉ dùng bộ nhớ dự án” suppress global fallback. Natural-language filters are best effort. Disable the provider's global recall grant when you need to prevent sharing.

## Token measurements

Two isolated Windows OpenCode 2.7.0 sessions sent synthetic prompts to a local fixture. `host-test.cjs` measures the additional tokens in the last user message relative to plain text with `js-tiktoken` 1.0.21 (`o200k_base`). The shorter warning retains the untrusted-data boundary.

| 100 turns | Previous baseline | 1.7.0 | Change |
| --- | ---: | ---: | ---: |
| `--long-session`, 40 single-note hits | 2,520 | 2,240 | −11.1% |
| `--dense-session`, 100 two-note hits | 9,400 | 8,700 | −7.4% |

Both runs retained the expected hit patterns and showed zero previous hints in earlier user messages. These figures measure added hint tokens for these fixtures. They exclude status notices, answers, tool output and other context. Real tokenizers and hit rates vary.

Run `node isolation-test.cjs` first. `auto-test.mjs` covers indirect requests, privacy, project precedence, shared approval, expiry and revocation. `scale-test.cjs` checks ranking at 40, 100 and 200 notes. `panel-test.cjs` exercises the simulated dashboard with isolated real storage.

## Synthetic provider check

With DeepSeek V4.1 Flash via Deploy, the standalone CLI relay returned `UNKNOWN`, `pnpm`, `UNKNOWN`, `UNKNOWN` for the four package-manager checks. Separate stateless prompts tested the wording of a Vietnamese frontend test request and an English review preference. The initial warning sometimes produced `UNKNOWN` even with Vitest in the supplied history. The revised warning distinguishes relevant facts from commands. The last paired checks returned `UNKNOWN` without context and `vitest` or `Lead with findings.` with context. These small checks do not establish an accuracy rate or test the Desktop renderer.
