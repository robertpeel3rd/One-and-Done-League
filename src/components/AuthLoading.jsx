import { useEffect, useState } from "react";
import { Loading } from "./Loading";

// The first screen while the app checks the Google sign-in. If it is still
// waiting after about 10 seconds (a slow or dropped connection), say so and
// offer a retry instead of sitting on a plain "Loading...".
export function AuthLoading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 10000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div style={{ padding: "1rem" }}>
      <Loading>Loading...</Loading>
      {slow && (
        <>
          <p style={{ color: "var(--text-secondary)", fontSize: 14 }}>
            Still connecting… check your connection.
          </p>
          <button className="btn-compact" onClick={() => window.location.reload()}>
            Try again
          </button>
        </>
      )}
    </div>
  );
}
