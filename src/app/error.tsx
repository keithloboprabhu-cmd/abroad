"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { Lost } from "@/components/Lost";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Lost
      title="This screen hit a problem"
      actions={
        <>
          <button type="button" className="btn btn-primary" onClick={() => retry()}>
            Try again
          </button>
          {/* A full page load, so a broken screen can't carry its state along. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="btn btn-quiet" href="/">
            Open your map
          </a>
        </>
      }
    >
      Your semester is saved on this device, so nothing is lost. Try again, or go back to your map.
    </Lost>
  );
}
