# Meshcode

English · [简体中文文档索引](README.zh-CN.md)

**See how code changes affect business behavior.**

Meshcode is a desktop app in development for individual developers who review code with AI. Compare revisions in one Git repository or across a group of repositories. Trace a change to its callers, downstream effects, and business rules, then check the findings against the source. You can also ask how the current system works without selecting a diff.

**Status** — Early desktop build for macOS. The design documents include planned work.

## Run locally

Use Node.js 24.15 or newer, pnpm 12, and Git.

```sh
pnpm install
pnpm exec install-electron
pnpm dev
```

1. Add a trusted Git repository or select a parent directory to create a group. Meshcode scans its immediate children.
2. Select a commit in **History**. Shift-click another commit to change the base. Use **Working tree** for uncommitted changes.
3. In **Review**, choose the range for each repository. **Context** includes reference matches, **Exclude** omits the repository. Save committed targets as a snapshot.
4. Configure one connection in **Reviewers**. Use the absolute path to a trusted, signed-in Codex or Claude Code CLI, or enter an OpenAI-compatible base URL (including any version prefix), model ID, and optional API key. The app appends `/chat/completions`. Switching endpoints clears the stored key.
5. Preview and edit the material before sending it. **Reports** saves the input and response locally and exports both to Markdown. **Explore** supports questions about search matches without a diff.

## Quick and deep review

Use **Prioritize changed files** to move important patches forward. Repositories share 32,000 patch characters in rotation, with up to 9,000 per file. Expand initial coverage in the preview to inspect full, partial and omitted counts before edits or follow-up searches.

**Quick** searches selected commits locally for routes, event topics and symbols, then follows related identifiers. These text matches are leads. **Send & review** sends the edited sample once. **Deep** also offers **Send & search**. Each click sends the current preview to the model for up to three literal queries. The app searches only included commits and appends nearby lines for inspection. The model cannot choose repositories, revisions or commands. Inspect additions before sending again. Up to two successful search rounds are available per preview. Retries can incur extra charges. Only the final request and response are saved to the report.

**Privacy and limits.** CLI tools may use cloud services. Use only trusted repositories and executables. Inspect every preview for secrets. API keys use Electron secure storage, while review inputs and reports are stored as local plaintext. The app samples patches and searches pinned commits for text matches. Working tree searches use HEAD. Dependency maps match declarations in up to 60 npm, Maven, and Go manifests per repository. Verify inferred calls and AI citations manually.

Run `pnpm test` for automated tests and `pnpm build` for type checking and the desktop build.

## Documentation

| English | 简体中文 |
| --- | --- |
| [Product and desktop experience](docs/product.md) | [产品设计与桌面交互](docs/product.zh-CN.md) |
| [Architecture and read-only access](docs/architecture.md) | [技术方案与只读边界](docs/architecture.zh-CN.md) |
| [Roadmap and acceptance scenarios](docs/acceptance.md) | [版本计划与验收场景](docs/acceptance.zh-CN.md) |
| [Sample cross-repository review](docs/example-review.md) | [多仓库评审报告示例](docs/example-review.zh-CN.md) |

[MIT License](LICENSE)

## Skills

Open Skills to import a local folder containing SKILL.md or preview a public GitHub skill. Bind it globally or per project. Try [manifest-audit](examples/skills/manifest-audit) on a group, or use automatic local analysis with bundled dependency-cruiser and Maven, Go and npm manifest matching. Review skills share one request. Only the instructions are imported. Scripts, MCP tools and linked resources are disabled. Inspect the preview before sending. Skills and reports are stored locally in plain text. See the [Chinese guide](docs/skills.zh-CN.md).
