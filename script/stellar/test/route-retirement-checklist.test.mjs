import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const DOC = resolve("docs/ROUTE_RETIREMENT_CHECKLIST.md");
const README = resolve("docs/README.md");
const CAPABILITIES = {
  router: resolve("testdata/capabilities/soroban-router.cap"),
  cctp: resolve("testdata/capabilities/soroban-cctp-adapter.cap"),
  axelar: resolve("testdata/capabilities/soroban-axelar-adapter.cap"),
  allbridge: resolve("testdata/capabilities/soroban-allbridge-adapter.cap"),
};

const REQUIRED_VIEWS = {
  router: [
    "get_config",
    "treasury",
    "is_paused",
    "get_compatibility",
    "get_migration_status",
    "is_route_enabled",
    "get_adapter",
    "get_rail_receiver",
    "get_route_config",
    "supports_paid_route",
    "get_token",
    "flow_available",
    "policy_window_observations",
    "quote_window_end",
    "destination_flow_limit",
    "effective_destination_flow_limit",
    "destination_flow_available",
    "quote_routes",
    "quote_routes_for_destination",
    "quote_routes_v2",
    "quote_fingerprint",
    "last_out_nonce",
    "queue_count",
    "get_queued",
    "get_action_payload",
    "get_transfer",
    "was_processed",
    "claim_count",
    "audit_claim",
    "claim_history",
    "get_claim_provenance",
    "claim_failure_reason",
    "preview_claim_recipient",
    "claim_liability",
  ],
  cctp: [
    "get_config",
    "get_link",
    "domain_for",
    "mapping_for",
    "asset_for",
    "is_domain_disabled",
    "peer_messenger",
    "pending_peer_rotation",
    "old_peer_messenger",
    "pending_messenger_rotation",
    "old_token_messenger",
    "lane_readiness",
    "deployment_capabilities",
    "quote_dispatch",
    "quote_max_fee",
    "audit_allowance",
    "prepare_renewal",
  ],
  axelar: [
    "get_config",
    "get_link",
    "chain_for",
    "is_chain_enabled",
    "get_required_note_version",
    "get_pending_rotation",
    "get_destination_capability",
    "manager_type_for",
    "token_id_for",
    "token_for",
    "rail_flow_limit",
    "gas_token",
    "check_token_mapping",
    "probe_token_manager",
    "peer_coverage",
    "inspect_outbound_note",
    "inspect_inbound_note",
  ],
  allbridge: [
    "get_config",
    "route",
    "get_lane",
    "chain_for",
    "get_asset",
    "revalidate_asset",
    "pool_for",
    "rail_open",
    "get_validator",
    "validator_epoch",
    "legacy_attestation_deadline",
    "gas_balance",
    "gas_float_solvency",
    "quote_gas",
    "reconcile_outbound",
    "audit_inbound",
  ],
};

const capabilityMethods = (path) => {
  const text = readFileSync(path, "utf8");
  return new Set([...text.matchAll(/^method\s+(\S+)\s*$/gm)].map((match) => match[1]));
};

test("route retirement checklist covers policy, receipts, claims, and recovery guarantees", () => {
  const doc = readFileSync(DOC, "utf8");
  for (const heading of [
    "## Record the capture context first",
    "## 1. Capture the final router policy",
    "### Adapter policy",
    "## 2. Capture pending receipts and timelock actions",
    "## 3. Capture outstanding claims and recovery references",
    "## 4. Recovery guarantees that must remain unchanged",
    "## 5. Sign-off",
  ]) {
    assert.ok(doc.includes(heading), `missing heading: ${heading}`);
  }
  assert.equal([...doc.matchAll(/^\d+\. \*\*/gm)].length, 9, "expected nine recovery guarantees");
  assert.match(doc, /do not cancel or execute a pending action/i);
  assert.match(doc, /retiring a route stops new use/i);
  assert.match(doc, /never sign, queue, execute, pause, disable, settle, archive, migrate, or upgrade/i);
});

test("route retirement checklist cite only existing public Soroban views", () => {
  const doc = readFileSync(DOC, "utf8");
  for (const [surface, methods] of Object.entries(REQUIRED_VIEWS)) {
    const available = capabilityMethods(CAPABILITIES[surface]);
    for (const method of methods) {
      assert.ok(available.has(method), `${surface} capability snapshot is missing ${method}`);
      const reference = new RegExp(`\`${method}(?:\\(|\`)`);
      assert.ok(reference.test(doc), `checklist does not reference ${method}`);
    }
  }
});

test("every invoke example in the checklist is a read-only simulation", () => {
  const doc = readFileSync(DOC, "utf8");
  const invokes = doc.split("\n").filter((line) => line.includes("stellar contract invoke"));
  assert.ok(invokes.length > 0, "expected read-only invoke examples");
  for (const line of invokes) {
    assert.match(line, /--send=no|--is-view/, `unsafe invoke example: ${line}`);
    assert.doesNotMatch(line, /--send[ =]yes|queue_action|execute_action|upgrade\b/, line);
  }
});

test("docs index links the route retirement checklist", () => {
  const readme = readFileSync(README, "utf8");
  assert.match(readme, /`ROUTE_RETIREMENT_CHECKLIST\.md`/);
});
