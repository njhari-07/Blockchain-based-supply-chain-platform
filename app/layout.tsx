import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "TraceLedger",
  description: "Track products and verify custody records on the blockchain.",
};

export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div className="mosaic-wave" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
