# Fireman Remote MCP
The management plane is one MongoDB-backed application. The MCP endpoint exposes
34 narrowly typed tools through stateless Streamable HTTP (JSON responses, no
server-initiated SSE; GET/DELETE return 405). Existing CRUD controllers and
brand-content service are reused; no second trick/event/quote data store exists.

## Available operations
- Tricks: list, details, create, patch, archive (not hard delete); assign one or both brands and filter by brand, both, or unassigned.
- Components: list, add, update/rename, remove; stock quantity and preparation state.
- Shopping and preparation: outstanding items including unknown inventory.
- Reusable show templates: create, list, read, update ordered lineup with version.
- Calendar events: list, read, create, patch, cancel; event trick attach/edit/remove/reorder.
- Quotes: list, read, create, update, duplicate. No email delivery or permanent deletion.
- Both brands' website content: read, save draft, publish or restore (distinct permission).
- No arbitrary database access, user management, credentials, image uploads, or bulk deletion.
  Existing non-management public routes are not part of this MCP feature.

Each trick has a separate `brands` array containing zero, one or both of
`ravmag` and `fireman`. Missing/empty arrays are unassigned; no existing trick
is automatically categorized by its audience or title. The REST query parameter
`brand` and MCP `list_tricks`, `get_shopping_list`, and `get_preparation_list`
accept `ravmag`, `fireman`, `both`, or `unassigned`. Single-brand filters
include shared tricks. In the React admin, the list and event trick picker have
brand filters, and the trick editor has two checkboxes. Creating a trick while
a specific brand filter is selected preselects that brand for convenience.

The existing trick.props list remains canonical. Equipment metadata is keyed by
the component name on the same trick document; unknown stock is represented as
null in MCP output rather than assuming an item is owned. Legacy UI edits to props
remove orphaned metadata. A renamed prop via legacy UI is treated as a new name;
rename via MCP preserves metadata. Existing UI can show prop names; structured
equipment/status and reusable show template editors are not added to React in this
release. Show templates are distinct from a particular scheduled event's lineup.

## Setup (disabled by default)
Configure a trusted OAuth 2.1 authorization server with PKCE and either dynamic
client registration or a registered ChatGPT client, discovery metadata and a
server-side RFC 7662 introspection endpoint. No password is passed through the MCP
server or stored in ChatGPT prompts. The introspection response MUST include:
active=true, iss exactly matching configured issuer, aud containing the exact
resource URL, a valid exp, sub matching an explicit owner identity, and granted
scope. Use HTTPS, short-lived access tokens, and an authorization server that can
revoke tokens. The resource server validates all these on EVERY request.
The client ID/secret below are for the RESOURCE SERVER's introspection client,
not the ChatGPT OAuth client's registration. Grant write/publish only to trusted
owners. Store environment settings as server secrets, never in git.

Example environment variable names (placeholders only):

    FIREMAN_MCP_ENABLED=true
    FIREMAN_MCP_RESOURCE=https://fireman.msdevteam.com/mcp
    FIREMAN_MCP_ISSUER=https://YOUR-AUTHORIZATION-SERVER
    FIREMAN_MCP_INTROSPECTION_URL=https://YOUR-AUTHORIZATION-SERVER/introspect
    FIREMAN_MCP_CLIENT_ID=YOUR-RESOURCE-SERVER-CLIENT-ID
    FIREMAN_MCP_CLIENT_SECRET=YOUR-RESOURCE-SERVER-SECRET
    FIREMAN_MCP_ALLOWED_SUBJECTS=YOUR-EXACT-OAUTH-SUBJECT
    # Optional: comma-separated exact allowed browser Origin values
    FIREMAN_MCP_ALLOWED_ORIGINS=

Scopes: fireman.read, fireman.write, fireman.publish. Read is mandatory; write and
publish are separate. The server advertises protected resource metadata at
/.well-known/oauth-protected-resource/mcp. Unauthenticated requests get 401 and
a resource_metadata challenge; when disabled, /mcp returns 404.
The standalone OAuth provider must be provisioned before connection; Fireman
does not implement its own OAuth authorization server. No accounts are created
by this change. MCP writes require audit storage. Destructive/public changes
have destructiveHint and a confirm argument; the ChatGPT client/user must
actually confirm before setting it true. Audit records are attempts, not a
transactional receipt. Create operations are not idempotent; never blindly retry
a timed-out mutation. Review the resulting record first.

## Required deployment sequence
1. Review this PR and confirm your OAuth provider/owner subject.
2. Build the React application with its normal Node/dependency setup:
   from client/, run npm ci (if its lockfile is current), then npm run build.
   Commit updated server/build files to the release branch. The cPanel release
   script refuses an old compiled admin bundle. No new npm dependencies are
   needed for MCP, including on the current Node 16 runtime.
3. Existing management REST paths for tricks, event-tricks, events, quotes and
   send-quote-email now require an existing Fireman admin JWT in Bearer form.
   The React API clients supply it automatically from the current login.
   Upgrade client and server together; other REST clients need to send the
   header. Review existing users' roles (legacy signup accepted a supplied role).
   This release closes that signup flaw but does not do an unrelated complete
   authentication/security migration.
4. Run the tests below plus genuine MongoDB integration tests in staging.
   Provision OAuth, verify token audience and scopes, and test the full ChatGPT
   OAuth authorization flow and connection before using real data.
5. Deploy via the existing release process with the rebuilt bundle and environment
   settings. No production deploy or data migration was performed by this PR.
   Attach https://fireman.msdevteam.com/mcp to ChatGPT as a private/custom
   connector/plugin using OAuth, if supported in the account. Test from desktop
   and phone. Verify read and write access before updating the Ravmag skill.
6. Then update the Ravmag skill source of truth explicitly; keep Drive data
   intact until reconciled with Fireman. Never automatically overwrite it.

## Checks
    node server/test/mcp.test.js
    node --check server/routes/mcp.js

These are dependency-free tests with mocked business services; they cover protocol
dispatch, authentication identity, tool registry, scopes, schema validation,
confirmation, no mutation on notifications, write audit failure, equipment state
and event reorder. They do not test actual Express/Mongo deployment, OAuth
provider, React build, ChatGPT connector eligibility, or live data. After staging,
check the actual external endpoint with MCP Inspector and an OAuth access token.
Verify unauthenticated legacy admin GET/POST requests are rejected; test normal
admin UI login and CRUD; confirm read-only token cannot mutate, wrong-audience and
expired tokens are rejected, and publication requires an explicit grant.

Protocol implementation targets the 2025-06-18/2025-11-25 Streamable HTTP
specifications with JSON-only responses and supports 2025-03-26 initialization.
No new SDK dependency was added because the current cPanel deployment pins Node
16 and explicitly forbids changing the server package manifests. Plan a supported
Node runtime upgrade and SDK migration; run MCP Inspector compatibility tests
before production use.

