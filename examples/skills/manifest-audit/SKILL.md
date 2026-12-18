---
name: manifest-audit
description: Audit directed package references across the selected repositories.
---
Only include an edge when a manifest's uses array contains the exact non-empty name declared by a different repository. Skip ambiguous names with multiple owners. Label each edge with the package name. Include both manifest file paths in detail. Deduplicate identical edges. Never infer a dependency from repository names.
