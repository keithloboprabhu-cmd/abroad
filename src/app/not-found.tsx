import type { Metadata } from "next";
import Link from "next/link";
import { Lost } from "@/components/Lost";

export const metadata: Metadata = { title: "Page not found | Abroad!" };

export default function NotFound() {
  return (
    <Lost
      title="That page isn't here"
      actions={
        <>
          <Link className="btn btn-primary" href="/">
            Open your map
          </Link>
          <Link className="btn btn-quiet" href="/city">
            Browse cities
          </Link>
        </>
      }
    >
      The link may be old or mistyped. Your semester is still saved on this device.
    </Lost>
  );
}
