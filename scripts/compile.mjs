import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import solc from "solc";

const require = createRequire(import.meta.url);
const root = new URL("../", import.meta.url);
const source = "contracts/TraceLedger.sol";
const input = {
  language: "Solidity",
  sources: {
    [source]: { content: readFileSync(new URL(source, root), "utf8") },
  },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "cancun",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};
const result = JSON.parse(
  solc.compile(JSON.stringify(input), {
    import: (name) => ({
      contents: readFileSync(require.resolve(name), "utf8"),
    }),
  }),
);
for (const issue of result.errors ?? []) console.error(issue.formattedMessage);
if (result.errors?.some((issue) => issue.severity === "error")) process.exit(1);

const contract = result.contracts[source].TraceLedger;
mkdirSync(new URL("generated/", root), { recursive: true });
writeFileSync(
  new URL("generated/contract.mjs", root),
  `export const abi = ${JSON.stringify(contract.abi)};\nexport const bytecode = '0x${contract.evm.bytecode.object}';\n`,
);
writeFileSync(
  new URL("generated/abi.ts", root),
  `export const abi = ${JSON.stringify(contract.abi, null, 2)} as const;\n`,
);
console.log(`Compiled TraceLedger with ${solc.version()}`);
