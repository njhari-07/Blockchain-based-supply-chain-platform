# TraceLedger

TraceLedger records the journey of an individually identified product through manufacturing, distribution, retail, and delivery. Separate organization wallets sign their own actions. Customers look up the product by ID or scan its label to view the blockchain record.

## Start the demo on Windows

Install Node.js 24 LTS and the official [MetaMask browser extension](https://metamask.io/download/) in a separate browser profile for the demo. Run these commands from the project folder in PowerShell:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run demo -- --lan
```

Open `http://127.0.0.1:3000` on the laptop and choose **Open workspace**, or go straight to `http://127.0.0.1:3000/operations`. Use `npm.cmd run demo` for a loopback-only run. Both modes compile with the bundled npm Solidity compiler, start Hardhat on `127.0.0.1:8545`, deploy the contract, grant the demo roles, and write confirmed demo transactions. Once the dependencies are installed, the laptop demo works without internet access. `Ctrl+C` stops the demo. Starting it again creates a fresh development chain. If MetaMask retains transaction history across resets, clear its activity for the demo network from **Settings → Advanced → Clear activity and nonce data**.

For phone scanning, put the phone and laptop on the same private Wi-Fi or hotspot. Use the printed **Phone tracking** URL to confirm that the phone can reach the laptop. If the launcher picked a VPN or virtual adapter, use **Tracking URL** in the product label panel or set the LAN origin on startup:

```powershell
npm.cmd run demo -- --lan --label-origin http://<laptop-ip>:3000
```

Networks with client isolation may block direct phone-to-laptop access. The **Open tracker** button opens the same wallet-free view on the presentation laptop. The frontend exposes a read-only RPC route to LAN clients; the Hardhat node stays on loopback.

## Set up participant wallets

In a second terminal run `npm.cmd run wallets` for the six **public Hardhat development keys**. Import the demo accounts you need into the separate MetaMask profile. Never use those keys on a live chain or fund them with real cryptocurrency. The dashboard can request the network automatically. For manual setup, use **TraceLedger Local**, chain ID **31337**, RPC URL **`http://127.0.0.1:8545`**, currency **ETH**. Select the imported wallet, then choose **Connect wallet** in Operations. The connected address and on-chain role appear in the dashboard.

If MetaMask opens in your browser toolbar but TraceLedger cannot find it, check MetaMask’s **Site access** setting in your browser’s extension manager. Allow access to `http://127.0.0.1:3000`, reload the dashboard, and retry **Connect wallet**.

Operations shows the connected wallet's live ETH balance on TraceLedger Local beside its role. In MetaMask, open **Tokens**, filter to **TraceLedger Local**, and select **Ethereum** to see the balance in ETH units.

| Account       | Demo capability                                                               |
| ------------- | ----------------------------------------------------------------------------- |
| Administrator | Grants roles through **Assign participant**                                   |
| Manufacturer  | Registers products, marks dispatch readiness, offers custody to a distributor |
| Distributor   | Accepts manufacturer handoffs and offers custody to a retailer                |
| Retailer      | Accepts or rejects distributor handoffs and offers custody to a courier       |
| Courier       | Accepts retailer handoffs and marks delivery                                  |
| Unassigned    | Reads public records and demonstrates that participant actions are restricted |

## Judging walkthrough

1. Open **TL-COF-1042**. The distributor has offered custody to the retailer. Open **Product label → Print** or use the QR download in **Tracking URL**. Scan the label or open the wallet-free tracker beside Operations.
2. In **Verify evidence**, download the original and altered sample files from the visible links. Choose the original in the file picker to see **Matches**, then choose the one-byte edited copy to see **Tampered · hash mismatch**. The file name may differ and plays no part in verification.
3. Select the retailer wallet in MetaMask and choose **Accept custody**. Watch the customer view advance to **At Retail**. Open **Transaction details** under the new event to show the signer, block number, contract address, transaction hash, and receipt status.
4. Open **TL-COF-1044** to show a signed rejection with a public damage reason and retained custody. Open **TL-COF-1045** to show an elapsed deadline. **TL-COF-1043** shows the full journey through delivery and serves as a fallback.

To demonstrate a new rejection live, have the nominated receiver reject a pending offer before its deadline. The current custodian can record the corrective action to resolve the dispute and offer a new handoff. Don’t include private shipment details in a rejection reason or resolution note, since both go into public event logs.

## Rejections and manufacturer returns

- If a retailer rejects an incoming offer, the distributor retains custody. If the retailer had already accepted custody and the courier rejects the next offer, the retailer retains custody. The journey records who rejected the offer and who kept custody.
- From **In Distribution**, **At Retail**, or **Out for Delivery**, the current custodian can choose **Return to manufacturer**, enter a reason, attach evidence, and sign the offer. The recipient is the wallet that originally registered the product.
- The original manufacturer chooses **Accept return** to receive custody. The product then shows **Returned to manufacturer**. If the manufacturer rejects, the offer expires, or the sender cancels it, the sender keeps custody and the dispute stays open.
- Try **TL-RETURN-1046**, which is already at retail. Sign the return as the Retailer and accept it as the Manufacturer. The customer tracker shows the return reason, accepted event, and evidence verification.

A fresh demo has returns enabled. For a running demo built with the original contract, `npm.cmd run enable-returns` deploys the new contract beside the original on the same local chain. Refresh to use the new deployment for new registrations. Existing IDs and QR links continue to show their original records, and those records still support the original forward workflow.

## Architecture

```mermaid
flowchart LR
  Operator[Participant dashboard] -->|Request signature| Wallet[MetaMask demo accounts]
  Wallet -->|Signed transaction over loopback RPC| Node[Hardhat Ethereum node]
  Node --> Contract[Solidity custody contract]
  Customer[Wallet-free customer tracker] -->|Product lookup and receipts| Gateway[Next.js read-only RPC route]
  Operator -->|Read product state and receipts| Gateway
  Gateway --> Node
  File[Selected evidence file] -->|SHA-256 computed in the browser| Operator
  Verification[Customer's copy of evidence] -->|Hash compared in the browser| Customer
```

```mermaid
sequenceDiagram
  participant S as Current custodian
  participant L as TraceLedger contract
  participant R as Nominated receiver
  S->>L: transferCustody(product, receiver, deadline, SHA-256)
  Note over L: Sender retains custody
  alt Accept before deadline
    R->>L: acceptCustody(product, offerNumber)
    Note over L: Advance stage and assign custody in the same transaction
  else Reject before deadline
    R->>L: rejectCustody(product, offerNumber, reason)
    Note over L: Flag dispute and retain current custodian
    S->>L: resolveDispute(product, resolution note)
  else Deadline elapses
    Note over L: Acceptance and rejection revert from the deadline onward
    Note over L: Expiry may be recorded or the custodian can replace the expired offer
  end
```

The contract stores the current product record and outstanding offer. It emits indexed events for registrations, status changes, proposals, acceptances, rejections, cancellations, expiry records, and resolutions. Offer numbers prevent a signature for an earlier offer from acting on its replacement. The current stage and custodian come from `trackProduct`. The browser retrieves the product’s logs through the read-only route and can fetch the receipt by transaction hash.

The contract stores a 32-byte SHA-256 commitment per active offer and emits it in the proposal event, so evidence for earlier offers remains verifiable. The file bytes stay with whoever holds a copy. This keeps them private and avoids the gas cost of storing a file on-chain. A hash match proves byte-for-byte equality with the committed file. The source and accuracy of its contents depend on the participant who supplied it. The inspection CSVs are synthetic demonstration assets.

Run `npm.cmd test` for contract and hash tests on an isolated Hardhat chain. Run `npm.cmd run build` to compile the production frontend. The class demo uses a local Ethereum development network and synthetic shipment records. The dashboard and event views take design cues from [Substrata](https://github.com/praju455/Substrata).

## Hero artwork

The landing-page photograph was generated with the built-in ImageGen tool and saved as `public/images/traceledger-conveyor.webp`.

<details>
<summary>Image prompt</summary>

> Use case: photorealistic-natural. Create an original cinematic web hero photo for TraceLedger, a supply-chain handoff tracking app. A single medium kraft shipping carton with subtle plain black handling markings and blank cream shipping sticker is moving along a dark powered roller conveyor in a real industrial warehouse at night. Wide landscape composition about 16:9, at roller height with a three-quarter front view of the box, carton prominent in center-right, fully visible inside the central 60% for responsive crop. Long metallic rollers and warehouse aisle recede diagonally into perspective, deep graphite shadows, controlled warm golden amber rim lighting and a single amber practical light. Sharp paper and tape texture on the box; slight motion streaks only along rollers and background to convey forward movement. Deep black outer edges, contrast and rich highlights, premium logistics editorial photography, real physical materials, moody but the carton should be immediately readable at screen size. Leave the left quarter dark and low detail. No interface, no text or numbers, no logos, no overlays, no imitation of any website. The carton and conveyor are the heroes.

> Precise local photo edit of the supplied TraceLedger conveyor hero. Edit ONLY the blank off-white rectangular shipping sticker on the front face of the carton, at approximately x 56% to 71%, y 41% to 61%. Keep the exact photo, original landscape crop, carton dimensions, sticker position and size, current handling pictograms, warehouse, lighting, framing, conveyor, and colors. Print the exact words in two lines centered on that existing sticker: first line 'FRAGILE' in large bold black condensed industrial sans serif; second line 'HANDLE WITH CARE' in smaller but bold, legible uppercase black type. Keep both lines inside the sticker with generous margins and match the label's existing perspective, paper grain and warm lighting so it looks like actual black ink printed onto paper. The entire picture should otherwise look the same as the reference. No extra text, graphics or layout changes.

</details>
