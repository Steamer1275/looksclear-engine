# Versioning

The package uses semantic versioning for its exported API. Rule IDs are stable public identifiers; retired IDs must never be reused.

`ENGINE_VERSION` identifies scanner/rule behavior in stored results. The npm package version tracks distribution and API compatibility and can change independently.

Removing an export, changing the public result shape, or raising a rule's default severity is a breaking behavior requiring at least a minor release with a changelog note. Document finding changes and update `ENGINE_VERSION`.
