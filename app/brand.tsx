import Link from "next/link";
import { BookOpenText } from "lucide-react";

export default function Brand() {
  return (
    <Link href="/" className="brand" aria-label="TraceLedger home">
      <span className="brand-icon" aria-hidden="true">
        <BookOpenText size={20} />
      </span>
      Trace<span>Ledger</span>
    </Link>
  );
}
