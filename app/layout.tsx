import type { Metadata } from "next";
import MosaicMotion from "./mosaic-motion";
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
        <MosaicMotion>{children}</MosaicMotion>
      </body>
    </html>
  );
}
