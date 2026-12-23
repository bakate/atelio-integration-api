# ADR 0014: demo sessions signed by the API, not sign-in

Status: accepted (2026-12-23)

## Context

Milestone 2's app is used by members, people of the organisation, where milestone 1 only had integration clients, which are software (#34). An API key identifies an integration client and never a person (ADR 0003), so the app needs another way to say which member calls.

The app is a public demonstration on synthetic data, reset every night. A visitor must see each journey, an operator's and a team lead's, in seconds, without creating an account. There is no real person behind a member, and no personal data to protect.

## Decision

**No sign-in. The API signs a demo session for the member a visitor picks.**

- `POST /v2/demo-sessions` with a member returns a token signed with an HMAC, holding the member and when the session expires, 8 hours later. The app sends it as `Authorization: Member <token>`.
- **Authentication stays apart from authorization.** An API key or a demo session says who calls; the same function then checks the permission, which a member gets from their role, and applies their scope in the SQL query (ADR 0002).
- **What the token protects**: an identity that cannot be forged or changed, since the signature covers it, and that expires, so a copied token cannot be used forever. It gives each write an explicit member, and the rate limits something to count by.
- **What it does not protect**: anyone may ask a session for any member. It is not authentication of a person, and it does not stop a visitor from acting as a team lead.
- **Rate limits** bound what a public demonstration can be made to write: writes are limited per session and per address, and titles and descriptions are bounded in length.
- **A nightly reset**, a scheduled job at 03:00 UTC, rebuilds the production data from the seed and issues again the API keys production needs, so whatever a visitor wrote is gone by the next morning.

## Alternative set aside

**Sign-in with OIDC**, through a free identity provider. It would authenticate a real person, and is what a real member would use. But the demonstration has no real member: every visitor would have to create an account before seeing anything, and the accounts would have to be mapped to synthetic members reset every night.

## Consequences

- The demonstration is open: what a visitor can do is bounded by the rate limits and undone by the reset, not prevented.
- No session is stored. A token cannot be revoked before it expires; rotating the signing secret ends them all.
- A demo session never carries the permissions of an API key, nor an API key those of a role: milestone 2 issues no new permission to a key.

## What would reopen it

A first real person: a member whose data is not synthetic, or who must not be impersonated. Sign-in with OIDC would then replace the demo sessions, behind the same separation between authentication and authorization.
