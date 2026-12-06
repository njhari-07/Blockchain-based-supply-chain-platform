import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, Fingerprint, Layers3, ScanLine } from "lucide-react";
import Brand from "./brand";
import ShipmentRoute from "./shipment-route";
import "./landing.css";

export const metadata: Metadata = {
  title: "TraceLedger | Blockchain-based supply chain tracking",
};

const sampleTracker = "/track?id=TL-COF-1042";
const workflow = [
  {
    Icon: Layers3,
    title: "Register the product",
    text: "The manufacturer creates a product ID and starts its custody record.",
  },
  {
    Icon: Fingerprint,
    title: "Record each handoff",
    text: "The sender attaches evidence and the recipient accepts or rejects with their wallet.",
  },
  {
    Icon: ScanLine,
    title: "Verify the journey",
    text: "Customers scan a QR label to see the product’s history and check supporting files.",
  },
];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ id?: string | string[] }>;
}) {
  const { id } = await searchParams;
  const previousId = Array.isArray(id) ? id[0] : id;
  if (previousId) redirect(`/operations?id=${encodeURIComponent(previousId)}`);

  return (
    <>
      <header className="topbar landing-nav">
        <div className="topbar-inner">
          <Brand />
          <nav aria-label="Main navigation">
            <a href="#how-it-works">How it works</a>
            <Link href="/track">Track a product</Link>
          </nav>
          <Link className="button ghost landing-nav-cta" href="/operations">
            Open workspace <ArrowRight size={16} />
          </Link>
        </div>
      </header>

      <main className="landing-main">
        <section className="launch-hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">
              <span className="hero-title-context">Blockchain-based</span>{" "}
              <span>supply chain</span>{" "}
              <span className="hero-title-accent">tracking</span>
            </h1>
            <p className="hero-description">
              See who handled a product, when custody changed, and what evidence
              was recorded along the way.
            </p>
            <div className="hero-actions">
              <a href="#product-lookup" className="button primary">
                Track a product <ArrowRight size={18} />
              </a>
              <Link href="/operations" className="button ghost">
                Open workspace
              </Link>
            </div>
          </div>

          <figure className="shipment-figure">
            <Image
              className="hero-image"
              src="/images/traceledger-conveyor.webp"
              alt="Carton marked FRAGILE, HANDLE WITH CARE on a warehouse conveyor"
              fill
              unoptimized
              fetchPriority="high"
            />
            <ShipmentRoute />
          </figure>
        </section>

        <section
          id="product-lookup"
          className="landing-lookup card"
          aria-labelledby="lookup-title"
        >
          <div>
            <h2 id="lookup-title">Look up a product</h2>
            <p>Use the ID printed on the product label.</p>
          </div>
          <div className="landing-lookup-controls">
            <form action="/track" method="get">
              <label className="landing-id">
                <ScanLine size={20} aria-hidden="true" />
                <span className="sr-only">Product ID</span>
                <input
                  name="id"
                  type="text"
                  placeholder="TL-COF-1042"
                  autoComplete="off"
                  minLength={3}
                  maxLength={24}
                  required
                />
              </label>
              <button className="button primary">
                View journey <ArrowRight size={16} />
              </button>
            </form>
            <Link href={sampleTracker} className="text-button landing-sample">
              Try the sample product <ArrowRight size={14} />
            </Link>
          </div>
        </section>

        <section
          id="how-it-works"
          className="landing-workflow"
          aria-labelledby="workflow-title"
        >
          <h2 id="workflow-title">How it works</h2>
          <div className="workflow-grid">
            {workflow.map(({ Icon, title, text }) => (
              <article className="card workflow-item" key={title}>
                <Icon size={23} strokeWidth={1.7} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
