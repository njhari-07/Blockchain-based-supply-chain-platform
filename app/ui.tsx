"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  Box,
  ChevronRight,
  CircleAlert,
  Fingerprint,
  LayoutGrid,
  Link2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  encodeFunctionData,
  formatEther,
  getContractError,
  isAddress,
  zeroHash,
  type Address,
  type ContractFunctionArgs,
  type ContractFunctionName,
  type EIP1193Provider,
  type Hex,
} from "viem";
import { hardhat } from "viem/chains";
import { abi } from "../generated/abi";
import Brand from "./brand";
import {
  Evidence,
  HandoffPanel,
  ProductLabel,
  ProductSummary,
  Timeline,
} from "./panels";
import {
  demoId,
  errorMessage,
  ledger,
  listProducts,
  loadDeployment,
  loadProduct,
  localRpc,
  makeReader,
  makeWallet,
  normalizeId,
  productKey,
  roleKey,
  roles,
  short,
  validId,
  type Deployment,
  type Journey,
  type Role,
} from "./ledger";
import { observeWalletProvider } from "./wallet-provider";

type WriteName = ContractFunctionName<typeof abi, "nonpayable">;
type WriteCall = {
  [Name in WriteName]: {
    abi: typeof abi;
    functionName: Name;
    args: ContractFunctionArgs<typeof abi, "nonpayable", Name>;
  };
}[WriteName];
type Tx = {
  phase: "wallet" | "submitted" | "confirmed" | "error";
  text: string;
  hash?: Hex;
};
type Registry = Awaited<ReturnType<typeof listProducts>>;
const testEthFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 8,
});

export default function LedgerApp({
  mode,
}: {
  mode: "operations" | "customer";
}) {
  const ops = mode === "operations";
  const reader = useMemo(() => makeReader(), []);
  const [deployment, setDeployment] = useState<Deployment>();
  const [setupError, setSetupError] = useState("");
  const [account, setAccount] = useState<Address>();
  const [chainId, setChainId] = useState(0);
  const [walletRoles, setWalletRoles] = useState<string[]>([]);
  const [walletBalance, setWalletBalance] = useState<{
    address: Address;
    wei: bigint;
  }>();
  const [walletError, setWalletError] = useState("");
  const [walletProvider, setWalletProvider] = useState<EIP1193Provider>();
  const walletDiscovery =
    useRef<ReturnType<typeof observeWalletProvider>>(null);
  const [registry, setRegistry] = useState<Registry>([]);
  const [registryFilter, setRegistryFilter] = useState("");
  const [selected, setSelected] = useState(ops ? demoId : "");
  const [lookup, setLookup] = useState("");
  const [view, setView] = useState<{
    id: string;
    journey?: Journey;
    error?: string;
  }>();
  const [panel, setPanel] = useState<"record" | "register" | "participants">(
    "record",
  );
  const [revision, setRevision] = useState(0);
  const [tx, setTx] = useState<Tx>();
  const busy = tx?.phase === "wallet" || tx?.phase === "submitted";
  const wrongNetwork = Boolean(account && chainId !== hardhat.id);
  const testEth =
    !wrongNetwork && walletBalance && walletBalance.address === account
      ? formatEther(walletBalance.wei)
      : undefined;
  const current = view?.id === selected ? view : undefined;
  const journey = current?.journey;
  const roleDeployment =
    panel === "record" ? (journey?.deployment ?? deployment) : deployment;
  const customerUrl = selected
    ? `/track?id=${encodeURIComponent(selected)}`
    : "/track";

  const readSetup = useCallback(async () => {
    try {
      const deploy = await loadDeployment();
      if ((await reader.getChainId()) !== deploy.chainId)
        throw new Error(
          "The node is running a different chain from the deployment.",
        );
      setDeployment(deploy);
      setSetupError("");
    } catch (error) {
      setSetupError(errorMessage(error));
    }
  }, [reader]);

  useEffect(() => {
    void readSetup();
  }, [readSetup]);
  useEffect(() => {
    const id = normalizeId(
      new URLSearchParams(window.location.search).get("id") ?? "",
    );
    if (id) {
      setSelected(id);
      setLookup(id);
    }
  }, []);

  useEffect(() => {
    if (!ops || !deployment) return;
    let active = true;
    void listProducts(reader, deployment).then(
      (items) => {
        if (active) setRegistry(items);
      },
      (error) => {
        if (active) setSetupError(errorMessage(error));
      },
    );
    return () => {
      active = false;
    };
  }, [ops, reader, deployment, revision]);

  useEffect(() => {
    if (!deployment || !selected) return;
    if (!validId(selected)) {
      setView({
        id: selected,
        error: "Enter a product ID with 3–24 letters, numbers or hyphens.",
      });
      return;
    }
    let active = true;
    let timeout: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const journey = await loadProduct(reader, deployment!, selected);
        if (active) setView({ id: selected, journey });
      } catch (error) {
        if (active) setView({ id: selected, error: errorMessage(error) });
      } finally {
        if (active) timeout = setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [deployment, reader, selected, revision]);

  useEffect(() => {
    if (!ops) return;
    const discovery = observeWalletProvider(window, (provider) => {
      setAccount(undefined);
      setChainId(0);
      setWalletProvider(provider);
      setWalletError("");
    });
    walletDiscovery.current = discovery;
    return () => {
      discovery.stop();
      walletDiscovery.current = null;
    };
  }, [ops]);

  useEffect(() => {
    const provider = walletProvider;
    if (!provider) return;
    let active = true;
    const changeAccounts = (accounts: Address[]) => {
      if (active) {
        setAccount(accounts[0]);
        setWalletError("");
      }
    };
    const changeChain = (value: Hex) => {
      if (active) setChainId(Number(value));
    };
    provider.on("accountsChanged", changeAccounts);
    provider.on("chainChanged", changeChain);
    void provider
      .request({ method: "eth_accounts" })
      .then(changeAccounts, () => {});
    void provider
      .request({ method: "eth_chainId" })
      .then(changeChain, () => {});
    return () => {
      active = false;
      provider.removeListener("accountsChanged", changeAccounts);
      provider.removeListener("chainChanged", changeChain);
    };
  }, [walletProvider]);

  useEffect(() => {
    setWalletRoles([]);
    if (!roleDeployment || !account || wrongNetwork) return;
    let active = true;
    const names = ["Administrator", ...roles];
    void Promise.all(
      [zeroHash, ...roles.map(roleKey)].map((key) =>
        reader.readContract({
          ...ledger(roleDeployment),
          functionName: "hasRole",
          args: [key, account],
        }),
      ),
    ).then(
      (flags) => {
        if (active) setWalletRoles(names.filter((_, index) => flags[index]));
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [roleDeployment, reader, account, wrongNetwork, revision]);

  useEffect(() => {
    if (!deployment || !account || wrongNetwork) return;
    let active = true;
    void reader.getBalance({ address: account }).then(
      (wei) => {
        if (active) setWalletBalance({ address: account, wei });
      },
      () => {
        if (active) setWalletBalance(undefined);
      },
    );
    return () => {
      active = false;
    };
  }, [deployment, reader, account, wrongNetwork, revision]);

  function select(value: string) {
    const id = normalizeId(value);
    if (!id) return;
    setSelected(id);
    setLookup(id);
    setPanel("record");
    if (!busy) setTx(undefined);
    window.history.replaceState(
      null,
      "",
      `${ops ? "/operations" : "/track"}?id=${encodeURIComponent(id)}`,
    );
    setRevision((version) => version + 1);
  }

  async function connect() {
    setWalletError("");
    if (!["127.0.0.1", "localhost"].includes(window.location.hostname))
      return setWalletError(
        "Open Operations on the laptop at 127.0.0.1 to sign a local transaction.",
      );
    let provider = walletDiscovery.current?.refresh();
    if (!provider) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      provider = walletDiscovery.current?.refresh();
    }
    if (!provider)
      return setWalletError(
        "Enable MetaMask and allow it to access this site in your browser’s extension settings. Reload, then try again.",
      );
    try {
      const [address] = await provider.request({
        method: "eth_requestAccounts",
      });
      let network = await provider.request({ method: "eth_chainId" });
      if (Number(network) !== hardhat.id) {
        try {
          await provider.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: "0x7a69" }],
          });
        } catch (error) {
          if (!(
            typeof error === "object" &&
            error &&
            "code" in error &&
            error.code === 4902
          ))
            throw error;
          await provider.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: "0x7a69",
                chainName: "TraceLedger Local",
                rpcUrls: [localRpc],
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
              },
            ],
          });
          await provider.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: "0x7a69" }],
          });
        }
        network = await provider.request({ method: "eth_chainId" });
      }
      setAccount(address);
      setChainId(Number(network));
    } catch (error) {
      setWalletError(errorMessage(error));
    }
  }

  async function transact(
    call: WriteCall,
    nextId?: string,
    target = deployment,
  ) {
    if (!account || !target || busy) return;
    const provider = walletProvider;
    if (!provider || wrongNetwork)
      return setTx({
        phase: "error",
        text: "Switch MetaMask to the TraceLedger local network first.",
      });
    try {
      setTx({ phase: "wallet", text: "Check the transaction in MetaMask." });
      const data = encodeFunctionData(call);
      try {
        await reader.call({
          to: target.address,
          account,
          data,
          blockTag: "pending",
        });
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        throw getContractError(error, {
          ...ledger(target),
          sender: account,
          functionName: call.functionName,
          args: call.args,
        });
      }
      const wallet = makeWallet(provider);
      const hash = await wallet.sendTransaction({
        account,
        chain: hardhat,
        to: target.address,
        data,
      });
      setTx({
        phase: "submitted",
        text: "Transaction submitted. Waiting for a receipt…",
        hash,
      });
      const receipt = await reader.waitForTransactionReceipt({
        hash,
        timeout: 40_000,
        pollingInterval: 700,
        checkReplacement: false,
      });
      if (receipt.status !== "success")
        throw new Error("The transaction was mined but reverted.");
      if (nextId) select(nextId);
      setRevision((value) => value + 1);
      setTx({
        phase: "confirmed",
        text: `Confirmed in block ${receipt.blockNumber}`,
        hash,
      });
    } catch (error) {
      setTx({ phase: "error", text: errorMessage(error) });
    }
  }

  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const id = normalizeId(String(data.get("labelId")));
    const name = String(data.get("name")).trim();
    const batch = String(data.get("batch")).trim();
    if (!validId(id) || !name || !batch)
      return setTx({
        phase: "error",
        text: "Enter a valid product ID, name and batch.",
      });
    void transact(
      { abi, functionName: "registerProduct", args: [id, name, batch] },
      id,
    );
  }

  function setParticipant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const address = String(data.get("address")).trim();
    const role = data.get("role") as Role;
    if (!isAddress(address) || !roles.includes(role))
      return setTx({
        phase: "error",
        text: "Enter a valid Ethereum wallet address and role.",
      });
    void transact({
      abi,
      functionName: "grantRole",
      args: [roleKey(role), address],
    });
  }

  const latestEvidence = journey?.logs.find(
    (entry) =>
      entry.eventName === "HandoffOffered" ||
      entry.eventName === "ReturnOffered",
  );
  const filtered = registry.filter((item) =>
    `${item.labelId} ${item.name}`
      .toLowerCase()
      .includes(registryFilter.trim().toLowerCase()),
  );

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <nav aria-label="Main navigation">
            <Link
              className={ops ? "top-active" : ""}
              href="/operations"
              aria-current={ops ? "page" : undefined}
            >
              <LayoutGrid size={15} /> Operations
            </Link>
            <Link
              className={!ops ? "top-active" : ""}
              href={customerUrl}
              aria-current={!ops ? "page" : undefined}
            >
              <Search size={15} /> Track a product
            </Link>
          </nav>
          {ops ? (
            <button className="button wallet" onClick={() => void connect()}>
              <Wallet size={17} />
              {account
                ? wrongNetwork
                  ? "Switch network"
                  : short(account)
                : "Connect wallet"}
            </button>
          ) : (
            <span className="public-view">
              <ShieldCheck size={16} /> Public tracker
            </span>
          )}
        </div>
      </header>

      <div className={ops ? "operations-shell" : "customer-shell"}>
        {ops && (
          <aside className="sidebar">
            <div className="sidebar-top">
              <div className="sidebar-heading">
                <LayoutGrid size={16} />
                <h2>Registry</h2>
                <span>{registry.length}</span>
              </div>
              <label className="filter">
                <Search size={16} />
                <input
                  aria-label="Filter product registry"
                  placeholder="Filter products"
                  value={registryFilter}
                  onChange={(event) => setRegistryFilter(event.target.value)}
                />
              </label>
              <ul className="registry-list">
                {filtered.map((item) => (
                  <li key={item.id}>
                    <button
                      className={
                        panel === "record" && selected === item.labelId
                          ? "selected"
                          : ""
                      }
                      onClick={() => select(item.labelId)}
                    >
                      <Box size={16} />
                      <span>
                        <strong>{item.labelId}</strong>
                        <small>{item.name}</small>
                      </span>
                      <ChevronRight size={14} />
                    </button>
                  </li>
                ))}
              </ul>
              {registry.length > 0 && filtered.length === 0 && (
                <p className="small subtle">No matching products.</p>
              )}
              <button
                className={`button registry-button ${panel === "register" ? "open" : ""}`}
                onClick={() => {
                  setPanel("register");
                  if (!busy) setTx(undefined);
                }}
              >
                <Plus size={17} /> Register product
              </button>
              {walletRoles.includes("Administrator") && (
                <button
                  className="button registry-button"
                  onClick={() => {
                    setPanel("participants");
                    if (!busy) setTx(undefined);
                  }}
                >
                  <ShieldCheck size={16} /> Assign participant
                </button>
              )}
            </div>
            <div className="sidebar-network">
              <div>
                <i className={setupError ? "offline" : ""} />
                <strong>
                  {setupError
                    ? "Node unavailable"
                    : deployment
                      ? "Local Ethereum"
                      : "Connecting to node"}
                </strong>
              </div>
              {deployment && (
                <details>
                  <summary>Chain {deployment.chainId} · Hardhat</summary>
                  <code className="hash">{deployment.address}</code>
                </details>
              )}
            </div>
          </aside>
        )}

        <main className="main">
          <div className="breadcrumbs">
            <span>TraceLedger</span>
            <ChevronRight size={13} />
            <span>{ops ? "Operations" : "Customer tracking"}</span>
          </div>
          <div className="page-heading">
            <div>
              <h1>
                {ops
                  ? panel === "register"
                    ? "Register product"
                    : panel === "participants"
                      ? "Assign participant"
                      : "Product registry"
                  : "Track a product"}
              </h1>
              <p>
                {ops
                  ? panel === "record"
                    ? "Manage product custody and check the on-chain journey."
                    : panel === "register"
                      ? "Add a product to the blockchain with a manufacturer wallet."
                      : "Grant a supply-chain role to an organization’s wallet."
                  : "Use the ID on your product label to view its custody history and verify evidence."}
              </p>
            </div>
            {ops && panel === "record" && (
              <button
                className="button ghost refresh"
                onClick={() => {
                  setRevision((value) => value + 1);
                  if (setupError) void readSetup();
                }}
              >
                <RefreshCw size={16} /> Refresh
              </button>
            )}
          </div>
          {!ops && (
            <form
              className="card lookup"
              onSubmit={(event) => {
                event.preventDefault();
                select(lookup);
              }}
            >
              <label>
                <span className="sr-only">Product ID</span>
                <Search size={18} />
                <input
                  value={lookup}
                  onChange={(event) => setLookup(event.target.value)}
                  placeholder="Product ID, e.g. TL-COF-1042"
                  maxLength={24}
                  required
                />
              </label>
              <button className="button primary">
                Track product <ArrowRight size={16} />
              </button>
            </form>
          )}
          {!ops && !selected && (
            <button className="text-button" onClick={() => select(demoId)}>
              View sample product <ArrowRight size={15} />
            </button>
          )}
          {setupError && (
            <p role="alert" className="notice danger">
              <CircleAlert size={17} />
              {setupError}{" "}
              <button className="text-button" onClick={() => void readSetup()}>
                Retry
              </button>
            </p>
          )}
          {ops && walletError && (
            <p role="alert" className="notice danger">
              <CircleAlert size={17} />
              {walletError}
            </p>
          )}
          {ops && account && (
            <p className="wallet-context">
              <Wallet size={15} />{" "}
              <span>
                {wrongNetwork
                  ? "Wrong network · switch MetaMask to TraceLedger Local"
                  : walletRoles.length
                    ? `${walletRoles.join(", ")} wallet`
                    : "Connected wallet · no assigned role"}
              </span>
              {testEth !== undefined && (
                <span className="wallet-balance" title={`${testEth} ETH`}>
                  {testEthFormatter.format(Number(testEth))} ETH
                </span>
              )}
            </p>
          )}
          {ops && tx && (
            <div
              className={`notice ${tx.phase === "error" ? "danger" : tx.phase === "confirmed" ? "good" : "warning"}`}
              role={tx.phase === "error" ? "alert" : "status"}
            >
              <Link2 size={16} />
              <span>
                {tx.text}
                {tx.hash && <code className="hash">{tx.hash}</code>}
              </span>
            </div>
          )}

          {ops && panel === "register" && (
            <section className="card management-card">
              <form className="action-form" onSubmit={register}>
                <label>
                  Product ID
                  <input
                    name="labelId"
                    placeholder="TL-COF-1046"
                    minLength={3}
                    maxLength={24}
                    required
                  />
                </label>
                <label>
                  Product name
                  <input
                    name="name"
                    placeholder="Arabica Coffee · 250 g"
                    maxLength={80}
                    required
                  />
                </label>
                <label>
                  Batch code
                  <input
                    name="batch"
                    placeholder="COF-DEC-046"
                    maxLength={40}
                    required
                  />
                </label>
                <button
                  className="button primary"
                  disabled={
                    busy ||
                    wrongNetwork ||
                    !walletRoles.includes("Manufacturer")
                  }
                >
                  Register on chain <ArrowRight size={16} />
                </button>
                {!walletRoles.includes("Manufacturer") && (
                  <p className="small subtle">
                    Connect a manufacturer wallet to register.
                  </p>
                )}
              </form>
            </section>
          )}

          {ops && panel === "participants" && (
            <section className="card management-card">
              <form className="action-form" onSubmit={setParticipant}>
                <label>
                  Organization wallet
                  <input name="address" placeholder="0x…" required />
                </label>
                <label>
                  Supply-chain role
                  <select name="role">
                    {roles.map((role) => (
                      <option key={role}>{role}</option>
                    ))}
                  </select>
                </label>
                <button
                  className="button primary"
                  disabled={
                    busy ||
                    wrongNetwork ||
                    !walletRoles.includes("Administrator")
                  }
                >
                  Grant role <ArrowRight size={16} />
                </button>
              </form>
            </section>
          )}

          {panel === "record" && selected && !journey && !setupError && (
            <p
              className={`notice ${current?.error ? "danger" : ""}`}
              role={current?.error ? "alert" : "status"}
            >
              {current?.error ?? "Reading the blockchain…"}
            </p>
          )}

          {journey && deployment && panel === "record" && (
            <div className="record-layout">
              <div className="record-primary">
                <ProductSummary
                  journey={journey}
                  deployment={journey.deployment}
                />
                {ops && (
                  <HandoffPanel
                    key={`${selected}:${journey.offer.number}:${journey.product.stage}:${journey.product.disputed}`}
                    journey={journey}
                    deployment={journey.deployment}
                    account={wrongNetwork ? undefined : account}
                    busy={busy}
                    submit={async (name, values) => {
                      const id = productKey(selected);
                      const number = journey.offer.number;
                      const send = (call: WriteCall) =>
                        transact(call, undefined, journey.deployment);
                      switch (name) {
                        case "updateStatus":
                          return send({
                            abi,
                            functionName: name,
                            args: [id, values.stage!],
                          });
                        case "transferCustody":
                        case "offerReturn": {
                          const now = BigInt(Math.floor(Date.now() / 1000));
                          const start =
                            now > journey.blockTimestamp
                              ? now
                              : journey.blockTimestamp;
                          if (name === "offerReturn")
                            return send({
                              abi,
                              functionName: name,
                              args: [
                                id,
                                start + values.deadline!,
                                values.hash!,
                                values.text!,
                              ],
                            });
                          return send({
                            abi,
                            functionName: name,
                            args: [
                              id,
                              values.recipient!,
                              start + values.deadline!,
                              values.hash!,
                            ],
                          });
                        }
                        case "resolveDispute":
                          return send({
                            abi,
                            functionName: name,
                            args: [id, values.text!],
                          });
                        case "rejectCustody":
                          return send({
                            abi,
                            functionName: name,
                            args: [id, number, values.text!],
                          });
                        default:
                          return send({
                            abi,
                            functionName: name,
                            args: [id, number],
                          });
                      }
                    }}
                  />
                )}
                <Timeline
                  journey={journey}
                  reader={reader}
                  deployment={journey.deployment}
                />
              </div>
              <aside className="record-aside">
                {ops && (
                  <ProductLabel
                    key={selected}
                    product={journey.product}
                    labelOrigin={deployment.labelOrigin}
                  />
                )}
                {latestEvidence && (
                  <section
                    className="card evidence-card"
                    aria-labelledby="verify-heading"
                  >
                    <div className="card-title">
                      <div>
                        <h2 id="verify-heading">Verify evidence</h2>
                        <p className="small subtle">
                          {latestEvidence.eventName === "ReturnOffered"
                            ? "Latest return"
                            : "Latest handoff"}{" "}
                          · offer #{latestEvidence.args.number.toString()}
                        </p>
                      </div>
                      <Fingerprint size={19} className="subtle" />
                    </div>
                    <Evidence
                      key={`${selected}:${latestEvidence.args.evidenceHash}`}
                      expected={latestEvidence.args.evidenceHash}
                      example={
                        latestEvidence.args.evidenceHash ===
                        journey.deployment.sampleHash
                      }
                    />
                  </section>
                )}
              </aside>
            </div>
          )}
        </main>
      </div>
    </>
  );
}
