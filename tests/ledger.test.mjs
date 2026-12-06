import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import {
  bytesToHex,
  createPublicClient,
  createWalletClient,
  custom,
  keccak256,
  parseEventLogs,
  stringToHex,
  zeroHash,
} from "viem";
import { hardhat } from "viem/chains";
import { sha256 } from "@noble/hashes/sha2.js";
import { network } from "hardhat";
import { deployLedger, productKey } from "../scripts/local-chain.mjs";

let connection;
let ledger;
let evidenceHash;

before(async () => {
  connection = await network.create("localDemo");
  const transport = custom(connection.provider, { retryCount: 0 });
  const publicClient = createPublicClient({ chain: hardhat, transport });
  const wallet = createWalletClient({ chain: hardhat, transport });
  ledger = await deployLedger({
    publicClient,
    wallet,
    accounts: await wallet.getAddresses(),
  });
  const file = await readFile(
    new URL("../public/evidence/dispatch-log.csv", import.meta.url),
  );
  evidenceHash = bytesToHex(sha256(file));
});
after(async () => {
  await connection?.close();
});

async function deadline(seconds = 3600n) {
  return (await ledger.publicClient.getBlock()).timestamp + seconds;
}

async function register(label) {
  await ledger.write(ledger.manufacturer, "registerProduct", [
    label,
    "Test Product",
    "BATCH-A",
  ]);
  return productKey(label);
}

async function ready(label) {
  const id = await register(label);
  await ledger.write(ledger.manufacturer, "updateStatus", [id, 1]);
  return id;
}

async function reverts(account, name, args, reason) {
  await assert.rejects(ledger.simulate(account, name, args), (error) => {
    for (
      let current = error;
      current instanceof Error;
      current = current.cause
    ) {
      if (current.data?.errorName === reason) return true;
    }
    throw error;
  });
}

test("tracks an entire journey and verifies accepted custody and receipt", async () => {
  const {
    publicClient,
    abi,
    read,
    write,
    manufacturer,
    distributor,
    retailer,
    courier,
  } = ledger;
  const id = await ready("TEST-JOURNEY");
  const receipt = await write(manufacturer, "transferCustody", [
    id,
    distributor,
    await deadline(),
    evidenceHash,
  ]);
  const [offered] = parseEventLogs({
    abi,
    eventName: "HandoffOffered",
    logs: receipt.logs,
  });
  assert.equal(offered.args.evidenceHash, evidenceHash);
  assert.equal(offered.args.id, id);
  assert.equal(
    (await read("trackProduct", [id]))[0].custodian.toLowerCase(),
    manufacturer.toLowerCase(),
  );
  const accepted = await write(distributor, "acceptCustody", [id, 1n]);
  const independentlyRead = await publicClient.getTransactionReceipt({
    hash: accepted.transactionHash,
  });
  assert.equal(independentlyRead.from.toLowerCase(), distributor.toLowerCase());
  assert.equal(independentlyRead.status, "success");
  await write(distributor, "transferCustody", [
    id,
    retailer,
    await deadline(),
    evidenceHash,
  ]);
  await write(retailer, "acceptCustody", [id, 2n]);
  await write(retailer, "transferCustody", [
    id,
    courier,
    await deadline(),
    evidenceHash,
  ]);
  await write(courier, "acceptCustody", [id, 3n]);
  await write(courier, "updateStatus", [id, 5]);
  const [product, offer] = await read("trackProduct", [id]);
  assert.equal(product.stage, 5);
  assert.equal(product.custodian.toLowerCase(), courier.toLowerCase());
  assert.equal(offer.number, 0n);
});

test("blocks unauthorized registration, duplicate IDs, stage skipping and wrong recipients", async () => {
  const { manufacturer, distributor, retailer, accounts, write } = ledger;
  await reverts(
    accounts[5],
    "registerProduct",
    ["BE-UNASSIGNED", "Test", "B-01"],
    "AccessControlUnauthorizedAccount",
  );
  await reverts(
    manufacturer,
    "registerProduct",
    ["test-invalid", "Test", "B-01"],
    "InvalidLabel",
  );
  const id = await register("TEST-AUTH");
  await reverts(
    manufacturer,
    "registerProduct",
    ["TEST-AUTH", "Duplicate", "B-02"],
    "DuplicateProduct",
  );
  await reverts(manufacturer, "updateStatus", [id, 5], "WrongStage");
  await reverts(distributor, "updateStatus", [id, 1], "NotCustodian");
  await write(manufacturer, "updateStatus", [id, 1]);
  await reverts(
    manufacturer,
    "transferCustody",
    [id, retailer, await deadline(), evidenceHash],
    "InvalidRecipient",
  );
  await reverts(
    manufacturer,
    "transferCustody",
    [id, distributor, await deadline(), zeroHash],
    "EvidenceRequired",
  );
  await write(manufacturer, "transferCustody", [
    id,
    distributor,
    await deadline(),
    evidenceHash,
  ]);
  await reverts(retailer, "acceptCustody", [id, 1n], "InvalidRecipient");
  await reverts(
    retailer,
    "rejectCustody",
    [id, 1n, "Wrong wallet"],
    "InvalidRecipient",
  );
  await reverts(
    manufacturer,
    "transferCustody",
    [id, distributor, await deadline(), evidenceHash],
    "PendingHandoff",
  );
});

test("a signed rejection disputes the product and preserves custody until a logged resolution", async () => {
  const { manufacturer, distributor, read, write, abi } = ledger;
  const id = await ready("TEST-DISPUTE");
  await write(manufacturer, "transferCustody", [
    id,
    distributor,
    await deadline(),
    evidenceHash,
  ]);
  await reverts(distributor, "rejectCustody", [id, 1n, ""], "InvalidText");
  const receipt = await write(distributor, "rejectCustody", [
    id,
    1n,
    "Broken seal",
  ]);
  assert.equal(
    parseEventLogs({ abi, logs: receipt.logs, eventName: "HandoffRejected" })[0]
      .args.reason,
    "Broken seal",
  );
  const [product, offer] = await read("trackProduct", [id]);
  assert.equal(product.disputed, true);
  assert.equal(product.custodian.toLowerCase(), manufacturer.toLowerCase());
  assert.equal(offer.number, 0n);
  await reverts(
    manufacturer,
    "transferCustody",
    [id, distributor, await deadline(), evidenceHash],
    "ProductDisputed",
  );
  await reverts(
    distributor,
    "resolveDispute",
    [id, "Repacked"],
    "NotCustodian",
  );
  await write(manufacturer, "resolveDispute", [id, "Repacked and reinspected"]);
  await write(manufacturer, "transferCustody", [
    id,
    distributor,
    await deadline(),
    evidenceHash,
  ]);
  await reverts(distributor, "acceptCustody", [id, 1n], "HandoffChanged");
  await write(distributor, "acceptCustody", [id, 2n]);
  assert.equal((await read("trackProduct", [id]))[0].disputed, false);
});

test("expiry is enforced at the exact deadline and a replacement cannot replay the old offer", async () => {
  const {
    manufacturer,
    distributor,
    publicClient,
    read,
    write,
    abi,
    accounts,
  } = ledger;
  const id = await ready("TEST-EXPIRY");
  const expiresAt = await deadline(60n);
  await write(manufacturer, "transferCustody", [
    id,
    distributor,
    expiresAt,
    evidenceHash,
  ]);
  await reverts(accounts[5], "expireCustody", [id, 1n], "HandoffActive");
  await publicClient.request({
    method: "evm_setNextBlockTimestamp",
    params: [Number(expiresAt)],
  });
  await publicClient.request({ method: "evm_mine", params: [] });
  await reverts(distributor, "acceptCustody", [id, 1n], "HandoffExpired");
  await reverts(
    distributor,
    "rejectCustody",
    [id, 1n, "Too late"],
    "HandoffExpired",
  );
  assert.equal(
    (await read("trackProduct", [id]))[0].custodian.toLowerCase(),
    manufacturer.toLowerCase(),
  );
  const replacement = await write(manufacturer, "transferCustody", [
    id,
    distributor,
    await deadline(),
    evidenceHash,
  ]);
  const [expiry] = parseEventLogs({
    abi,
    logs: replacement.logs,
    eventName: "HandoffExpiredRecorded",
  });
  assert.equal(expiry.args.number, 1n);
  await reverts(distributor, "acceptCustody", [id, 1n], "HandoffChanged");
  await write(distributor, "acceptCustody", [id, 2n]);
});

test("cancelled offers cannot be accepted and revoking a role blocks an existing offer", async () => {
  const { manufacturer, distributor, admin, read, write } = ledger;
  const id = await ready("TEST-CANCEL");
  await write(manufacturer, "transferCustody", [
    id,
    distributor,
    await deadline(),
    evidenceHash,
  ]);
  await write(manufacturer, "cancelCustody", [id, 1n]);
  await reverts(distributor, "acceptCustody", [id, 1n], "HandoffChanged");
  await write(manufacturer, "transferCustody", [
    id,
    distributor,
    await deadline(),
    evidenceHash,
  ]);
  const role = keccak256(stringToHex("DISTRIBUTOR_ROLE"));
  await write(admin, "revokeRole", [role, distributor]);
  try {
    await reverts(
      distributor,
      "acceptCustody",
      [id, 2n],
      "AccessControlUnauthorizedAccount",
    );
  } finally {
    await write(admin, "grantRole", [role, distributor]);
  }
  assert.equal(
    (await read("trackProduct", [id]))[0].custodian.toLowerCase(),
    manufacturer.toLowerCase(),
  );
});

test("the verification vectors differ by one byte and hash differently", async () => {
  const original = await readFile(
    new URL("../public/evidence/dispatch-log.csv", import.meta.url),
  );
  const altered = await readFile(
    new URL("../public/evidence/dispatch-log-altered.csv", import.meta.url),
  );
  assert.equal(original.length, altered.length);
  assert.equal(
    original.filter((value, index) => value !== altered[index]).length,
    1,
  );
  assert.equal(
    bytesToHex(sha256(original)),
    `0x${createHash("sha256").update(original).digest("hex")}`,
  );
  assert.notEqual(bytesToHex(sha256(altered)), evidenceHash);
});

async function inDistribution(label) {
  const { manufacturer, distributor, write } = ledger;
  const id = await ready(label);
  await write(manufacturer, "transferCustody", [
    id,
    distributor,
    await deadline(),
    evidenceHash,
  ]);
  await write(distributor, "acceptCustody", [id, 1n]);
  return id;
}

test("retail rejection preserves distributor custody until the original manufacturer accepts the return", async () => {
  const { manufacturer, distributor, retailer, read, write, abi, admin } =
    ledger;
  const id = await inDistribution("TEST-RETAIL-REJECT");
  await write(distributor, "transferCustody", [
    id,
    retailer,
    await deadline(),
    evidenceHash,
  ]);
  await write(retailer, "rejectCustody", [id, 2n, "Damaged on arrival"]);
  assert.equal(
    (await read("trackProduct", [id]))[0].custodian.toLowerCase(),
    distributor.toLowerCase(),
  );
  await reverts(
    retailer,
    "offerReturn",
    [id, await deadline(), evidenceHash, "Damaged"],
    "NotCustodian",
  );
  const offered = await write(distributor, "offerReturn", [
    id,
    await deadline(),
    evidenceHash,
    "Carton damaged",
  ]);
  const [returnOffer] = parseEventLogs({
    abi,
    eventName: "ReturnOffered",
    logs: offered.logs,
  });
  assert.equal(
    returnOffer.args.recipient.toLowerCase(),
    manufacturer.toLowerCase(),
  );
  assert.equal(returnOffer.args.evidenceHash, evidenceHash);
  assert.equal(
    (await read("trackProduct", [id]))[0].custodian.toLowerCase(),
    distributor.toLowerCase(),
  );
  assert.equal((await read("trackReturn", [id]))[1], true);
  await write(admin, "grantRole", [
    keccak256(stringToHex("MANUFACTURER_ROLE")),
    retailer,
  ]);
  try {
    await reverts(retailer, "acceptCustody", [id, 3n], "InvalidRecipient");
  } finally {
    await write(admin, "revokeRole", [
      keccak256(stringToHex("MANUFACTURER_ROLE")),
      retailer,
    ]);
  }
  await reverts(
    distributor,
    "resolveDispute",
    [id, "Resolved before receipt"],
    "PendingHandoff",
  );
  const accepted = await write(manufacturer, "acceptCustody", [id, 3n]);
  assert.equal(
    parseEventLogs({
      abi,
      eventName: "ReturnAccepted",
      logs: accepted.logs,
    })[0].args.previousCustodian.toLowerCase(),
    distributor.toLowerCase(),
  );
  const [product, offer] = await read("trackProduct", [id]);
  assert.equal(product.stage, 6);
  assert.equal(product.custodian.toLowerCase(), manufacturer.toLowerCase());
  assert.equal(product.disputed, false);
  assert.equal(offer.number, 0n);
  await reverts(manufacturer, "updateStatus", [id, 1], "WrongStage");
});

test("a retailer can return after accepting custody, and a rejected or expired return preserves that custody", async () => {
  const {
    manufacturer,
    distributor,
    retailer,
    courier,
    publicClient,
    read,
    write,
    abi,
  } = ledger;
  const id = await inDistribution("TEST-RETAIL-RETURN");
  await write(distributor, "transferCustody", [
    id,
    retailer,
    await deadline(),
    evidenceHash,
  ]);
  await write(retailer, "acceptCustody", [id, 2n]);
  await write(retailer, "transferCustody", [
    id,
    courier,
    await deadline(),
    evidenceHash,
  ]);
  await write(courier, "rejectCustody", [id, 3n, "Damaged package"]);
  assert.equal(
    (await read("trackProduct", [id]))[0].custodian.toLowerCase(),
    retailer.toLowerCase(),
  );
  await reverts(
    retailer,
    "offerReturn",
    [id, await deadline(), zeroHash, "Damaged"],
    "EvidenceRequired",
  );
  await write(retailer, "offerReturn", [
    id,
    await deadline(),
    evidenceHash,
    "Damaged package",
  ]);
  const rejected = await write(manufacturer, "rejectCustody", [
    id,
    4n,
    "Shipment needs an inspection record",
  ]);
  assert.equal(
    parseEventLogs({ abi, eventName: "ReturnRejected", logs: rejected.logs })
      .length,
    1,
  );
  const expires = await deadline(60n);
  await write(retailer, "offerReturn", [
    id,
    expires,
    evidenceHash,
    "Inspection attached",
  ]);
  await publicClient.request({
    method: "evm_setNextBlockTimestamp",
    params: [Number(expires)],
  });
  await publicClient.request({ method: "evm_mine", params: [] });
  await reverts(manufacturer, "acceptCustody", [id, 5n], "HandoffExpired");
  const expiry = await write(manufacturer, "expireCustody", [id, 5n]);
  assert.equal(
    parseEventLogs({ abi, eventName: "ReturnExpired", logs: expiry.logs })
      .length,
    1,
  );
  const [product] = await read("trackProduct", [id]);
  assert.equal(product.custodian.toLowerCase(), retailer.toLowerCase());
  assert.equal(product.disputed, true);
  await write(retailer, "offerReturn", [
    id,
    await deadline(),
    evidenceHash,
    "Replacement return offer",
  ]);
  await write(manufacturer, "acceptCustody", [id, 6n]);
  assert.equal((await read("trackProduct", [id]))[0].stage, 6);
});

test("a second deployment preserves existing products and prevents duplicate identifiers", async () => {
  const id = await register("TEST-OLD-REGISTRY");
  const upgraded = await deployLedger(ledger, ledger.address);
  await assert.rejects(
    upgraded.simulate(upgraded.manufacturer, "registerProduct", [
      "TEST-OLD-REGISTRY",
      "Duplicate",
      "B-01",
    ]),
    /DuplicateProduct/,
  );
  assert.equal(
    (await ledger.read("trackProduct", [id]))[0].labelId,
    "TEST-OLD-REGISTRY",
  );
  await upgraded.write(upgraded.manufacturer, "registerProduct", [
    "TEST-NEW-REGISTRY",
    "New",
    "B-02",
  ]);
  assert.equal(
    (
      await upgraded.read("trackReturn", [productKey("TEST-NEW-REGISTRY")])
    )[0].toLowerCase(),
    upgraded.manufacturer.toLowerCase(),
  );
});
