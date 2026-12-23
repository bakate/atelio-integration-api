# Atelio

The language of Atelio, a fictional Lean shop-floor platform, and of the integration API that exposes its tickets to customers' systems. The French shop-floor term stands beside each term that has one.

## Site hierarchy

**Organisation** (fr. _organisation_):
The customer company, whose data is isolated from every other customer's. It is the root of its site hierarchy.
_Avoid_: Tenant, account, company, group

**Division** (fr. _division_):
An optional grouping of sites inside an organisation, such as a business unit or a region. A site without a division sits directly under its organisation.
_Avoid_: Region, business unit, branch

**Site** (fr. _site_, _usine_):
One physical plant.
_Avoid_: Plant, factory, location

**Zone** (fr. _zone_, _atelier_):
A workshop or area within a site.
_Avoid_: Workshop, area, department

**Line** (fr. _ligne_):
A production line within a zone, the lowest level of the hierarchy.
_Avoid_: Machine, cell, workstation

**Node** (fr. _nœud_):
Any one place in the site hierarchy: an organisation, division, site, zone or line.
_Avoid_: Level (the kind of node, not the node itself), unit

**Branch** (fr. _branche_):
A node and everything beneath it.
_Avoid_: Subtree, perimeter

## People

**Member** (fr. _membre_):
A person of the organisation who works on its shop floor, attached to one node, with one role. Their branch is their scope. A member is a person, never an integration client.
_Avoid_: User, account, employee, integration client

**Role** (fr. _rôle_):
What a member does on the shop floor, which gives them all their permissions: operator or team lead.
_Avoid_: Profile, group, permission, job title

**Operator** (fr. _opérateur_):
The role of a member who works on a line, and reads and reports the tickets of that line.
_Avoid_: Worker, user, reporter

**Team lead** (fr. _chef d'équipe_):
The role of a member who leads a zone's team: they read and report its tickets, take them on, resolve and verify them, and run its huddles.
_Avoid_: Manager, supervisor, admin

## Shop floor

**Deviation** (fr. _écart_):
A gap between the expected standard and what is observed on the shop floor. It is a fact, whether or not anyone records it.
_Avoid_: Issue, problem, anomaly, incident

**Ticket** (fr. _ticket_):
The record that follows one deviation from its report to its closure, attached to the lowest node the deviation concerns. Deleting a ticket does not undo the deviation.
_Avoid_: Deviation (for the record), issue, case, task

**Gemba walk** (fr. _tour de terrain_):
A routine visit to the shop floor to observe the work where it happens; one of the occasions on which deviations are reported.
_Avoid_: Audit, inspection, field tour

**SQCDP** (fr. _SQCDP_):
The five categories a shop-floor team reviews its performance by: Safety, Quality, Cost, Delivery, People.
_Avoid_: KPI board, QCD

**Huddle** (fr. _point court_, _réunion AIC_):
A routine meeting of a zone's team at its board, led by a team lead, to review the tickets that matter that day. Each huddle starts where the zone's previous one stopped.
_Avoid_: Stand-up, meeting, review, daily

## Life of a ticket

**Reported** (fr. _signalé_):
The state of a ticket whose deviation is recorded but has no owner yet.
_Avoid_: Open, new

**Taken on** (fr. _pris en charge_):
The state of a ticket someone has accepted responsibility for, and whose action plan is being built or carried out.
_Avoid_: Assigned, in progress, acknowledged

**Resolved** (fr. _résolu_):
The state of a ticket whose owner considers the deviation treated, while its effectiveness is still unverified.
_Avoid_: Done, fixed, closed

**Closed** (fr. _clôturé_):
The state of a ticket whose effectiveness verification was positive.
_Avoid_: Resolved, archived, deleted

**Action plan** (fr. _plan d'action_):
The set of actions chosen to treat one ticket's deviation.
_Avoid_: Task list, to-do list, project

**Action** (fr. _action_):
One piece of work in an action plan, with an owner and a due date, either done or not.
_Avoid_: Task, to-do, step

**Effectiveness verification** (fr. _vérification d'efficacité_):
The check, made after resolution, that the deviation has not come back. Its outcome is either verified, which closes the ticket, or refuted, which returns it to taken on.
_Avoid_: Validation, approval, review

**Stalled** (fr. _à l'arrêt_):
Said of a ticket taken on that nobody has changed for more than 3 days, whenever the last huddle was.
_Avoid_: Late, overdue, stuck, blocked (an action waiting on another)

**Verification due** (fr. _vérification à faire_):
Said of a ticket resolved for 7 days or more, whose effectiveness verification is waiting, whenever the last huddle was.
_Avoid_: Overdue, pending, to review

## Reporting from the floor

**Draft** (fr. _brouillon_):
A report an operator or a team lead is writing, kept on their device at every field with the idempotency key it will be sent with.
_Avoid_: Form, unsent ticket

**Send queue** (fr. _file d'envoi_):
The reports a device sent without an answer, kept unchanged and sent again with their key until v2 records or refuses them.
_Avoid_: Outbox, retry list, offline mode

## Integration

**Integration client** (fr. _client d'intégration_):
A customer's system that calls the API, such as the job feeding its BI. It is software, never a person: a member is a person.
_Avoid_: User, consumer, customer, integrator (the people who build it)

**API key** (fr. _clé d'API_):
The credential that identifies one integration client and carries its permissions and its scope. It never identifies a person.
_Avoid_: Token (v1's organisation-wide credential), secret, password

**Demo session** (fr. _session de démonstration_):
The credential, valid for a few hours, that identifies the member a visitor of the demonstration chose to act as, without signing in.
_Avoid_: Member session, login, account

**Demonstration zone** (fr. _zone de démonstration_):
The first zone of the site hierarchy, whose members a visitor of the demonstration picks from: its team lead and the operators of its lines.
_Avoid_: Demo site, sample zone

**Organisation token** (fr. _jeton d'organisation_):
The v1 credential, one per organisation, which sees every site.
_Avoid_: API key, global key

**Permission** (fr. _permission_):
What an API key allows its integration client, or a role allows a member, to do, such as reading tickets. It says nothing about where.
_Avoid_: Scope, role, right

**Scope** (fr. _périmètre_):
The branch of the site hierarchy an API key or a member has access to. It says where, never what.
_Avoid_: Permission (the OAuth sense of "scope"), site list, access level

**Incremental sync** (fr. _synchronisation incrémentale_):
A sync that collects only what changed in the scope since the previous one.
_Avoid_: Export, full sync, polling

**Cursor** (fr. _curseur_):
The opaque position an incremental sync, or a huddle, has reached. Its client sends it back as is: to read the next page or start the next sync, or to end the huddle, so that the zone's next one starts from it.
_Avoid_: Offset, page number, token

**Ticket version** (fr. _version de ticket_):
A ticket as it stands between two consecutive changes. An incremental sync may return a ticket again in a newer version, never the same version twice.
_Avoid_: Revision, API version

**Tombstone** (fr. _marqueur de suppression_):
What remains of a deleted ticket: its identity and when it was deleted, so that integration clients can delete their copy.
_Avoid_: Soft delete, archived ticket, closed ticket

**Lost ticket** (fr. _ticket perdu_):
A ticket of the scope that a sync should have collected and did not.
_Avoid_: Missing row, skipped ticket

**Duplicated ticket** (fr. _ticket en double_):
A ticket that one sync returned more than once in the same version.
_Avoid_: Ticket returned in a newer version, two tickets reporting one deviation

**Ghost ticket** (fr. _ticket fantôme_):
A ticket deleted in Atelio that a customer's copy still holds.
_Avoid_: Orphan, stale ticket
