import { useEffect, useState } from "react";
import { Icon } from "./Icon";

// Helps iPhone users save the app to their Home Screen (Apple doesn't let a
// site do this itself). Two parts:
//  - a small card, shown only in Safari on an iPhone/iPad, only when the app
//    is NOT already open from a Home Screen icon. "Not now" hides it for 30
//    days, the x hides it for good on that phone.
//  - a full step-by-step sheet, opened from the card or by the link
//    one-and-done-league.vercel.app/#install (works before signing in).
const DISMISS_KEY = "oad-install-dismissed";
const SNOOZE_KEY = "oad-install-snooze-until";
const SNOOZE_DAYS = 30;
const INSTALL_HASH = "#install";

function readStore(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode: ignore */ }
}

function isStandalone() {
  return window.navigator.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

// iPhone, iPod, or an iPad (which reports itself as a Mac with touch).
function isAppleMobile() {
  const ua = navigator.userAgent || "";
  return /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

// Safari itself, not Chrome/Firefox/Edge on iOS (their menus differ).
function isSafari() {
  const ua = navigator.userAgent || "";
  return /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/.test(ua);
}

// Safari 26 moved Share behind the ••• button. Its user agent keeps saying
// "Version/26..." even though the iOS number is frozen, so read that.
function safariMajor() {
  const m = /Version\/(\d+)/.exec(navigator.userAgent || "");
  return m ? Number(m[1]) : 0;
}

function cardWanted() {
  if (!isAppleMobile() || !isSafari() || isStandalone()) return false;
  if (readStore(DISMISS_KEY) === "1") return false;
  const until = Number(readStore(SNOOZE_KEY) || 0);
  return !(until && Date.now() < until);
}

function Steps({ newSafari }) {
  return (
    <ol className="install-steps">
      <li>
        <span className="install-n">1</span>
        <div>
          {newSafari ? (
            <>Tap the <b>&bull;&bull;&bull;</b> button at the bottom right of Safari, then <b>Share</b>.</>
          ) : (
            <>Tap the <b>Share</b> button (the square with an arrow pointing up).</>
          )}
          <small>
            {newSafari
              ? "Older iPhones: tap the Share button (square with an arrow)."
              : "On iOS 26: tap ••• at the bottom right, then Share."}
          </small>
        </div>
      </li>
      <li><span className="install-n">2</span><div>Scroll down and tap <b>Add to Home Screen</b>.</div></li>
      <li><span className="install-n">3</span><div>Leave <b>Open as Web App</b> on and tap <b>Add</b>.</div></li>
      <li><span className="install-n">4</span><div>Open it from the new icon. You may need to sign in with Google once more.</div></li>
    </ol>
  );
}

export function InstallHelper() {
  const [showCard, setShowCard] = useState(() => cardWanted());
  const [sheetOpen, setSheetOpen] = useState(() => window.location.hash === INSTALL_HASH);
  const newSafari = !isSafari() || safariMajor() >= 26;

  useEffect(() => {
    const onHash = () => setSheetOpen(window.location.hash === INSTALL_HASH);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function closeSheet() {
    setSheetOpen(false);
    if (window.location.hash === INSTALL_HASH) window.location.hash = "#/standings";
  }

  if (sheetOpen) {
    return (
      <div className="install-sheet" role="dialog" aria-labelledby="install-title">
        <button className="install-x" aria-label="Close" onClick={closeSheet}><Icon name="x" /></button>
        <h2 id="install-title">Add One &amp; Done to your Home Screen</h2>
        <p className="install-sub">It then opens like an app, full screen.</p>
        {isStandalone() ? (
          <p className="install-sub">You're already using it from your Home Screen. You're all set.</p>
        ) : (
          <Steps newSafari={newSafari} />
        )}
        {!isAppleMobile() && (
          <p className="install-sub">On an Android phone, open the site in Chrome, tap the ⋮ menu, then <b>Add to Home screen</b> or <b>Install app</b>.</p>
        )}
        <button className="btn-compact" onClick={closeSheet}>Done</button>
      </div>
    );
  }

  if (!showCard) return null;
  return (
    <div className="install-card">
      <button
        className="install-x"
        aria-label="Don't show again"
        onClick={() => { writeStore(DISMISS_KEY, "1"); setShowCard(false); }}
      >
        <Icon name="x" />
      </button>
      <b>Get One &amp; Done on your Home Screen</b>
      <ol>
        <li>{newSafari ? <>Tap <b>&bull;&bull;&bull;</b> at the bottom right, then <b>Share</b></> : <>Tap the <b>Share</b> button</>}</li>
        <li>Tap <b>Add to Home Screen</b></li>
        <li>Keep <b>Open as Web App</b> on, tap <b>Add</b></li>
      </ol>
      <div className="install-btns">
        <button className="btn-compact" onClick={() => { window.location.hash = INSTALL_HASH; }}>Show me how</button>
        <button
          className="btn-compact"
          onClick={() => { writeStore(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86400000)); setShowCard(false); }}
        >
          Not now
        </button>
      </div>
    </div>
  );
}
