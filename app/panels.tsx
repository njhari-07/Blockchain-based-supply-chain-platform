"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  BadgeCheck,
  BookOpenText,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  Link2,
  PackageCheck,
  Printer,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import { toDataURL } from "qrcode";
import { type Address, type Hex, isAddress } from "viem";
import {
  type Deployment,
  type Journey,
  type JourneyLog,
  type Reader,
  addressEqual,
  errorMessage,
  hashFile,
  offerExpired,
  participant,
  returnedStage,
  short,
  stageLabel,
  stages,
  timeLabel,
} from "./ledger";

function eventTitle(event: JourneyLog) {
  switch (event.eventName) {
    case "ProductRegistered":
      return "Product registered";
    case "StatusUpdated":
      return stages[event.args.stage];
    case "HandoffOffered":
      return "Custody handoff offered";
    case "HandoffAccepted":
      return `Custody accepted · ${stages[event.args.stage]}`;
    case "HandoffRejected":
      return "Handoff rejected · Disputed";
    case "HandoffCancelled":
      return "Handoff cancelled";
    case "HandoffExpiredRecorded":
      return "Handoff expired";
    case "DisputeResolved":
      return "Dispute resolved";
    case "ReturnOffered":
      return "Return offered to manufacturer";
    case "ReturnAccepted":
      return "Return accepted · Back with manufacturer";
    case "ReturnRejected":
      return "Return rejected · Disputed";
    case "ReturnCancelled":
      return "Return cancelled";
    case "ReturnExpired":
      return "Return expired";
    default:
      return "Contract event";
  }
}

function eventNote(event: JourneyLog, journey: Journey, deploy: Deployment) {
  switch (event.eventName) {
    case "HandoffOffered":
      return `Offer #${event.args.number} to ${participant(deploy, event.args.recipient)} · expires ${timeLabel(event.args.deadline)}`;
    case "HandoffAccepted":
      return `Accepted from ${participant(deploy, event.args.previousCustodian)} · offer #${event.args.number}`;
    case "HandoffRejected":
    case "ReturnRejected": {
      const offer = journey.logs.find(
        (entry) =>
          (entry.eventName === "HandoffOffered" ||
            entry.eventName === "ReturnOffered") &&
          entry.args.number === event.args.number,
      );
      return offer && "actor" in offer.args
        ? `${event.args.reason} · Custody stayed with ${participant(deploy, offer.args.actor)}.`
        : event.args.reason;
    }
    case "DisputeResolved":
      return event.args.note;
    case "ReturnOffered":
      return `${event.args.reason} · Offer #${event.args.number} to ${participant(deploy, event.args.recipient)} · expires ${timeLabel(event.args.deadline)}`;
    case "ReturnAccepted":
      return `Accepted from ${participant(deploy, event.args.previousCustodian)} · offer #${event.args.number}`;
    default:
      return "";
  }
}

export function Evidence({
  expected,
  example = false,
}: {
  expected: Hex;
  example?: boolean;
}) {
  const [result, setResult] = useState<{ name: string; matched: boolean }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function verify(file?: File) {
    if (!file) return;
    setResult(undefined);
    setMessage("");
    setBusy(true);
    try {
      setResult({
        name: file.name,
        matched:
          (await hashFile(file)).toLowerCase() === expected.toLowerCase(),
      });
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="evidence-body">
      <div className="code-label">SHA-256 commitment</div>
      <code className="hash">{expected}</code>
      <label className="file-button">
        <FileCheck2 size={16} /> Verify a file{" "}
        <input
          type="file"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void verify(file);
          }}
        />
      </label>
      <p className="small subtle">Your browser hashes the file locally.</p>
      {busy && (
        <p role="status" className="small">
          Checking file…
        </p>
      )}
      {result && (
        <p
          role="status"
          className={`notice ${result.matched ? "good" : "danger"}`}
        >
          {result.matched ? (
            <BadgeCheck size={17} />
          ) : (
            <CircleAlert size={17} />
          )}
          <span>
            <strong>
              {result.matched ? "Matches" : "Tampered · hash mismatch"}
            </strong>
            <br />
            {result.name}
          </span>
        </p>
      )}
      {message && (
        <p className="small error" role="alert">
          {message}
        </p>
      )}
      {example && (
        <div className="sample-links">
          <a href="/evidence/dispatch-log.csv" download>
            <ArrowDownToLine size={13} /> Original sample
          </a>
          <a href="/evidence/dispatch-log-altered.csv" download>
            Altered sample
          </a>
        </div>
      )}
    </div>
  );
}

function Receipt({
  reader,
  entry,
  deployment,
}: {
  reader: Reader;
  entry: JourneyLog;
  deployment: Deployment;
}) {
  const [read, setRead] = useState<{
    from: Address;
    status: string;
    gasUsed: bigint;
  }>();
  const [message, setMessage] = useState("");
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="receipt"
      onToggle={(event) => {
        if (event.currentTarget.open && !opened) {
          setOpened(true);
          void reader
            .getTransactionReceipt({ hash: entry.transactionHash })
            .then(setRead, (error) => setMessage(errorMessage(error)));
        }
      }}
    >
      <summary>
        <Link2 size={14} /> Transaction details <ChevronDown size={13} />
      </summary>
      <dl className="receipt-grid">
        <dt>Transaction hash</dt>
        <dd>
          <code>{entry.transactionHash}</code>
        </dd>
        <dt>Event</dt>
        <dd>{entry.eventName}</dd>
        <dt>Block</dt>
        <dd>#{entry.blockNumber.toString()}</dd>
        <dt>Signer</dt>
        <dd>
          <code>
            {read?.from ?? ("actor" in entry.args ? entry.args.actor : "—")}
          </code>
        </dd>
        <dt>Contract</dt>
        <dd>
          <code>{deployment.address}</code>
        </dd>
        {read && (
          <>
            <dt>Receipt status</dt>
            <dd>
              {read.status} · {read.gasUsed.toString()} gas
            </dd>
          </>
        )}
      </dl>
      {message && (
        <p role="alert" className="small error">
          {message}
        </p>
      )}
    </details>
  );
}

export function Timeline({
  journey,
  reader,
  deployment,
}: {
  journey: Journey;
  reader: Reader;
  deployment: Deployment;
}) {
  return (
    <section className="card timeline-card" aria-labelledby="timeline-heading">
      <div className="card-title">
        <div>
          <h2 id="timeline-heading">Journey history</h2>
          <p className="subtle small">Recorded events, newest first</p>
        </div>
        <span className="count">{journey.logs.length} events</span>
      </div>
      <ol className="timeline">
        {journey.logs.map((entry) => {
          const timestamp = journey.timestamps.get(entry.blockNumber);
          const note = eventNote(entry, journey, deployment);
          const rejected =
            entry.eventName === "HandoffRejected" ||
            entry.eventName === "ReturnRejected";
          const offered =
            entry.eventName === "HandoffOffered" ||
            entry.eventName === "ReturnOffered";
          return (
            <li
              className="event"
              key={`${entry.transactionHash}:${entry.logIndex}`}
            >
              <span className={`event-icon ${rejected ? "issue" : ""}`}>
                {offered ? (
                  <ArrowRight size={15} />
                ) : rejected ? (
                  <CircleAlert size={15} />
                ) : (
                  <ClipboardCheck size={15} />
                )}
              </span>
              <div className="event-main">
                <div className="event-line">
                  <strong>{eventTitle(entry)}</strong>
                  <time className="small subtle">
                    {timestamp !== undefined && timeLabel(timestamp)}
                  </time>
                </div>
                <p className="small subtle">
                  {"actor" in entry.args &&
                    participant(deployment, entry.args.actor)}{" "}
                  · Block {entry.blockNumber.toString()}
                </p>
                {note && <p className="event-note">{note}</p>}
                <Receipt
                  reader={reader}
                  entry={entry}
                  deployment={deployment}
                />
                {offered && (
                  <details className="receipt">
                    <summary>
                      <ShieldCheck size={14} />{" "}
                      {entry.eventName === "ReturnOffered"
                        ? "Verify return evidence"
                        : "Verify handoff evidence"}{" "}
                      <ChevronDown size={13} />
                    </summary>
                    <Evidence expected={entry.args.evidenceHash} />
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function ProductLabel({
  product,
  labelOrigin,
}: {
  product: Journey["product"];
  labelOrigin: string;
}) {
  const [qr, setQr] = useState("");
  const [origin, setOrigin] = useState(labelOrigin);
  const [error, setError] = useState("");
  const initialUrl = `${origin}/track?id=${encodeURIComponent(product.labelId)}`;
  const isLoopback = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(
    initialUrl,
  );
  useEffect(() => {
    let active = true;
    void toDataURL(initialUrl, {
      margin: 3,
      width: 400,
      errorCorrectionLevel: "M",
      color: { dark: "#102923", light: "#ffffff" },
    }).then(
      (image) => {
        if (active) {
          setQr(image);
          setError("");
        }
      },
      () => {
        if (active) setError("Could not generate a label for this URL.");
      },
    );
    return () => {
      active = false;
    };
  }, [initialUrl]);

  function updateOrigin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const url = new URL(String(data.get("origin")).trim());
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw new Error();
      setOrigin(url.origin);
      setError("");
    } catch {
      setError("Enter an HTTP or HTTPS address reachable from the phone.");
    }
  }

  return (
    <section className="card label-card" aria-labelledby="label-heading">
      <div className="card-title">
        <h2 id="label-heading">Product label</h2>
        <QrCode size={19} className="subtle" />
      </div>
      <div className="print-label">
        <div className="print-brand">
          <BookOpenText size={17} /> TraceLedger
        </div>
        {qr && (
          <img
            src={qr}
            width="152"
            height="152"
            alt={`Scan to track product ${product.labelId}`}
          />
        )}
        <strong>{product.labelId}</strong>
        <span>{product.name}</span>
      </div>
      <div className="label-actions">
        <a
          className="button ghost"
          href={`/track?id=${encodeURIComponent(product.labelId)}`}
          target="_blank"
          rel="noreferrer"
        >
          Open tracker <ExternalLink size={14} />
        </a>
        <button
          className="button ghost"
          disabled={!qr}
          onClick={() => window.print()}
          aria-label="Print product label"
        >
          <Printer size={16} />
        </button>
      </div>
      {isLoopback && (
        <p className="small subtle">
          For phone scanning, start the demo with <code>--lan</code> and join
          the same network.
        </p>
      )}
      <details className="receipt label-settings">
        <summary>
          Tracking URL <ChevronDown size={13} />
        </summary>
        <p className="hash small">{initialUrl}</p>
        <form onSubmit={updateOrigin} className="inline-form">
          <label>
            <span className="sr-only">Tracking origin</span>
            <input name="origin" type="url" defaultValue={origin} required />
          </label>
          <button className="button ghost">Apply</button>
        </form>
        {qr && (
          <a
            className="sample-download"
            href={qr}
            download={`${product.labelId}.png`}
          >
            <ArrowDownToLine size={14} /> Download QR
          </a>
        )}
      </details>
      {error && (
        <p role="alert" className="small error">
          {error}
        </p>
      )}
    </section>
  );
}

export function ProductSummary({
  journey,
  deployment,
}: {
  journey: Journey;
  deployment: Deployment;
}) {
  const { product, offer } = journey;
  const expired = offerExpired(journey);
  const pending = Boolean(offer.number) && !expired;
  const offerLabel = journey.returnOffer ? "Return" : "Handoff";
  const status = pending
    ? `${offerLabel} pending`
    : expired
      ? `${offerLabel} expired`
      : product.disputed
        ? "Disputed"
        : stageLabel(product.stage);
  const returned = product.stage === returnedStage;
  const lastProgress = journey.logs.find(
    (log) =>
      log.eventName === "HandoffAccepted" || log.eventName === "StatusUpdated",
  );
  const forwardStage =
    returned && lastProgress && "stage" in lastProgress.args
      ? lastProgress.args.stage
      : product.stage;
  return (
    <section className="card product-card" aria-labelledby="product-heading">
      <div className="product-heading">
        <span className="product-icon">
          <PackageCheck size={26} />
        </span>
        <div>
          <p className="product-code">{product.labelId}</p>
          <h2 id="product-heading">{product.name}</h2>
        </div>
        <span
          className={`pill ${pending || expired ? "warning" : product.disputed ? "danger" : "good"}`}
        >
          <i /> {status}
        </span>
      </div>
      <dl className="product-meta">
        <div>
          <dt>Batch</dt>
          <dd>{product.batch}</dd>
        </div>
        <div>
          <dt>Current custodian</dt>
          <dd title={product.custodian}>
            {participant(deployment, product.custodian)}{" "}
            <span className="subtle mono">{short(product.custodian)}</span>
          </dd>
        </div>
        {(pending || expired) && (
          <div>
            <dt>{expired ? "Offer expired" : "Accept by"}</dt>
            <dd>{timeLabel(offer.deadline)}</dd>
          </div>
        )}
      </dl>
      <ol className="steps" aria-label="Product stages">
        {stages.map((stage, index) => (
          <li
            key={stage}
            className={
              !returned && index === forwardStage
                ? "current"
                : index < forwardStage || (returned && index === forwardStage)
                  ? "complete"
                  : ""
            }
            aria-current={
              !returned && index === forwardStage ? "step" : undefined
            }
          >
            <span>
              {index < forwardStage || (returned && index === forwardStage) ? (
                <BadgeCheck size={15} />
              ) : (
                index + 1
              )}
            </span>
            <strong>{stage}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function HandoffPanel({
  journey,
  deployment,
  account,
  busy,
  submit,
}: {
  journey: Journey;
  deployment: Deployment;
  account?: Address;
  busy: boolean;
  submit: (
    name:
      | "updateStatus"
      | "transferCustody"
      | "offerReturn"
      | "acceptCustody"
      | "rejectCustody"
      | "resolveDispute"
      | "cancelCustody"
      | "expireCustody",
    values: {
      recipient?: Address;
      deadline?: bigint;
      hash?: Hex;
      text?: string;
      stage?: 1 | 5;
    },
  ) => Promise<void>;
}) {
  const [evidence, setEvidence] = useState<{ name: string; hash: Hex }>();
  const [fileError, setFileError] = useState("");
  const [hashing, setHashing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [returning, setReturning] = useState(false);
  const { product, offer } = journey;
  const custodian = addressEqual(account, product.custodian);
  const recipient = addressEqual(account, offer.recipient);
  const expired = offerExpired(journey);
  const pending = Boolean(offer.number) && !expired;
  const canReturnStage = product.stage >= 2 && product.stage <= 4;
  const canReturn =
    custodian &&
    !pending &&
    canReturnStage &&
    Boolean(journey.manufacturer) &&
    !addressEqual(account, journey.manufacturer);
  const canForward =
    custodian &&
    !pending &&
    !product.disputed &&
    product.stage >= 1 &&
    product.stage <= 3;
  const nextRole =
    product.stage === 1
      ? "distributor"
      : product.stage === 2
        ? "retailer"
        : "courier";

  return (
    <section className="card handoff-card" aria-labelledby="handoff-heading">
      <div className="card-title">
        <div>
          <h2 id="handoff-heading">Custody actions</h2>
          <p className="small subtle">
            {pending
              ? `${journey.returnOffer ? "Return" : "Offer"} #${offer.number} to ${participant(deployment, offer.recipient)}`
              : product.disputed
                ? "Custody stays with the current holder until another offer is accepted."
                : "Actions follow the product stage and connected wallet."}
          </p>
        </div>
        <ArrowRight size={18} className="subtle" />
      </div>
      {!account && (
        <p className="soft-note">
          Connect a participant wallet to sign a transaction.
        </p>
      )}
      {account && product.disputed && custodian && !pending && !returning && (
        <form
          className="action-form"
          onSubmit={(event) => {
            event.preventDefault();
            const value = String(
              new FormData(event.currentTarget).get("note"),
            ).trim();
            if (value) void submit("resolveDispute", { text: value });
          }}
        >
          <label>
            Resolution note
            <input
              name="note"
              maxLength={160}
              placeholder="Describe the corrective action"
              required
            />
          </label>
          <button className="button primary" disabled={busy}>
            Record resolution
          </button>
        </form>
      )}
      {account && product.disputed && !custodian && !pending && (
        <p className="soft-note">
          Waiting for a resolution from the current custodian.
        </p>
      )}
      {account && pending && recipient && (
        <div className="action-body">
          <div className="action-row">
            <button
              className="button primary"
              disabled={busy}
              onClick={() => void submit("acceptCustody", {})}
            >
              {journey.returnOffer ? "Accept return" : "Accept custody"}{" "}
              <ArrowRight size={16} />
            </button>
            <button
              className="button ghost"
              disabled={busy}
              onClick={() => setRejecting(!rejecting)}
            >
              {rejecting
                ? "Close rejection form"
                : journey.returnOffer
                  ? "Reject return"
                  : "Reject handoff"}
            </button>
          </div>
          {rejecting && (
            <form
              className="action-form"
              onSubmit={(event) => {
                event.preventDefault();
                const value = String(
                  new FormData(event.currentTarget).get("reason"),
                ).trim();
                if (value) void submit("rejectCustody", { text: value });
              }}
            >
              <label>
                Public rejection reason
                <input
                  name="reason"
                  maxLength={160}
                  placeholder="e.g. Outer carton damaged"
                  required
                />
              </label>
              <button className="button danger-button" disabled={busy}>
                Confirm rejection
              </button>
            </form>
          )}
        </div>
      )}
      {account && pending && custodian && (
        <div className="action-body">
          <p className="small subtle">
            {journey.returnOffer
              ? "Custody stays with you until the manufacturer accepts the return."
              : "Custody stays with you until the recipient accepts."}
          </p>
          <button
            className="button ghost"
            disabled={busy}
            onClick={() => void submit("cancelCustody", {})}
          >
            Cancel offer
          </button>
        </div>
      )}
      {account && pending && !custodian && !recipient && (
        <p className="soft-note">
          Only the nominated recipient can accept or reject this offer.
        </p>
      )}
      {account && expired && (
        <div className="action-body">
          <p className="small subtle">
            The deadline passed. The current custodian can send a new offer.
          </p>
          <button
            className="button ghost"
            disabled={busy}
            onClick={() => void submit("expireCustody", {})}
          >
            Record expiry
          </button>
        </div>
      )}
      {account &&
        !pending &&
        !product.disputed &&
        !returning &&
        custodian &&
        (product.stage === 0 || product.stage === 4) && (
          <div className="action-body">
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                void submit("updateStatus", {
                  stage: product.stage === 0 ? 1 : 5,
                })
              }
            >
              {product.stage === 0
                ? "Mark ready for dispatch"
                : "Mark delivered"}
            </button>
          </div>
        )}
      {canReturn && (
        <div className="action-body">
          <button
            className="button ghost"
            type="button"
            disabled={busy}
            onClick={() => {
              setReturning(!returning);
              setEvidence(undefined);
              setFileError("");
            }}
          >
            {returning ? "Close return form" : "Return to manufacturer"}
          </button>
        </div>
      )}
      {custodian && !pending && canReturnStage && !journey.manufacturer && (
        <p className="small subtle">
          This product is on the original contract. Newly registered products
          support manufacturer returns.
        </p>
      )}
      {(returning ? canReturn : canForward) && (
        <form
          key={returning ? "return" : "forward"}
          className="action-form handoff-form"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const deadline = BigInt(data.get("seconds") as string);
            if (returning) {
              const reason = String(data.get("reason") ?? "").trim();
              if (!reason || !evidence)
                return setFileError(
                  "Enter a return reason and choose an evidence file.",
                );
              void submit("offerReturn", {
                deadline,
                hash: evidence.hash,
                text: reason,
              });
              return;
            }
            const to = String(data.get("recipient")).trim();
            if (!isAddress(to) || !evidence)
              return setFileError(
                "Enter a valid recipient address and choose an evidence file.",
              );
            void submit("transferCustody", {
              recipient: to,
              deadline,
              hash: evidence.hash,
            });
          }}
        >
          <label className="recipient-input">
            {returning ? "Original manufacturer wallet" : "Recipient wallet"}
            <input
              name="recipient"
              defaultValue={
                returning ? journey.manufacturer : deployment.accounts[nextRole]
              }
              readOnly={returning}
              required
            />
          </label>
          {returning && (
            <label className="handoff-evidence">
              Public return reason
              <input
                name="reason"
                maxLength={160}
                placeholder="e.g. Package damaged in transit"
                required
              />
            </label>
          )}
          <label>
            Accept within
            <select name="seconds" defaultValue="86400">
              <option value="900">15 minutes</option>
              <option value="3600">1 hour</option>
              <option value="86400">24 hours</option>
              <option value="259200">3 days</option>
            </select>
          </label>
          <label className="handoff-evidence">
            Evidence file
            <input
              type="file"
              required
              disabled={hashing || busy}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                setEvidence(undefined);
                setFileError("");
                if (!file) return;
                setHashing(true);
                try {
                  setEvidence({
                    name: file.name,
                    hash: await hashFile(file),
                  });
                } catch (error) {
                  setFileError(errorMessage(error));
                } finally {
                  setHashing(false);
                }
              }}
            />
            <span className="small subtle">
              {hashing
                ? "Hashing file…"
                : "Only the SHA-256 fingerprint is recorded publicly."}
            </span>
          </label>
          {evidence && (
            <code className="hash evidence-preview">{evidence.hash}</code>
          )}
          {fileError && (
            <p className="small error" role="alert">
              {fileError}
            </p>
          )}
          <button
            className="button primary"
            disabled={busy || hashing || !evidence}
          >
            {returning ? "Offer return" : "Offer handoff"}{" "}
            <ArrowRight size={16} />
          </button>
        </form>
      )}
      {account &&
        !pending &&
        !product.disputed &&
        !expired &&
        (product.stage === 5 ||
          product.stage === returnedStage ||
          !custodian) && (
          <p className="soft-note">
            {product.stage === 5
              ? "This product has reached delivery."
              : product.stage === returnedStage
                ? "The manufacturer has received this return."
                : "Only the current custodian can start the next step."}
          </p>
        )}
    </section>
  );
}
