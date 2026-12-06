import { open, readFile, rename, rm, writeFile } from "node:fs/promises";
import {
  connectNode,
  deployLedger,
  returnDemoId,
  seedReturnExample,
} from "./local-chain.mjs";

const location = new URL("../public/deployment.json", import.meta.url);
const lockLocation = new URL("../.traceledger-returns.lock", import.meta.url);
const nextLocation = new URL(
  "../.traceledger-deployment-next.json",
  import.meta.url,
);
const lock = await open(lockLocation, "wx");

try {
  const original = await readFile(location, "utf8");
  const previous = JSON.parse(original);
  if (previous.returnsEnabled) {
    console.log(
      "Returns are already enabled for new products on this deployment.",
    );
  } else {
    const connection = await connectNode(null, 8545);
    const { publicClient } = connection;
    const priorReceipt = await publicClient.getTransactionReceipt({
      hash: previous.deploymentHash,
    });
    if (
      previous.chainId !== 31337 ||
      (await publicClient.getChainId()) !== previous.chainId ||
      priorReceipt.contractAddress?.toLowerCase() !==
        previous.address.toLowerCase() ||
      priorReceipt.blockNumber !== BigInt(previous.block) ||
      connection.accounts[0].toLowerCase() !==
        previous.accounts.admin.toLowerCase()
    )
      throw new Error(
        "The running demo chain does not match the original deployment.",
      );

    const ledger = await deployLedger(connection, previous.address);
    await seedReturnExample(ledger, previous.sampleHash);
    const next = {
      address: ledger.address,
      block: Number(ledger.deployment.blockNumber),
      deploymentHash: ledger.deployment.transactionHash,
      chainId: previous.chainId,
      labelOrigin: previous.labelOrigin,
      accounts: previous.accounts,
      sampleHash: previous.sampleHash,
      returnsEnabled: true,
      previous,
    };
    if ((await readFile(location, "utf8")) !== original) {
      throw new Error(
        "The original deployment changed during setup. The registry was left intact.",
      );
    }
    await writeFile(nextLocation, JSON.stringify(next, null, 2));
    await rename(nextLocation, location);
    console.log(`Returns enabled for new products. Try ${returnDemoId}.`);
    console.log(
      `Previous products still use ${previous.address}. New products use ${next.address}.`,
    );
  }
} finally {
  await lock.close();
  await rm(lockLocation, { force: true });
  await rm(nextLocation, { force: true });
}
