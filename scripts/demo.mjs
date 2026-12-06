import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import {
  connectNode,
  deployLedger,
  productKey,
  root,
  seedReturnExample,
  startNode,
  stopChild,
} from "./local-chain.mjs";

const lan = process.argv.includes("--lan");
const flag = process.argv.findIndex((arg) => arg === "--label-origin");
const manualOrigin = flag === -1 ? "" : process.argv[flag + 1];
if (flag !== -1 && !manualOrigin)
  throw new Error("Pass a URL to --label-origin.");
const rpcPort = 8545;
const httpPort = Number(process.env.TRACE_WEB_PORT ?? 3000);
if (!Number.isInteger(httpPort) || httpPort < 1 || httpPort > 65535)
  throw new Error("TRACE_WEB_PORT must be a valid port.");
const host = lan ? "0.0.0.0" : "127.0.0.1";
const lanAddresses = Object.values(networkInterfaces())
  .flat()
  .filter((entry) => entry?.family === "IPv4" && !entry.internal);
const lanCandidates = lanAddresses.map(
  (entry) => `http://${entry.address}:${httpPort}`,
);
const localOrigin = `http://127.0.0.1:${httpPort}`;
const labelOrigin = manualOrigin
  ? new URL(manualOrigin).origin
  : ((lan ? lanCandidates[0] : localOrigin) ?? localOrigin);
const script = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const evidence = await readFile(
  new URL("../public/evidence/dispatch-log.csv", import.meta.url),
);
const evidenceHash = `0x${createHash("sha256").update(evidence).digest("hex")}`;

let node;
let web;
let compiler;
let stopping = false;

async function stop() {
  if (stopping) return;
  stopping = true;
  await Promise.all([stopChild(web), stopChild(node), stopChild(compiler)]);
}

async function checkPort(port, address) {
  const server = createServer();
  try {
    server.listen(port, address);
    await once(server, "listening");
  } catch (error) {
    throw new Error(`Port ${port} is busy or unavailable on ${address}.`, {
      cause: error,
    });
  }
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());

try {
  await Promise.all([
    checkPort(rpcPort, "127.0.0.1"),
    checkPort(httpPort, host),
  ]);
  compiler = spawn(process.execPath, [script("./compile.mjs")], {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
  });
  const [compileCode] = await once(compiler, "exit");
  if (compileCode !== 0)
    throw new Error("Solidity compilation did not complete.");
  node = startNode(rpcPort);
  const ledger = await deployLedger(await connectNode(node, rpcPort));

  const { publicClient, write, manufacturer, distributor, retailer, courier } =
    ledger;
  const deadline = () =>
    publicClient.getBlock().then((block) => block.timestamp + 86_400n);
  const handoff = async (id, from, to, offerNumber) => {
    await write(from, "transferCustody", [
      id,
      to,
      await deadline(),
      evidenceHash,
    ]);
    await write(to, "acceptCustody", [id, BigInt(offerNumber)]);
  };
  for (const [label, name, batch] of [
    ["TL-COF-1042", "Arabica Coffee · 250 g", "COF-DEC-042"],
    ["TL-COF-1043", "Arabica Coffee · 250 g", "COF-DEC-043"],
    ["TL-COF-1044", "Arabica Coffee · 250 g", "COF-DEC-044"],
    ["TL-COF-1045", "Arabica Coffee · 250 g", "COF-DEC-045"],
  ]) {
    const id = productKey(label);
    await write(manufacturer, "registerProduct", [label, name, batch]);
    await write(manufacturer, "updateStatus", [id, 1]);
    await handoff(id, manufacturer, distributor, 1);
    if (label === "TL-COF-1042") {
      await write(distributor, "transferCustody", [
        id,
        retailer,
        await deadline(),
        evidenceHash,
      ]);
    } else if (label === "TL-COF-1043") {
      await handoff(id, distributor, retailer, 2);
      await handoff(id, retailer, courier, 3);
      await write(courier, "updateStatus", [id, 5]);
    } else if (label === "TL-COF-1044") {
      await write(distributor, "transferCustody", [
        id,
        retailer,
        await deadline(),
        evidenceHash,
      ]);
      await write(retailer, "rejectCustody", [
        id,
        2n,
        "Outer carton arrived crushed. Please replace before resending.",
      ]);
    } else {
      await write(distributor, "transferCustody", [
        id,
        retailer,
        (await publicClient.getBlock()).timestamp + 60n,
        evidenceHash,
      ]);
      await publicClient.request({ method: "evm_increaseTime", params: [61] });
      await publicClient.request({ method: "evm_mine", params: [] });
    }
  }
  await seedReturnExample(ledger, evidenceHash);

  await mkdir(new URL("../public/", import.meta.url), { recursive: true });
  await writeFile(
    new URL("../public/deployment.json", import.meta.url),
    JSON.stringify(
      {
        address: ledger.address,
        block: Number(ledger.deployment.blockNumber),
        deploymentHash: ledger.deployment.transactionHash,
        chainId: 31337,
        returnsEnabled: true,
        accounts: {
          admin: ledger.admin,
          manufacturer,
          distributor,
          retailer,
          courier,
        },
        sampleHash: evidenceHash,
        labelOrigin,
      },
      null,
      2,
    ),
  );

  // Keep development-chain time moving even if nobody sends a transaction.
  await publicClient.request({
    method: "evm_setIntervalMining",
    params: [2500],
  });

  const next = script("../node_modules/next/dist/bin/next");
  web = spawn(
    process.execPath,
    [next, "dev", "--hostname", host, "--port", String(httpPort)],
    {
      cwd: root,
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        TRACE_RPC_URL: `http://127.0.0.1:${rpcPort}`,
        TRACE_DEV_HOSTS: lan
          ? lanAddresses.map((entry) => entry.address).join(",")
          : "",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  );
  console.log(
    `TraceLedger home: ${localOrigin}\nOperations: ${localOrigin}/operations`,
  );
  if (lan)
    console.log(
      `Phone tracking: ${labelOrigin}/track?id=TL-COF-1042\nLAN choices: ${lanCandidates.join(", ") || "none"}`,
    );
  await Promise.race([once(web, "exit"), once(node, "exit")]);
  if (!stopping)
    throw new Error("A TraceLedger demo process stopped unexpectedly.");
} finally {
  await stop();
}
