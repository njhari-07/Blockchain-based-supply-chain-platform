import { mnemonicToAccount } from "viem/accounts";
import { bytesToHex } from "viem";

// Hardhat's publicly known default mnemonic. Use these accounts only on localhost.
const phrase = "test test test test test test test test test test test junk";
const roles = [
  "Administrator",
  "Manufacturer",
  "Distributor",
  "Retailer",
  "Courier",
  "Unassigned",
];
console.log(
  "Public development keys. Import only in a separate MetaMask demo profile.",
);
for (const [addressIndex, role] of roles.entries()) {
  const account = mnemonicToAccount(phrase, { addressIndex });
  console.log(
    `${role}\n  ${account.address}\n  ${bytesToHex(account.getHdKey().privateKey)}\n`,
  );
}
