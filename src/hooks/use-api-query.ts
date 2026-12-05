"use client";

import { useCallback, useEffect, useState } from "react";

export function useApiQuery<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(url));
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const refetch = useCallback(() => {
    setLoading(true);
    setError(null);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!url) return;
    let active = true;

    fetch(url, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          throw new Error(payload.error || `Request failed (${res.status})`);
        }
        return res.json() as Promise<T>;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Request failed");
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [url, version]);

  return { data, loading, error, refetch, setData };
}
