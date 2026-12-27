import { forwardRef, useEffect, useState, useSyncExternalStore } from "react";
import { hdCardArt } from "../lib/hdCardArt.js";

// A local review control can switch the same mounted face between both sources.
let enabled = true;
const subscribers = new Set();
function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
const isEnabled = () => enabled;
if (import.meta.env?.DEV && typeof window !== "undefined") {
  const toggle = event => {
    enabled = event.detail !== false;
    subscribers.forEach(notify => notify());
  };
  window.addEventListener("packdex-hd-review", toggle);
  import.meta.hot?.dispose(() => window.removeEventListener("packdex-hd-review", toggle));
}

// Keep the same DOM node through a swap so refs, tilt, foil and animation survive.
const HdCardImage = forwardRef(function HdCardImage({ card, set, src, onError, ...props }, ref) {
  const active = useSyncExternalStore(subscribe, isEnabled, isEnabled);
  const id = active ? hdCardArt.key(card, set) : "";
  const [decoded, setDecoded] = useState(null);
  const hd = id && (decoded?.id === id ? decoded.url : hdCardArt.peek(id));
  useEffect(() => {
    if (!id) return;
    let live = true;
    hdCardArt.load(id).then(url => {
      if (live) setDecoded({ id, url });
    });
    return () => { live = false; };
  }, [id]);

  return <img {...props} ref={ref} src={hd || src} data-hd={hd ? "true" : undefined}
    onError={event => {
      if (!hd) return onError?.(event);
      hdCardArt.invalidate(id);
      setDecoded({ id, url: null });
    }} />;
});

export default HdCardImage;
