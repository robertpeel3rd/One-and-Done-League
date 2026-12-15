import { useEffect } from "react";
import { startBusy, stopBusy } from "../lib/busy";

// The plain "Loading..." text, which also tells the header football to spin
// for as long as it is on screen.
export function Loading({ children, style }) {
  useEffect(() => {
    startBusy();
    return stopBusy;
  }, []);
  return <p style={style}>{children}</p>;
}
