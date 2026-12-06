import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  stringToHex,
  zeroAddress,
} from "viem";
import { hardhat } from "viem/chains";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const productKey = (id) => keccak256(stringToHex(id));
export const roleKeys = [
  "MANUFACTURER_ROLE",
  "DISTRIBUTOR_ROLE",
  "RETAILER_ROLE",
  "COURIER_ROLE",
];

export function startNode(port) {
  const cli = fileURLToPath(
    new URL("../node_modules/hardhat/dist/src/cli.js", import.meta.url),
  );
  const child = spawn(
    process.execPath,
    [
      cli,
      "--network",
      "localDemo",
      "node",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      cwd: root,
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    },
  );
  child.stderr.pipe(process.stderr);
  return child;
}

export async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill();
  await once(child, "exit");
}

export async function connectNode(child, port) {
  const transport = http(`http://127.0.0.1:${port}`, {
    retryCount: 0,
    timeout: 1000,
  });
  const publicClient = createPublicClient({ chain: hardhat, transport });
  const wallet = createWalletClient({ chain: hardhat, transport });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child && child.exitCode !== null)
      throw new Error(`Hardhat exited with code ${child.exitCode}.`);
    try {
      const accounts = await wallet.getAddresses();
      if (accounts.length >= 6) return { publicClient, wallet, accounts };
    } catch {
      // The node has not started listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Hardhat did not open port ${port}.`);
}

export async function deployLedger(connection, previousLedger = zeroAddress) {
  const { abi, bytecode } = await import("../generated/contract.mjs");
  const { wallet, publicClient, accounts } = connection;
  const [admin, manufacturer, distributor, retailer, courier] = accounts;
  const getReceipt = (hash) =>
    publicClient.waitForTransactionReceipt({
      hash,
      pollingInterval: 150,
      checkReplacement: false,
    });
  const deployment = await getReceipt(
    await wallet.deployContract({
      account: admin,
      abi,
      bytecode,
      args: [previousLedger],
    }),
  );
  const address = deployment.contractAddress;
  if (deployment.status !== "success" || !address)
    throw new Error("Contract deployment failed.");

  const base = { address, abi };
  const read = (functionName, args) =>
    publicClient.readContract({ ...base, functionName, args });
  const simulate = (account, functionName, args) =>
    publicClient.simulateContract({ ...base, account, functionName, args });
  const write = async (account, functionName, args) => {
    const { request } = await simulate(account, functionName, args);
    const receipt = await getReceipt(await wallet.writeContract(request));
    if (receipt.status !== "success")
      throw new Error(`Transaction reverted during ${functionName}.`);
    return receipt;
  };
  for (const [index, key] of roleKeys.entries()) {
    await write(admin, "grantRole", [
      keccak256(stringToHex(key)),
      accounts[index + 1],
    ]);
  }
  return {
    ...connection,
    ...base,
    read,
    simulate,
    write,
    admin,
    manufacturer,
    distributor,
    retailer,
    courier,
    deployment,
  };
}

export const returnDemoId = "TL-RETURN-1046";

export async function seedReturnExample(ledger, evidenceHash) {
  const { publicClient, write, manufacturer, distributor, retailer } = ledger;
  const id = productKey(returnDemoId);
  await write(manufacturer, "registerProduct", [
    returnDemoId,
    "Arabica Coffee · Return demo",
    "COF-DEC-046",
  ]);
  await write(manufacturer, "updateStatus", [id, 1]);
  for (const [sender, recipient, offer] of [
    [manufacturer, distributor, 1n],
    [distributor, retailer, 2n],
  ]) {
    const deadline = (await publicClient.getBlock()).timestamp + 86400n;
    await write(sender, "transferCustody", [
      id,
      recipient,
      deadline,
      evidenceHash,
    ]);
    await write(recipient, "acceptCustody", [id, offer]);
  }
}
