# Host wire golden (synthetic)

This directory is a synthetic wire golden for the pre-migration host RPC contract.
It was derived from the pre-migration `src/client/hostPort.ts` (removed in S12) and
`src/host/http.ts` at commit a236a06, before src/client was refactored. It contains no secrets, credentials, user content,
or real workspace paths. The workspace paths use the synthetic prefix E:/fixtures.

Files:

- manifest.json: canonical request/response cases and the shared initial snapshot.
- ../../scripts/capture-host-wire.mjs: generator and --check verifier for manifest.json.
- ../../scripts/check-fixtures-secrets.mjs: secret and user-path scanner.

Cases:

- load-global: host.load(global) posts snapshot and returns the bootstrap.
- load-root-switch: host.load(workspace, nextRoot) replaces workspaceRoot.
- send-skill-copy: host.send(command) injects expectedRevision and uses command.to as scope.
- send-mcp-toggle: host.send(command) injects expectedRevision and uses command.scope.
- read-catalog-global: host.listDshSkills(global) posts skillCatalog.
- read-catalog-untrusted: read error is surfaced as E_WORKSPACE_UNTRUSTED with HTTP 403.
- send-revision-conflict: dispatch error is surfaced as E_REVISION with HTTP 409.

Wire invariants:

- All requests are POST /dsh-csmm/rpc with JSON content type.
- snapshot requests carry method, scope, and workspaceRoot.
- dispatch requests carry method, command, scope, and workspaceRoot.
- send overwrites command.expectedRevision with the current snapshot revision.
- commandScope returns skill.copy.to, otherwise command.scope when present.
- Errors are ok:false with error.code and error.message; HTTP status is preserved.

Check the golden:

    node scripts/capture-host-wire.mjs --check tests/fixtures/host-wire/manifest.json

Scan for secrets and user content:

    node scripts/check-fixtures-secrets.mjs tests/fixtures/host-wire

WP0.6 must diff the old and new client implementations against the same manifest.
Do not edit manifest.json by hand; change capture-host-wire.mjs and regenerate.
