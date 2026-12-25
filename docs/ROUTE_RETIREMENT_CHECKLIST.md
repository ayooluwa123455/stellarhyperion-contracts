# Route retirement checklist for the Soroban router

Use this checklist before retiring a Soroban route or a router deployment that carries it.
Capture the evidence while the contracts are still live and readable. Every step below is
read-only: use `stellar contract invoke ... --send=no` (or `--is-view`, or RPC simulation) and
never sign, queue, execute, pause, disable, settle, archive, migrate, or upgrade anything as part
of the capture. Retirement actions are a separate, reviewed governance change.

Retiring a route stops new use of that route. It does not cancel custody, erase history, or remove
the router's obligation to pay an already parked claim. Keep the completed checklist, the
deployment record, the evidence bundle, and the transaction hashes with the archived deployment
record.

## Record the capture context first

Write down the network passphrase, router contract id, router WASM hash from the deployment
record, adapter contract ids and hashes, the deployment record path and commit, the latest closed
ledger sequence and close time in UTC, the operator, and the capture time. A value without a
ledger/read context is not evidence.

```sh
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- get_config
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- get_compatibility
```

Use the same `--network` and contract ids as the deployment record. Do not substitute a historical
record for a live read. Record a failed or unavailable read as `unavailable`, not as a default
value.

## 1. Capture the final router policy

Read every field and record it verbatim. Route arguments use the protocol tags: `0` cctp,
`1` axelar-its, `2` axelar-gmp, `3` allbridge.

| Area | Read-only view | What to record |
| --- | --- | --- |
| Router policy | `get_config`, `treasury` | `admin`, `guardian`, `treasury`, `fee_bps`, `flow_window_ledgers`, `timelock_delay`, `paused` |
| Pause state | `is_paused` | current pause flag; distinguish paused from uninitialized (`is_paused` returns `true` when config is missing) |
| Storage compatibility | `get_compatibility`, `get_migration_status` | `build_version`, `schema_version`, `current_schema_version`, `initialized`, `migration_pending`, `compatible`, `current_version`, `target_version`, migrated/total transfers and claims |
| Each route | `is_route_enabled`, `get_adapter`, `get_rail_receiver`, `get_route_config`, `supports_paid_route` | enabled flag, adapter, rail receiver, route `max_single_transfer` or `null`, paid-route support |
| Each registered token | `get_token` | `decimals`, `flow_limit`, `enabled` |
| Route and destination flow | `flow_available`, `policy_window_observations`, `quote_window_end`, `destination_flow_limit`, `effective_destination_flow_limit`, `destination_flow_available`, `quote_routes`, `quote_routes_for_destination`, `quote_routes_v2`, `quote_fingerprint` | current headroom, ceilings, consumed usage, window boundary, quote reasons, and quote fingerprint per token/route/destination; record the ledger sequence |
| Outbound counters | `last_out_nonce` | highest assigned outbound nonce |

If the deployment records a route config or token list, cross-check it against the live views. A
value that differs is drift and belongs in the retirement record.

### Adapter policy

Capture each adapter that belongs to the retiring route as well as the router wiring above.
Save the complete JSON result of each view. For lists, record the input that produced each row so
a reviewer can reproduce it.

- **CCTP:** `get_config`, `get_link`, `domain_for`, `mapping_for`, `asset_for`,
  `is_domain_disabled`, `peer_messenger`, `pending_peer_rotation`, `old_peer_messenger`,
  `pending_messenger_rotation`, `old_token_messenger`, `lane_readiness`,
  `deployment_capabilities`, `quote_dispatch`, `quote_max_fee`, `audit_allowance`, and
  `prepare_renewal` for the affected domains, tokens, and messages.
- **Axelar ITS/GMP:** `get_config`, `get_link`, `chain_for`, `is_chain_enabled`,
  `get_required_note_version`, `get_pending_rotation`, `get_destination_capability`,
  `manager_type_for`, `token_id_for`, `token_for`, `rail_flow_limit`, `gas_token`,
  `check_token_mapping`, `probe_token_manager`, `peer_coverage` for the lanes being retired,
  and `inspect_outbound_note` / `inspect_inbound_note` for retained note payloads.
- **Allbridge:** `get_config`, `route`, `get_lane`, `chain_for`, `get_asset`, `revalidate_asset`,
  `pool_for`, `rail_open`, `get_validator`, `validator_epoch`, `legacy_attestation_deadline`,
  `gas_balance`, `gas_float_solvency`, `quote_gas`, `reconcile_outbound`, and `audit_inbound` for
  the affected lanes, assets, and inbound evidence. There is no public pending-validator-rotation
  view; record `validator_epoch` and `get_validator`, and note any rotation observed from events.

## 2. Capture pending receipts and timelock actions

### Timelock queue

The router queue is append-only history: `queue_count` is the highest action id ever assigned, not
the number of actions currently waiting. Enumerate ids `1..=queue_count` with `get_queued(id)`.
Only an explicit `TimelockNotQueued` (contract error code 22) means that an id has already been
resolved. Any other RPC or contract error is an incomplete read: report it as unavailable and retry;
never treat it as an empty queue.

For each id record:

- `queued_at`, `eta`, `expires_at`, and the full `action`;
- whether `get_queued(id)` returned it, or it is resolved;
- the retained payload from `get_action_payload(id)` when the id is resolved;
- the outcome from the immutable audit events (`ActionQueued`, `ActionExecuted`,
  `ActionCancelled`, `ActionAuditRecorded`) and the reason/note if cancelled;
- state using the router rules: `pending` when `now < eta`, `ready` when `eta <= now <= expires_at`,
  `expired` when `now > expires_at`. A cancelled action is terminal for its id even after `eta`.
  A resolved payload alone cannot say whether the action was executed or cancelled; the audit
  event does.

```sh
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- queue_count
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- get_queued --id "$ID"
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- get_action_payload --id "$ID"
```

### Provider pending receipts and rotations

Also capture pending receipts outside the router queue:

- CCTP pending peer/messenger rotations (`pending_peer_rotation`, `pending_messenger_rotation`)
  and their `eta`, plus any open historical acceptance window (`old_peer_messenger`,
  `old_token_messenger`) and the policy currently allowed by `lane_readiness` and
  `deployment_capabilities`.
- Axelar pending rotations (`get_pending_rotation`) and their `eta`, plus destination capability,
  token-manager, and peer-coverage state for in-flight or recently dispatched messages.
- Allbridge validator epoch, legacy attestation deadline, and gas-float solvency. Pending
  validator rotations are not exposed by a public read view; record any observed rotation
  evidence instead of inferring it.
- Outbound transfer records for the retiring route: `get_transfer(nonce)` for the retained nonces,
  or bounded batches with an explicit checkpoint, including destination fields, token, amounts,
  route, and transaction references. A `TransferRecord` has no delivery status; do not infer
  delivery from a Stellar transaction or source event alone. Require a matching confirmed
  destination receipt and token payment where that evidence exists, and record a missing receipt
  as unverified rather than delivered.
- Replay references for messages already delivered: `was_processed(route, message_id)` and the
  durable `hyperion/replay` event journal. Export bounded pages with
  `node script/stellar/replay-journal.mjs RPC_URL ROUTER ledger:START` (or `cursor:SAVED`) and
  persist each complete page before its cursor.
- The deployment record's queued action ids, transaction hashes, activation position, and evidence
  files. Preserve historical queued actions on archived records even when they are resolved.

Do not cancel or execute a pending action to "clean up" before capture. If a governance action is
part of the retirement, record the pre-change snapshot first, then follow the normal timelock
review process.

## 3. Capture outstanding claims and recovery references

Read the claim counter and every claim reference before retirement:

```sh
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- claim_count
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- audit_claim --id "$ID"
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- claim_history --id "$ID"
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- get_claim_provenance --id "$ID"
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- claim_failure_reason --id "$ID"
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- preview_claim_recipient --id "$ID"
stellar contract invoke --id "$ROUTER" --network "$NETWORK" --send=no -- claim_liability --token "$TOKEN"
```

`claim_count` is the high-water claim id. Enumerate ids `1..=claim_count`; do not stop at the first
settled or archived id. Prefer `audit_claim` for the claim record because it reads without extending
the claim's TTL. For each claim id record:

- the full original `PendingClaim`: `id`, `recipient`, `token`, `amount`, `route`, `source_chain`,
  `source_nonce`, `created_at`, `settled`;
- `provenance` from `get_claim_provenance(id)`; `null` means a legacy claim without the sidecar,
  not an error and not a reason to hide the claim;
- `claim_history(id)`: `Live`, `Archived`, or `Unavailable`. `Archived` is permanent; `Unavailable`
  inside the counter means the live entry needs RPC restoration; an id above `claim_count` was
  never created;
- `preview_claim_recipient(id)` as diagnostic only (`Eligible`, `MissingTrustline`,
  `Unauthorized`, `Unknown`); `Eligible` is a point-in-time observation, not a promise that payout
  will succeed;
- settlement facts: settled flag, settlement timestamp if recorded, failure reason sidecar
  (`claim_failure_reason`), and whether the claim was archived;
- per-token liability from `claim_liability(token)`: `outstanding`, `custody`, `known`, `solvent`.
  If `known` is false, record liability as unknown, never as zero or solvent.

Also retain the claim event references (`ClaimParked` / `hyperion/park`, `ClaimSettled` /
`hyperion/settled`, `ClaimPayoutFailureV1` / `hyperion/claim_failure_v1`, and
`ClaimArchived` / `hyperion/claim_archived`) and the immutable replay keys for the impacted routes.

Some views extend storage TTL as a side effect while reading. Record the ledger at read time, use
`audit_claim` for claim evidence, and treat a read that failed as unavailable. For a read-only
custody reconciliation, build the snapshot described in `docs/claim-operations.md` and run
`node script/stellar/custody-audit.mjs --snapshot snapshot.json`. It reports liabilities, custody,
and unexplained holder balances without moving funds. Do not put secret keys, seed phrases, or
signer material in the evidence bundle.

## 4. Recovery guarantees that must remain unchanged

Retiring a route, disabling a token, pausing the router, upgrading, migrating storage, or changing
the admin/guardian does not change these guarantees. Do not perform destructive cleanup, do not
delete storage entries, and do not rewrite evidence to make retirement look complete.

1. **Parked claims remain payable.** Funds held for a claim stay bound to the saved `recipient`,
   `token`, and exact `amount`. `settle_claim` and `settle_claims` always pay that saved recipient;
   no operator, replacement route, retirement step, or migration may redirect the payout.
2. **Legacy claims stay readable and settleable.** A missing `ClaimProvenance`, missing settlement
   timestamp, missing failure sidecar, or older schema version never hides or invalidates the
   original claim record. Missing fields are displayed as "not recorded" or `unknown`, never
   guessed.
3. **Restoration preserves the record.** A claim reported `Unavailable` remains payable after the
   entry is restored. Restoration and migration must not recreate an unpaid claim, change its
   amount, or change its recipient.
4. **Archival is permanent and history is retained.** Settled archived claims stay archived
   (`Archived`), not missing and not resurrected. Transfer records, claim records, audit events,
   replay markers, deployment records, and prior evidence remain part of the historical record.
5. **Replay protection remains in force.** A retired route's replay markers and `was_processed`
   outcomes must not be cleared. A replay of an already processed message stays rejected.
   Maintenance may extend replay TTLs; it must not recreate or remove a processed-message marker.
6. **Flow and custody accounting remain honest.** Flow windows, liability tracking, and custody
   shortfalls are reported as observed. A retirement or migration must not reset a flow counter to
   hide usage or mark an unknown liability solvent.
7. **Timelock and authority rules remain in force.** Queued actions keep their own id, schedule,
   delay, grace period, and terminal cancellation/execution state. The timelock delay stays within
   its bounds; admin/guardian/timelock roles cannot be bypassed by retirement tooling. An expired
   action requires a new queue action and a full delay.
8. **Retirement does not recover in-flight value.** Disabling a route or retiring a deployment
   does not mint, burn, refund, or reroute a transfer already in flight on the provider. Inbound
   messages accepted by a provider still follow the provider's finality and overlap rules and the
   router's normal delivery or claim path.
9. **Read-only evidence stays read-only.** Checklist captures do not change state. Views that
   extend TTL as a side effect are recorded at the read ledger; `audit_claim` is used for claim
   evidence. Never put secret keys, seed phrases, or signer material in the evidence bundle.

## 5. Sign-off

Record the capture result and any open recovery item explicitly:

```text
Network / router        : <network> / <router contract id>
Capture ledger / time   : <ledger sequence> / <UTC ISO 8601>
Captured by             : <operator>
Final policy saved      : yes / no (location)
Pending receipts saved  : yes / no (location)
Target route retired    : <route> (or router)
Outstanding claim ids   : <ids or "none">
Unavailable reads       : <list or "none">
Open recovery items     : <list or "none">
Recovery guarantees     : unchanged (items 1-9 above reviewed)
```

Do not mark retirement complete while any required read is unavailable or any claim is unreviewed.
