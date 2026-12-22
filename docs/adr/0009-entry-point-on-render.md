# ADR 0009: the entry point on Render, beside v1

Status: accepted (2026-12-22)

## Context

The spec (#14) put the entry point on Deno Deploy and v1 on Render, both on free plans. Deno Deploy then announced its shutdown for April 2027, with applications kept running until then. v1 is served until 1 January 2028 (ADR 0004), so the entry point in front of it has to outlive Deno Deploy.

Render has no Deno runtime, but runs a Docker image on its free plan. A free service stops after 15 minutes without traffic, takes about a minute to start again, and receives no private network traffic.

## Decision

**Both services run on Render's free plan, from one Blueprint, `render.yaml`.** The entry point is built from `api/Dockerfile`, on the official Deno image: its code does not change.

**The entry point calls v1 at its public URL**, since a free service cannot be reached on the private network.

**The entry point wakes v1 as it starts** (`wakeV1`). A v1 call after a pause would otherwise wait for the entry point to start, then for v1: about two minutes instead of one.

## Alternatives set aside

- **Staying on Deno Deploy until April 2027.** It does not sleep, but it would have to be replaced while v1 is still served.
- **Cloudflare Workers**, which Deno joins. They do not sleep either, but the code would have to leave `Deno.serve` and `Deno.env`, and reach PostgreSQL through Workers' own sockets: a migration, not a deployment.
- **Django and Deno in one container.** One start instead of two, but two runtimes in one image (ADR 0001), and retiring v1 would mean rebuilding the entry point, not deleting a service (ADR 0006).

## Consequences

- The first call after a pause takes about a minute, whether it is for v1 or v2.
- The two services share the workspace's 750 free hours a month. A stopped service uses none; two services awake all month would use about 1,490, and Render would suspend both until the next month.
- Each service has 0.1 CPU and 512 MB.

## What would reopen it

- Real integration clients, who cannot wait a minute: a paid plan that does not sleep, on Render or elsewhere.
- A host with a free plan that runs Deno without sleeping.
- Terraform, from Neon to Render, once there is more to wire than two services and a database, such as Honeycomb for the tracing (ADR 0011).
