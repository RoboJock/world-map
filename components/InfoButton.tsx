import Link from "next/link";

export default function InfoButton() {
  return (
    <Link href="/info" className="info-button" aria-label="Information">
      i
    </Link>
  );
}
