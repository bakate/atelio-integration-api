# Atelio Integration API

> Portfolio project. "Atelio" is a fictional Lean shop-floor platform; every company, site and figure here is synthetic.

Atelio's multi-site customers sync their tickets into their BI through the v1 API, a legacy Django service. Its single token sees every site, its offset pagination loses or duplicates rows when a ticket changes during a sync, and nothing is versioned: every release breaks at least one integration.

The v2 API fixes this without breaking v1 clients: API keys scoped to a branch of the site hierarchy, incremental sync with an opaque cursor and tombstones, explicit versioning and deprecation, and a strangler proxy that keeps serving `/v1` unchanged.

| Metric                                          | Target     |
| :---------------------------------------------- | :--------- |
| Integrations broken per release                 | → 0        |
| Share of traffic on v2                          | Up         |
| Time to a new integrator's first successful call | Down       |
| p95 of an incremental sync                      | Tracked    |

## Status

Milestone 1 in progress: see the [milestone's issues](../../milestone/1).
