# ADR 0003: API keys now, OAuth2 client credentials later

Status: accepted (2026-12-21)

## Context

An integration client is software, such as the job feeding a customer's BI. Its organisation's admin needs to know which system calls, limit what it can do, and stop it when its credential leaks. v1's organisation token allows none of this: one credential, shared by every system.

Today the customer's own team builds each integration client. No third party asks for access, and there is no person to sign in.

## Decision

**Each integration client has its own API key**, sent as `Authorization: Bearer <API key>`, with explicit permissions and one scope (ADR 0002).

- **Shown once, stored hashed.** The database keeps the SHA-256 of the key, and refuses anything that is not one. A fast hash is enough because a key is 256 random bits: slow hashes protect passwords, which can be guessed.
- **Rotation replaces the key in place.** The new key keeps the id, the permissions and the scope, and the one it replaces stops working at once.
- **Revocation is final.** A revoked key cannot be rotated back to life; its row stays, to tell which client it was.
- **An admin command issues, rotates and revokes keys** (`deno task keys`), not the API. No key can create another, so a leaked one cannot outlive its revocation.

A missing, an unknown and a revoked key get the same 401, so that a caller learns nothing about which keys exist. A valid key without the permission gets a 403 that names it.

## Alternatives set aside

- **OAuth2 client credentials.** Short-lived tokens limit the harm of a leak, and it is what third-party integrators expect. But it needs an authorization server to run, and a token exchange in every customer's job, to serve the same clients.
- **Signed tokens (JWT) without storage.** No read of the database on each call, but no immediate revocation either, unless a list of revoked tokens brings that read back.

## Consequences

- Each call reads the key by its hash, through a unique index.
- A rotation interrupts the integration client until its new key is in place. There is no period where both work.
- A key does not expire: nothing limits a leak nobody noticed.
- Whoever runs the admin command has access to the database.
- `Bearer` is also OAuth2's scheme, so clients will not have to change the header they send.

## What would reopen it

- Third-party integrators, or customers who require SSO: OAuth2 client credentials, with the same permissions and scopes behind it.
- A client that cannot afford the interruption of a rotation: two keys valid for a while.
- Admins of the organisations managing their keys themselves: an interface, and its own authentication.
