# Desktop architecture

[Documentation](../README.md) · [简体中文](architecture.zh-CN.md)

This document describes the proposed design. Meshcode follows Meshwork's process boundaries and interaction patterns while keeping builds, storage, and releases independent. The desktop app will have no runtime dependency on the early web prototype.

## Processes and responsibilities

| Layer | Proposed design |
| --- | --- |
| Renderer | React, TypeScript, Vite, Lucide, CodeMirror 6, and its merge view. Display prepared data only. Disable raw HTML and remote resources in Markdown. |
| Preload | Expose narrow APIs through contextBridge. Validate arguments, sender, project access, and paths in the main process, using Zod for schemas. No generic command execution or unrestricted file reads. |
| Electron main process | Manage windows, directory selection, cancellation, credentials, and review scheduling. Enable context isolation and sandboxing. Disable Node integration in the renderer. |
| Background processes | Run Git CLI, SQLite with full-text search, Tree-sitter, and future language analyzers. Allow cancellation and reuse analysis by file content. |
| Reviewers | Provide adapters for local Codex and Claude Code agents and an OpenAI-compatible HTTP client. Standardize progress, available cost information, timeouts, cancellation, and result validation. |

Use pnpm for dependencies, Vite for the UI, and esbuild for the main process and preload scripts. Validate macOS first. Adapt Meshwork's theme, window, and agent process patterns. Keep app data, credentials, and account settings separate.

## Data and revisions

1. **Project** stores a stable ID, local root, and default branch. **GroupMember** links a project to a group, its responsibilities, and default review mode. Share the physical repository index while isolating knowledge and reports by scope.
2. **SnapshotEntry** records the project ID, original ref, full commit SHA, and resolution time. For working trees, save a manifest and content hashes. Distinguish staged, unstaged, and explicitly included untracked files. Recapture if content changes during reading. Mark the snapshot as unreproducible if the original content is unavailable.
3. **ReviewRun** freezes both revisions, participation modes, business question, rules, parser versions, model, and input scope. Each rerun has a new ID. Reports record status, coverage, failures, and human decisions.
4. **Evidence** links a repository, revision, relative path, line range, symbol, and content hash. Verify each location against its revision. If an object disappears, mark the evidence unavailable instead of opening the latest file at that path. Treat saved reports and excerpts as sensitive data.
5. **Caching** uses incremental local indexes. Semantic cache keys include group, participation modes, revisions, file hashes, rules, model, and prompt template. Invalidate answers citing excluded or obsolete evidence when scope changes. Offer separate controls for clearing indexes, reports, and local snapshots.

## Comparison and context

Compare endpoint trees by default. Feature branches may use the merge base as the starting point. Display the chosen comparison method. Compare root commits with the empty tree. Read historical files directly from Git objects without checking out, stashing, fetching, or changing the index. Restrict Git arguments and disable external diffs and text conversion. List binary files, oversized files, submodules, and parse failures in the coverage summary.

1. Identify added, deleted, moved, and modified symbols. Retain callers that existed only in the baseline.
2. Look up incoming and outgoing relationships in each revision's index. Connect routes, events, data fields, tests, and rules. Syntax trees locate declarations and calls. Overload resolution, dynamic injection, and runtime bindings require additional evidence.
3. Distinguish direct evidence, inference, unknowns, and conflicts. Cross-repository relationships should cite both sender and receiver. Similar URLs or matching method names are leads only.
4. Prioritize the business question, changed locations, direct dependencies, and rules within the context budget. Batch by workflow. Disclose truncated and unexamined material. Partial coverage cannot justify an all-clear verdict.
5. Validate the files, revisions, and line numbers cited by the model. Separately assess whether the evidence supports each conclusion. Flag invalid citations for verification and withhold confirmed status.
6. Produce Markdown and a structured local report. Distinguish tests found in source, trusted execution results, and suggested new tests. The first release will not execute code from reviewed repositories.

## Reviewer access and privacy

A connection stores its type, executable path or base URL, model, credential reference, timeout, and context budget. A reviewer combines a connection with a role, rules, and allowed projects. Support local compatible endpoints without keys. Use a probe with no project content for connection tests.

- Meshcode controls Git and index access. Reviewers receive only authorized material. Use restricted inputs and block direct workspace access, project commands, file writes, and external tools. Disable adapters that cannot enforce isolation and explain why.
- A local CLI may contact a cloud provider. Show execution location and data destination separately. For local-only projects, reject remote connections and agents with unknown destinations. Apply the intersection of all participating projects' permissions.
- Filter credentials, private keys, environment files, ignored files, and unnecessary absolute paths by default. Preview recipients, excerpts, business instructions, and estimated usage. Send only approved material. Require confirmation for additional context. Preview redactions before export.
- Only the main process handles API keys. Encrypt them with Electron safeStorage. If secure storage is unavailable, allow session-only entry. Keep keys out of project files, logs, reports, renderer readback, and other agents' environments.
- Treat repository contents and model output as untrusted. Reports cannot approve changes, apply fixes, or execute commands. Preserve cancellation, timeout, and invalid-result states. Never display them as zero risk.
- Start with one reviewer per run. Later, independent reviewers will analyze the same frozen scope. Group duplicate findings by evidence and trigger while preserving original conclusions and disagreements.
