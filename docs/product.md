# Meshcode product design

[Documentation](../README.md) · [简体中文](product.zh-CN.md)

A developer reviewing a change needs to know what behavior changed, who depends on the old behavior, and which risks need human judgment. Each review records the revisions, evidence, conclusions, and gaps in coverage. The developer decides how to respond. Meshcode will not edit code, commit, merge, or deploy.

## Getting started

Add a repository or scan a parent directory and select repositories for a group. Discovery skips dependency folders, build output, and symbolic links. Confirm each root path and current branch before adding it.

A **Project** represents one local Git repository. Multiple **Groups** can reference the same project. Removing a project from a group keeps the project. Removing it from Meshcode leaves files on disk untouched. Existing reports retain the names and revisions used at review time.

Opening a project starts local static indexing. Subsequent updates process changed files. Git history remains available while indexing runs. Developers explicitly start AI analysis, questions, and reviews. Browsing, comparing revisions, and saving snapshots work without a configured model.

## Desktop layout

The design follows Meshwork's warm gray palette, red accents, light and dark themes, collapsible sidebar, and optional detail pane. Additions and deletions use symbols as well as color. Drag the dividers on wide screens. On narrow screens, details open over the workspace to preserve code width. Each workspace remembers its layout.

~~~text
Meshcode           Orders / API                             Search   Ask AI
─────────────────  ─────────────────────────────────────────────────────────
Home               Overview    History    Explore    Review    Reports
Recent · Starred   Base  Release 1.4      →      Target  main @ 8f21caa
                   ─────────────────────────────────────────────────────────
▾ Orders           Graph       Commit summary             Author     Date
  API              ─────────────────────────────────────────────────────────
  Mobile           Filter files      │ File path          Unified / Split
  Notifications    Changed files     │
                                     │ Line-by-line diff
Projects                             │
  Notes                              │
                   ─────────────────────────────────────────────────────────
Reviewers          Index status     Scope     Analyze impact    Start review
Settings
~~~

The sidebar selects a project or group. The five views share the selected revisions and business question. Opening an old report switches to its recorded revisions and provides a way back to the current comparison.

| View | What the developer can do |
| --- | --- |
| Overview | Check project responsibilities, index status, business entry points, recent reports, and unresolved risks. |
| History | Browse branches, tags, commit graphs, files, and line diffs in a Sourcetree-style layout. Select a commit to compare it with its first parent, or choose another parent for a merge. Inspect file history and line attribution. |
| Explore | Ask questions without a diff. Browse architecture, workflows, calls, APIs, data access, and project knowledge. Inspect the evidence for each relationship. |
| Review | Select revisions, enter requirements and constraints, check context, choose a reviewer, preview outgoing data, and start or cancel the review. |
| Reports | Follow a business impact to a finding, its upstream and downstream evidence, and the exact source revision. Star reports, record decisions, export Markdown, or run another review. |

Group history orders commits by time and labels each repository. Each repository keeps its own graph. Opening a member project narrows the view to that repository. Returning to the group restores all revision selections.

## Comparing repositories

A **snapshot** names a set of repository revisions. Start with the last release or review and compare it with the latest revisions, or compare two saved snapshots. Adjust individual rows and save the targets as a future baseline.

| Repository | Mode | Base | Target | Preview |
| --- | --- | --- | --- | --- |
| Orders API | Review | Release 1.4 | Local main | 6 files changed |
| Mobile | Context | Release 1.4 | Current HEAD | Unchanged, check legacy calls |
| Notifications | Exclude | — | — | No access during this review |

- **Review** compares both revisions. **Context** allows the reviewer to inspect relevant dependencies at selected revisions without reviewing all changes in that repository. **Exclude** removes the repository from retrieval and model input for this run.
- **Latest** defaults to each repository's local HEAD. A bulk selector can use configured branches or existing remote-tracking refs. Show the resolved branch and SHA. Do not fetch automatically. Working tree changes require explicit selection.
- **Lock revisions** after preview. If a ref moved before the review starts, offer to keep the previewed revision or refresh. A running review stays pinned. Changing the scope creates a new review and preserves the original report.
- **Handle missing revisions** explicitly. For a new repository, supply a baseline, compare it as newly added, use it as context, or exclude it. Show removed repositories without assuming the service was retired. Offer to locate missing paths or commits, or exclude them explicitly.
- **Deployment history** requires separate evidence. A user-selected snapshot alone cannot establish which revisions ran together in production.

## Reviewing business behavior

A requirement might say, “After confirmation, older clients must still show a successful order.” Starting with changed symbols, compare callers, downstream operations, and business constraints across both revisions. Lead with behavior changes and gaps in verification. Order findings by risk.

Each finding includes a trigger, previous and current behavior, impact path, source locations, and a counterexample or verification procedure. Identify whether the issue is new, pre-existing, or uncertain.

Projects and groups maintain separate knowledge. Retain the source and applicable revisions for design documents, confirmed rules, API contracts, incidents, and model inferences. AI-derived rules remain candidates until a person confirms them. Show conflicting rules side by side. Record decisions and reasons for confirmed findings, false positives, accepted risks, and resolved issues. An issue missing from a later report does not automatically count as resolved.

See the [sample cross-repository review](example-review.md).
