# ![TraceLedger](docs/traceledger-banner.gif)

**Blockchain-based supply-chain tracking**

TraceLedger records who held a product, when they accepted it, and what happened when a shipment was rejected or returned. Manufacturers, distributors, retailers, and couriers sign their actions with separate MetaMask wallets. Customers enter a product ID or scan its QR label to see the journey without a wallet.

[Quick start](#quick-start) · [Live demo](#live-demo) · [Architecture](#architecture) · [Screenshot walkthrough](#screenshot-walkthrough) · [Transaction verification](#transaction-verification) · [Tests](#tests-and-reproducibility)

## Project overview

A shipment can pass through several organizations before it reaches the customer. When each participant keeps a separate record, it can be difficult to establish who accepted a shipment, who reported damage, or which inspection file was available at handoff. TraceLedger gives all participants one recorded sequence of signed actions.

The manufacturer registers a unique product ID and marks the product ready for dispatch. Authorized participants offer and accept custody through distribution, retail, and delivery. They can reject an offer, record a dispute resolution, or return an eligible item to its original manufacturer. Customers can inspect the record by product ID.

The project aims to record who signed each action, prevent unauthorized or out-of-order transfers, and let a customer verify a copy of an inspection file. The model fits individually identified items or shipments, such as a coffee package or a timber consignment. The college demo runs on one local Hardhat development node with synthetic products and demo ETH. It illustrates how multiple participants share contract rules and an audit trail.

## Quick start

### 1. Install prerequisites and clone

Install [Git](https://git-scm.com/install) and [Node.js 24](https://nodejs.org/en/download/archive/v24), which includes npm. Install the [MetaMask extension](https://metamask.io/download/) in a separate browser profile if you want to sign transactions. You can use the customer tracker without MetaMask.

```powershell
git clone https://github.com/njhari-07/Blockchain-based-supply-chain-platform.git
cd Blockchain-based-supply-chain-platform
node --version
npm.cmd --version
```

Use a Node.js version starting with `v24.`. If you used GitHub's **Download ZIP**, extract it and open a terminal in the folder containing `package.json`.

### 2. Install dependencies and start the demo

Run these commands from the project folder in PowerShell.

```powershell
npm.cmd ci
npm.cmd run demo
```

On macOS or Linux, use `npm` in place of `npm.cmd` throughout this README.

Keep the launcher terminal open and wait for Next.js to report that it is ready. Open [TraceLedger](http://127.0.0.1:3000/) and choose **Open workspace**, or go directly to [Operations](http://127.0.0.1:3000/operations). To check the app without a wallet, open the [tracker for TL-COF-1042](http://127.0.0.1:3000/track?id=TL-COF-1042).

The launcher compiles Solidity, starts Hardhat on port 8545, deploys the ledger, assigns participant roles, and seeds the sample journeys with transactions. The web app starts on port 3000. The project uses local dependencies and generates its own deployment metadata. Compilation and the demo can run offline after dependencies are installed. Press `Ctrl+C` in the launcher terminal to stop it. Restarting creates a fresh chain and resets manual changes and historical receipts.

### 3. Connect participant wallets

In a second terminal in the same project folder, run:

```powershell
npm.cmd run wallets
```

The command prints the addresses and publicly known development keys for the Hardhat demo. Open the MetaMask account selector, choose **Add wallet → Import an account**, and paste the private key printed under the role you want. Repeat for each role you want to try. For the quickest signed demo, start with the Retailer and accept the pending offer on `TL-COF-1042`. Keep these demo accounts on the local development network. [MetaMask account import guide](https://support.metamask.com/start/how-to-import-an-account)

The app can request the local network when you connect. To add it manually, enter:

| MetaMask setting | Value |
| --- | --- |
| Network name | TraceLedger Local |
| RPC URL | `http://127.0.0.1:8545` |
| Chain ID | `31337` |
| Currency symbol | ETH |

| Participant | Local demo address | Actions |
| --- | --- | --- |
| Administrator | `0xf39F…2266` | Assign participant roles |
| Manufacturer | `0x7099…79C8` | Register, mark ready for dispatch, offer to a distributor, respond to a return for its own product |
| Distributor | `0x3C44…93BC` | Respond to a manufacturer's offer, offer to a retailer, initiate a return while holding custody |
| Retailer | `0x90F7…b906` | Respond to a distributor's offer, offer to a courier, initiate a return while holding custody |
| Courier | `0x15d3…6A65` | Respond to a retailer's offer, mark delivery, initiate a return before delivery while holding custody |
| Unassigned | `0x9965…A4dc` | Inspect the registry and demonstrate restricted participant actions |

Select a wallet and choose **Connect wallet** in Operations. The dashboard shows its role and local ETH balance. Imported account numbers in the screenshots reflect import order. Use the address to check which role is selected. The balances and gas fees are on the local demo network.

To view the balance in MetaMask, open **Tokens**, filter to **TraceLedger Local**, and select **Ethereum** to see the balance in ETH.

### Troubleshooting

- **Port 3000 or 8545 is busy.** Stop the earlier TraceLedger launcher or another local process using that port before starting the demo.
- **MetaMask appears in the toolbar but TraceLedger cannot find it.** Allow MetaMask access to `http://127.0.0.1:3000` in your browser's extension settings, then reload.
- **The connected wallet has no assigned role.** Select one of the imported demo accounts. Check the displayed address and select **TraceLedger Local** in MetaMask.
- **MetaMask shows a stale nonce after a chain restart.** Select the local demo account and go to **Settings → Advanced → Clear activity and nonce data**.

### Scan a label with a phone

Start the demo with LAN access when you want to scan from a second device.

```powershell
npm.cmd run demo -- --lan
```

Connect both devices to the same private Wi-Fi or hotspot. Open the **Phone tracking** URL printed by the launcher to check connectivity. The label uses the selected LAN address and encodes a link of the form `http://<laptop-ip>:3000/track?id=<product-id>`. A QR with `127.0.0.1` points back to the device scanning it, so use the LAN address for a phone. If the launcher picked the wrong adapter, change **Tracking URL** in the label panel or start with `--label-origin http://<laptop-ip>:3000`. The **Open tracker** and print buttons work on the laptop as well.

If the network blocks devices from reaching each other, use a private hotspot or open the tracker on the presentation laptop.

Only the web app is made accessible on the LAN. Hardhat stays bound to the laptop's loopback address. The customer's browser uses the web app's read-only gateway.

## Demo products

A fresh deployment starts with these sample journeys:

| Product ID | Initial state | Show this during the demo |
| --- | --- | --- |
| `TL-COF-1042` | In Distribution, offer pending to Retailer | Verify the evidence, then sign **Accept custody** as Retailer. Refresh the customer tracker and inspect the new receipt. |
| `TL-COF-1043` | Delivered | Read the journey through courier acceptance and delivery completion. |
| `TL-COF-1044` | Disputed, Distributor still holds custody | Read the retailer's rejection reason and show which participant retains custody. |
| `TL-COF-1045` | Handoff expired, Distributor still holds custody | Show the elapsed cutoff and the sender's option to offer again. |
| `TL-RETURN-1046` | At Retail | Offer a return as Retailer, then switch to the original Manufacturer and accept it. |

For the evidence demo, open **Verify evidence** on `TL-COF-1042` and download the [original CSV](public/evidence/dispatch-log.csv) and [altered CSV](public/evidence/dispatch-log-altered.csv). Select each file in the verifier. The original shows **Matches**. The altered copy shows **Tampered · hash mismatch**. It changes the recorded weight from `250` to `251` with a one-byte edit. Renaming a file leaves its hash unchanged.

## Live demo

### Show a handoff and verify the evidence

1. In **Operations**, select `TL-COF-1042`. The Distributor is still the current custodian while the Retailer considers offer #2.
2. In **Product label**, choose **Open tracker** to open the customer view. Use the print button for a physical label or **Tracking URL → Download QR** to save the QR image. Scan from a phone if the demo is running on the LAN.
3. In **Verify evidence**, choose the original CSV and then the altered CSV. Compare the two verification results before changing the product's state.
4. Connect the **Retailer** wallet. Choose **Accept custody** and confirm in MetaMask. The product moves to **At Retail** after the transaction is confirmed. Refresh the customer tracker to see the change.
5. In **Journey history**, expand **Transaction details** for the acceptance event and show its block, signer, destination contract, and successful receipt.

### Show a rejection, expiry, or delivery

- Open `TL-COF-1044` to see a recorded rejection. The Retailer signed the rejection, and the Distributor still holds custody. To demonstrate a live rejection, use **Reject handoff** on a pending offer as its nominated recipient. The current holder can then select **Record resolution** and offer the shipment again.
- Open `TL-COF-1045` to see an expired offer. Its recipient can no longer respond. A connected account can select **Record expiry**, and the current holder can issue a new offer.
- Open `TL-COF-1043` to show a completed delivery. In a live forward journey, the Courier first accepts the Retailer's offer, then selects **Mark delivered** once delivery is complete.

### Return a product to its manufacturer

1. Open `TL-RETURN-1046` as the **Retailer** and select **Return to manufacturer**.
2. Enter a public reason, choose a deadline, attach an evidence file, and sign **Offer return** in MetaMask. Custody stays with the Retailer while the return is pending.
3. Switch to the original **Manufacturer** account and sign **Accept return**. TraceLedger shows **Returned to manufacturer**. Open the tracker to see the reason, return events, and evidence verification.

The current holder can initiate a return from **In Distribution**, **At Retail**, or **Out for Delivery** on the return-enabled ledger. If the manufacturer rejects the return, the deadline passes, or the sender cancels it, the sender keeps custody and the dispute stays open.

## Architecture

```mermaid
flowchart LR
  Ops["Operations dashboard"] -->|"Request signature"| Wallet["MetaMask participant wallet"]
  Wallet -->|"Signed transaction on loopback RPC"| Node["Hardhat Ethereum node"]
  Node --> Ledger["TraceLedger Solidity contract"]
  QR["QR label / product ID"] --> Track["Customer tracker"]
  Ops -->|"Read state, events, and receipts"| API["Next.js read-only RPC route"]
  Track -->|"Read state, events, and receipts"| API
  API --> Node
  File["Evidence file"] -->|"Compute SHA-256 in the browser"| Ops
  Copy["Customer's copy of the file"] -->|"Compare SHA-256 in the browser"| Track
```

**Write path.** The dashboard encodes the contract call and asks MetaMask for approval. The wallet signs with the selected account's private key and submits to Hardhat. The node executes the contract, which checks the signer, role, custody, stage, and offer rules as applicable. After a successful receipt, the dashboard refreshes state and history. The signer address is the account that authorized the call. The contract address identifies where the call ran.

**Read path.** The browser normalizes the label ID and derives its internal key with Keccak-256. It calls `trackProduct` for current state and queries logs for that product to build the journey history. Block timestamps and transaction receipts come from the same local node. The Next.js gateway forwards a fixed set of read methods. A customer opens the same tracking route by typing an ID or scanning the QR.

**Evidence.** When an operator chooses a file, the browser hashes its bytes with SHA-256. The contract receives the 32-byte hash and includes it in the offer event. The file and filename stay on the device. Keeping the file off-chain avoids the cost of recording all its bytes, while the offer log keeps the digest available even after the offer closes. A customer with a copy computes its hash locally and compares it with the logged digest. A match checks file integrity. The quality of the inspection data depends on the person or system that supplied it. Rejection reasons, return reasons, and resolution notes are visible in the journey, so use public-facing wording.

### Implementation and deployment

| Layer | Tools and responsibility |
| --- | --- |
| Smart contract | Solidity 0.8.33 and OpenZeppelin Contracts 5.6.1 for lifecycle rules, custody, and role checks |
| Local Ethereum | Hardhat 3.24.0 for a development chain with prefunded accounts, blocks, and receipts |
| Compilation | The pinned `solc` npm package emits bytecode and the ABI, which describes how to call the contract and decode events |
| Interface | Next.js 16, React 19, TypeScript, and CSS for the landing page, Operations, and customer tracker |
| Chain integration | viem for reads, writes, and receipt decoding. MetaMask holds the demo signers. |
| Evidence and labels | `@noble/hashes` for browser SHA-256 and `qrcode` for product labels |

| Project path | Contents |
| --- | --- |
| [`contracts/TraceLedger.sol`](contracts/TraceLedger.sol) | Product and offer state, role checks, lifecycle rules, and events |
| [`app/operations/`](app/operations/) and [`app/track/`](app/track/) | Participant dashboard and customer lookup |
| [`app/ledger.ts`](app/ledger.ts) and [`app/api/rpc/route.ts`](app/api/rpc/route.ts) | Contract integration, history assembly, evidence hashing, and the read-only gateway |
| [`scripts/`](scripts/) and [`hardhat.config.ts`](hardhat.config.ts) | Compile, launch, seed, and configure the local network |
| [`tests/`](tests/) | Contract, evidence, and wallet-provider tests |
| [`docs/screenshots/`](docs/screenshots/) and [`public/evidence/`](public/evidence/) | Walkthrough captures and the sample files |

The launcher writes the active contract address, deployment block, participant addresses, and label origin to `public/deployment.json`. The ABI, bytecode, and deployment metadata are generated locally. The lockfile pins the npm dependency tree for another machine.

### Contract design

A product record holds the label ID, name, batch, stage, current custodian, dispute status, and last offer number. An open offer stores its recipient, deadline, number, and evidence hash. A return-enabled ledger also records the original manufacturer and whether the open offer is a return.

```text
Manufactured → Ready for Dispatch → In Distribution → At Retail → Out for Delivery → Delivered
                                         │               │              │
                                         └───────────────┴──────────────┘
                                                   Accepted return
                                                          ↓
                                              Returned to manufacturer
```

| Contract function | State change and audit event |
| --- | --- |
| `registerProduct(labelId, name, batch)` | A Manufacturer registers a unique ID and becomes its first custodian. Emits `ProductRegistered`. |
| `updateStatus(id, stage)` | The current Manufacturer marks dispatch readiness, or the current Courier records delivery. Emits `StatusUpdated`. |
| `transferCustody(id, recipient, deadline, evidenceHash)` | The current holder proposes a transfer to an address authorized for the next role. Emits `HandoffOffered`. |
| `acceptCustody(id, offerNumber)` | The nominated recipient takes custody before the cutoff. A forward acceptance advances the stage and emits `HandoffAccepted`. A manufacturer acceptance sets `Returned` and emits `ReturnAccepted`. |
| `rejectCustody(id, offerNumber, reason)` | The nominated recipient closes the open offer with a reason and flags the record as disputed. The sender keeps custody. Emits `HandoffRejected` or `ReturnRejected`. |
| `resolveDispute(id, note)` | The current custodian records the resolution and clears the dispute. Emits `DisputeResolved`. |
| `cancelCustody(id, offerNumber)` / `expireCustody(id, offerNumber)` | The current holder can cancel a live offer. Anyone can record an elapsed offer. Separate cancellation and expiry events are emitted for handoffs and returns. |
| `offerReturn(id, deadline, evidenceHash, reason)` | The Distributor, Retailer, or Courier holding an eligible product offers it to its original manufacturer. Emits `ReturnOffered`. |
| `trackProduct(id)` / `trackReturn(id)` | Read the product, offer, and, on the return-enabled ledger, original manufacturer and return indicator. |

The contract uses the current block timestamp for expiry. The receiver can respond only before the deadline, and an offer number ties a response to one particular proposal. An active offer blocks a second offer. A current holder can replace an expired offer, and the contract records the expiry. Forward offers are blocked during a dispute. The holder can record a resolution to resume forward movement or offer an eligible return. A rejected, cancelled, or expired return leaves the item with the sender and the dispute open.

```mermaid
sequenceDiagram
  participant S as Current custodian
  participant C as TraceLedger contract
  participant R as Nominated recipient
  S->>C: Offer custody with a deadline and evidence hash
  Note over C: The sender keeps custody while the offer is pending
  alt Recipient accepts before the deadline
    R->>C: Accept this offer number
    Note over C: Assign custody and update the stage
  else Recipient rejects before the deadline
    R->>C: Reject this offer number with a reason
    Note over C: Flag the dispute and keep custody with the sender
  else Deadline passes
    Note over C: Acceptance and rejection are blocked
  end
```

## Screenshot walkthrough

The captures are from a live run on local chain **31337**. The teak shipment `TL-COF-100` shows forward handoffs and a dispute. The coffee shipment `TL-RETURN-1046` shows a manufacturer return on the later deployment. Use the seeded examples above to reproduce the workflows on a fresh chain.

### 1. Register the product

**01 · Fill the registration form.** The Manufacturer enters `TL-COF-100`, `Teak Wood-1 tonne`, and batch `COD-DEC-26`. The form collects the on-chain label and metadata.

![Manufacturer fills in product ID, name, and batch](docs/screenshots/01-register-product.png)

**02 · Review the transaction in MetaMask.** Clicking **Register on chain** requests a call to `registerProduct`. The wallet displays the local network, destination contract, and estimated fee. The request is awaiting the Manufacturer's signature in this capture.

![MetaMask asks the manufacturer to confirm registration](docs/screenshots/02-wallet-confirmation.png)

**03 · Confirm registration.** In block **4065**, the contract checked the Manufacturer role and the ID's uniqueness, saved the metadata and manufacturer address, and emitted `ProductRegistered`. The product appears as **Manufactured**, with its first custodian and QR label.

![Confirmed registration with manufactured status and a QR label](docs/screenshots/03-product-registered.png)

### 2. Dispatch and transfer to the distributor

**04 · Mark ready for dispatch.** The Manufacturer calls `updateStatus`. Block **4088** records **Ready for Dispatch** with the Manufacturer still holding custody. The dashboard now pre-fills the demo Distributor address. The **Recipient wallet** field identifies the intended next holder, and the contract checks its Distributor role.

![Ready for Dispatch and the distributor recipient field](docs/screenshots/04-ready-for-dispatch.png)

**05 · Choose the dispatch evidence.** The Manufacturer selects the sample CSV. The browser computes its SHA-256 digest. Choosing the file is a local action. Clicking **Offer handoff** and confirming in MetaMask commits the digest along with the wallet address and deadline.

![File picker selecting the dispatch-log CSV](docs/screenshots/05-choose-evidence.png)

**06 · Wait for the Distributor.** Block **4195** records `HandoffOffered` for offer **#1**. The active wallet in the capture is the Distributor, so the response buttons are visible. The signed offer came from the Manufacturer, who still holds custody.

![Pending offer to the distributor while the manufacturer retains custody](docs/screenshots/06-distributor-handoff-pending.png)

**07 · Accept custody.** The Distributor's signature on `acceptCustody` was confirmed in block **4238**. The contract cleared offer #1, assigned the Distributor, advanced the stage to **In Distribution**, and emitted `HandoffAccepted`. The earlier registration receipt remains visible in the history, with the Manufacturer as its signer even though the active wallet is now the Distributor.

![Journey history after distributor acceptance with the registration receipt expanded](docs/screenshots/07-distributor-accepts.png)

### 3. Receive at retail, then reject the courier handoff

**08 · Accept as Retailer.** The Distributor offered custody to the Retailer in block **4255**. The Retailer accepted offer **#2** in block **4265**. The product moved to **At Retail**, and the dashboard prepared the next handoff to the Courier.

![Retailer holds custody after accepting offer two](docs/screenshots/08-retailer-accepts.png)

**09 · Enter a rejection reason as Courier.** The Retailer created offer **#3** in block **4276**. The selected Courier enters the public reason “the product is damaged.” The product is still **Handoff pending** while the form awaits submission.

![Courier entering a reason for rejecting the retailer's offer](docs/screenshots/09-courier-rejection-form.png)

**10 · Confirm rejection.** In block **4296**, `rejectCustody` confirmed the Courier was the nominated recipient, closed the offer, and logged `HandoffRejected` with the reason. The product became **Disputed**, with **At Retail** as its last completed stage. The Retailer kept custody because the Courier never accepted offer #3. Earlier in the chain, a Retailer's rejection of a Distributor's offer would leave custody with the Distributor.

![Disputed shipment with retailer custody and the courier's rejection receipt](docs/screenshots/10-handoff-rejected.png)

### 4. Record the dispute resolution

**11 · Write the resolution.** The Retailer switches back to the wallet that still holds the teak shipment. In the resolution form, the Retailer records “will resend the package to the manufacturer.”

![Retailer enters a corrective action for the disputed shipment](docs/screenshots/11-resolution-form.png)

**12 · Confirm the resolution.** In block **4386**, `resolveDispute` cleared the dispute and emitted `DisputeResolved`. The resolution note is part of the history. Custody stayed with the Retailer, and the previous rejection remained visible.

![Journey history showing the resolution and earlier rejection](docs/screenshots/12-dispute-resolved.png)

### 5. Return a retail product to its manufacturer

**13 · Open the return action.** The Retailer opens `TL-RETURN-1046`, an Arabica coffee record already **At Retail** on the return-enabled ledger. **Return to manufacturer** is available to the current custodian.

![Return action for the coffee product at retail](docs/screenshots/13-return-action.png)

**14 · Prepare the return.** The dashboard shows the original manufacturer's wallet from the product record. The Retailer enters the public reason “product defected,” chooses a 24-hour deadline, and attaches evidence. `offerReturn` uses the original manufacturer as the recipient and records the file's digest.

![Return form with original manufacturer, public reason, deadline, and evidence hash](docs/screenshots/14-return-form.png)

**15 · Review the pending return as Manufacturer.** In block **4773**, the Retailer's transaction emitted `ReturnOffered` for offer **#3**. The Manufacturer is now connected and can accept or reject the offer. The Retailer remains the current custodian pending that response.

![Manufacturer can accept or reject the pending return while retailer retains custody](docs/screenshots/15-return-pending.png)

**16 · Accept the return.** The Manufacturer calls `acceptCustody` on the return offer. In block **4785**, the contract moved custody back to the original Manufacturer, cleared the dispute and offer, and emitted `ReturnAccepted`. TraceLedger shows **Returned to manufacturer** and keeps the earlier retail milestones visible.

![Completed return with manufacturer custody and the return events](docs/screenshots/16-return-accepted.png)

The teak record was registered on the original deployment. A fresh demo starts directly on the return-enabled ledger. If you are continuing an older running demo, use `npm.cmd run enable-returns` to deploy the return-enabled contract alongside the original. Refresh the workspace to register new products on the new contract. Existing IDs and QR links still open their original records, which support forward handoffs.

## Transaction verification

Open **Journey history → Transaction details** on any recorded event. The panel shows the transaction hash, block number, signer, contract address, receipt status, and gas used. The table below captures four transactions from the live run, cross-checked against the local node.

| Result | Block | Signer | Receipt | Gas used |
| --- | ---: | --- | --- | ---: |
| `ProductRegistered` for teak | 4065 | Manufacturer `0x7099…79C8` | Success | 125,087 |
| `HandoffRejected` for teak | 4296 | Courier `0x15d3…6A65` | Success | 41,880 |
| `ReturnOffered` for coffee | 4773 | Retailer `0x90F7…b906` | Success | 130,475 |
| `ReturnAccepted` for coffee | 4785 | Manufacturer `0x7099…79C8` | Success | 45,244 |

A successful receipt on a rejection means the rejection itself executed successfully. The product panel and event show the corresponding business outcome. Gas measures the computing work charged for the local transaction.

To check a receipt independently, copy a transaction hash from the app and run this in PowerShell while the same chain is running:

```powershell
$hash = '0x3041a4cc27f647ef101592ebb1df2a12a5604fec9d67d68decb72fee13e62efd'
$body = @{
    jsonrpc = '2.0'
    id = 1
    method = 'eth_getTransactionReceipt'
    params = @($hash)
} | ConvertTo-Json

$receipt = (Invoke-RestMethod -Uri 'http://127.0.0.1:8545' -Method Post `
    -ContentType 'application/json' -Body $body).result
$receipt | Select-Object transactionHash, blockNumber, from, to, status, gasUsed
```

The example hash is the captured registration. Use a new hash on a fresh chain. The receipt returns hex values, including status `0x1` for success and block `0xfe1` for 4065. The `logs` field contains the event data. Use `eth_getBlockByNumber` with a hex block number and `false` as the second parameter to inspect that block and list its transaction hashes. The local RPC and the in-app history serve as the transaction verification tools for this deployment. [Ethereum JSON-RPC reference](https://ethereum.org/en/developers/docs/apis/json-rpc/)

## Tests and reproducibility

```powershell
npm.cmd test
npm.cmd run build
```

The contract tests start a separate local chain and cover the full forward journey, duplicate IDs, unauthorized roles, out-of-order handoffs, rejections, the deadline boundary, stale offer numbers, cancellation, role revocation, returns, and preservation of existing records during the second deployment. The evidence test checks the original and altered CSVs byte-for-byte and compares their hashes. Wallet tests cover MetaMask provider discovery and delayed injection.

The captured run shows how custody follows acceptance and how disputes preserve the last confirmed holder. The seeded delivered and expired cases, plus the automated test suite, exercise outcomes beyond the screenshots. The local node is resettable. A deployment shared between real organizations would need durable infrastructure, independent operators, and a process for linking the labeled object to its record.

## Conclusion and future work

TraceLedger makes the last confirmed custodian and the reason for an exception visible in one product history. Participant signatures establish who recorded an action, while evidence hashes let anyone with a file copy check its integrity. The captured return demonstrates that the contract can close the loop with the original manufacturer.

Future work could deploy the contract across independently operated EVM nodes, index large event histories for faster querying, and add authenticated sensor readings for shipments with temperature or humidity requirements. Physical label security would help bind the digital record to the item through repeated handling.

## References and repository

- [TraceLedger source repository](https://github.com/njhari-07/Blockchain-based-supply-chain-platform)
- [Hardhat 3 documentation](https://hardhat.org/docs/getting-started)
- [OpenZeppelin AccessControl documentation](https://docs.openzeppelin.com/contracts/5.x/access-control)
- [Ethereum JSON-RPC documentation](https://ethereum.org/en/developers/docs/apis/json-rpc/)
- [MetaMask local development network setup](https://docs.metamask.com/metamask-connect/evm/guides/best-practices/run-devnet/)
## Contributors

-Naga moksha (https://github.com/moksha-11)