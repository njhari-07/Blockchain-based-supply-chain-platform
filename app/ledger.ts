import {
  getAbiItem,
  createPublicClient,
  createWalletClient,
  custom,
  formatLog,
  http,
  keccak256,
  numberToHex,
  parseEventLogs,
  stringToHex,
  type Address,
  type EIP1193Provider,
  type Hex,
} from "viem";
import { hardhat } from "viem/chains";
import { sha256 } from "@noble/hashes/sha2.js";
import { abi } from "../generated/abi";

export const roles = [
  "Manufacturer",
  "Distributor",
  "Retailer",
  "Courier",
] as const;
export type Role = (typeof roles)[number];
export const stages = [
  "Manufactured",
  "Ready for Dispatch",
  "In Distribution",
  "At Retail",
  "Out for Delivery",
  "Delivered",
] as const;
export const returnedStage = 6;
export const stageLabel = (stage: number) =>
  stage === returnedStage ? "Returned to manufacturer" : stages[stage];
export const localRpc = "http://127.0.0.1:8545";
export const demoId = "TL-COF-1042";
export const normalizeId = (value: string) => value.trim().toUpperCase();
export const validId = (value: string) => /^[A-Z0-9-]{3,24}$/.test(value);
export const productKey = (id: string) => keccak256(stringToHex(id));
export const roleKey = (role: Role) =>
  keccak256(stringToHex(`${role.toUpperCase()}_ROLE`));
export const addressEqual = (a?: Address, b?: Address) =>
  Boolean(a && b && a.toLowerCase() === b.toLowerCase());
export const short = (value: string) =>
  `${value.slice(0, 8)}…${value.slice(-4)}`;
export const timeLabel = (timestamp: bigint) =>
  new Date(Number(timestamp) * 1000).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export type Deployment = {
  address: Address;
  block: number;
  chainId: number;
  deploymentHash: Hex;
  sampleHash: Hex;
  accounts: Record<
    "admin" | "manufacturer" | "distributor" | "retailer" | "courier",
    Address
  >;
  labelOrigin: string;
  returnsEnabled?: boolean;
  previous?: Deployment;
};

export const makeReader = () =>
  createPublicClient({
    chain: hardhat,
    transport: http("/api/rpc", {
      retryCount: 0,
      timeout: 6000,
      fetchOptions: { cache: "no-store" },
    }),
  });
export type Reader = ReturnType<typeof makeReader>;
export const ledger = (deployment: Deployment) => ({
  address: deployment.address,
  abi,
});

export async function loadDeployment(): Promise<Deployment> {
  const response = await fetch("/deployment.json", { cache: "no-store" });
  if (!response.ok)
    throw new Error("Start the demo with npm run demo to deploy the contract.");
  return response.json();
}

export async function listProducts(reader: Reader, deployment: Deployment) {
  const logs = await reader.getLogs({
    address: deployment.previous
      ? [deployment.address, deployment.previous.address]
      : deployment.address,
    fromBlock: BigInt(deployment.previous?.block ?? deployment.block),
    event: getAbiItem({ abi, name: "ProductRegistered" }),
    strict: true,
  });
  return logs.reverse().map((entry) => entry.args);
}

export async function loadProduct(
  reader: Reader,
  deployment: Deployment,
  label: string,
) {
  const id = productKey(label);
  const block = await reader.getBlock({ blockTag: "latest" });
  if (deployment.previous) {
    const original = await reader.getLogs({
      address: deployment.previous.address,
      event: getAbiItem({ abi, name: "ProductRegistered" }),
      args: { id },
      fromBlock: BigInt(deployment.previous.block),
      toBlock: block.number,
    });
    if (original.length) deployment = deployment.previous;
  }
  const [[product, offer], allLogs, returnDetails] = await Promise.all([
    reader.readContract({
      ...ledger(deployment),
      functionName: "trackProduct",
      args: [id],
      blockNumber: block.number,
    }),
    reader.request({
      method: "eth_getLogs",
      params: [
        {
          address: deployment.address,
          fromBlock: numberToHex(deployment.block),
          toBlock: numberToHex(block.number),
          topics: [null, id],
        },
      ],
    }),
    deployment.returnsEnabled
      ? reader.readContract({
          ...ledger(deployment),
          functionName: "trackReturn",
          args: [id],
          blockNumber: block.number,
        })
      : undefined,
  ]);
  const logs = parseEventLogs({
    abi,
    logs: allLogs.map((log) => formatLog(log)),
    strict: true,
  })
    .filter((log) => "actor" in log.args)
    .reverse();
  const blockNumbers = [...new Set(logs.map((log) => log.blockNumber))];
  const timestamps = new Map(
    await Promise.all(
      blockNumbers.map(
        async (blockNumber) =>
          [
            blockNumber,
            (await reader.getBlock({ blockNumber })).timestamp,
          ] as const,
      ),
    ),
  );
  return {
    product,
    offer,
    deployment,
    manufacturer: returnDetails?.[0],
    returnOffer: returnDetails?.[1] ?? false,
    logs,
    timestamps,
    blockTimestamp: block.timestamp,
    blockNumber: block.number,
  };
}

export type Journey = Awaited<ReturnType<typeof loadProduct>>;
export type JourneyLog = Journey["logs"][number];
export const offerExpired = (journey: Journey) =>
  Boolean(
    journey.offer.number && journey.offer.deadline <= journey.blockTimestamp,
  );

export function participant(deployment: Deployment, address: Address) {
  const match = Object.entries(deployment.accounts).find(([, value]) =>
    addressEqual(value, address),
  );
  if (!match) return short(address);
  const [role] = match;
  return role[0].toUpperCase() + role.slice(1);
}

export async function hashFile(file: File): Promise<Hex> {
  if (file.size > 25 * 1024 * 1024)
    throw new Error("Choose a file up to 25 MB.");
  // The same SHA-256 implementation works on phones over a local HTTP connection.
  const digest = sha256(new Uint8Array(await file.arrayBuffer()));
  return `0x${Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function makeWallet(provider: EIP1193Provider) {
  return createWalletClient({ chain: hardhat, transport: custom(provider) });
}

export function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong. Try again.";
  for (
    let current: unknown = error;
    current instanceof Error;
    current = current.cause
  ) {
    if (
      "data" in current &&
      typeof current.data === "object" &&
      current.data !== null &&
      "errorName" in current.data
    ) {
      const messages: Record<string, string> = {
        UnknownProduct: "No product with that ID has been recorded.",
        DuplicateProduct: "This product ID is already registered.",
        NotCustodian: "Only the current custodian can do that.",
        InvalidRecipient:
          "This action requires the nominated recipient with the correct role.",
        AccessControlUnauthorizedAccount:
          "The connected wallet lacks the required role.",
        WrongStage: "That change is unavailable at the current product stage.",
        HandoffChanged:
          "The active offer has changed. Refresh the record and try again.",
        HandoffExpired:
          "The handoff deadline has passed. Ask the sender for a new offer.",
        HandoffActive: "The handoff has yet to expire.",
        ProductDisputed: "Resolve the dispute before offering another handoff.",
        PendingHandoff: "This product already has an active offer.",
        InvalidDeadline: "Choose a deadline in the future.",
        EvidenceRequired: "Attach an evidence file before sending the offer.",
        InvalidLabel: "Use 3–24 letters, numbers or hyphens for the ID.",
        InvalidText: "Check the text length and complete every required field.",
      };
      return (
        messages[String(current.data.errorName)] ??
        `Contract rejected the request (${String(current.data.errorName)}).`
      );
    }
  }
  const shortMessage =
    "shortMessage" in error ? String(error.shortMessage) : error.message;
  if (/rejected|denied/i.test(shortMessage))
    return "Wallet request was declined.";
  if (
    /RPC|HTTP request|timed out|fetch|node is unavailable/i.test(shortMessage)
  )
    return "The blockchain node could not be reached. Check that the demo is running.";
  return shortMessage;
}
