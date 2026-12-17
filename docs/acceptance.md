# Roadmap and acceptance scenarios

[Documentation](../README.md) · [简体中文](acceptance.zh-CN.md)

All milestones are planned. None of the acceptance scenarios below have been run.

| Milestone | Deliverable |
| --- | --- |
| v0.1 | Desktop shell, projects and groups, commit graph, revision comparison, reviewer settings, and connection tests |
| v0.2 | Single-repository reviews, direct callers and downstream dependencies, questions without a diff, reports with citations, and Markdown export |
| v0.3 | Group snapshots, per-repository revision selection, cross-repository dependencies, and unchanged caller checks |
| v0.4 | Group and project knowledge, rule confirmation, and finding history |
| v0.5 | Workflow, architecture, and call graphs with navigation between nodes and pinned source |
| v0.6 | Incremental reviews, report comparison, independent reviewers, and visible disagreements |
| v1.0 | Stability, privacy checks, packaging, and upgrade validation for the personal desktop app |

## v0.1 acceptance criteria

1. On macOS, add a repository and scan a parent directory to create a group without configuring a model. Reference one project from two groups. Restart and verify settings persist. Remove a group and verify files on disk are unchanged.
2. Browsing a branch leaves the checked-out branch intact. Compare root commits, merges, arbitrary commit pairs, and HEAD against the working tree. Switch between unified and split views after selecting a line. Handle Chinese filenames, spaces, deletions, renames, empty files, and binary notices.
3. Distinguish staged and unstaged changes. Require explicit inclusion of untracked files. Switch repositories during a refresh and verify a delayed response cannot replace the new view.
4. Configure Codex, Claude Code, and a compatible HTTP service. Provide actionable messages for missing CLIs, invalid keys, unavailable read-only isolation, and timeouts. Connection tests must omit repository content. Without a configured model, make no model requests.
5. Use a test repository with uncommitted changes. Compare HEAD, branch, index, working tree, and untracked file contents before and after browsing, comparing, and configuring reviewers. All must remain unchanged.
6. Check light and dark themes, narrow windows, sidebar collapse, and keyboard navigation. Report generation and cross-repository reasoning belong to later milestones.

## First complete reviews

- **v0.2** — Deliberately change a return value. The report should identify old and new behavior, specific callers, paths, line numbers, and verification steps. Removing evidence should reduce confidence. Questions about call chains should work without changes.
- **v0.3** — Move the caller into a separate, unchanged repository. Context mode should reveal the [older client compatibility issue](example-review.md). Exclude mode must omit evidence from that repository and disclose reduced coverage.
- Move a branch during review and verify the report still references the pinned commit. If the object becomes unavailable, say so explicitly. Cancellation, network errors, and insufficient context must never produce a passing verdict.
- Use synthetic credentials and test files containing prompt injection attempts. Inspect model input, logs, and exports. Check actual requests with an independent test receiver. Prohibited material must stay local, and repository instructions must not expand permissions.
