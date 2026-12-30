import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, X } from "lucide-react";
import "./install.css";
import { getStaticPublicSeoDescriptor } from "./lib/staticPublicSeo.js";
import useSeoMetadata from "./lib/useSeoMetadata.js";

const APP_STORE_URL = "https://apps.apple.com/us/app/packdex/id6802345131";
const WEB_URL = "https://www.pack-dex.com";
const TRAILER_URL = "/install/hero/trailer.mp4";
const INSTALL_METADATA = getStaticPublicSeoDescriptor("/install");

const previews = [
  ["slide0", "Opening a virtual Pokémon 151 pack and revealing Charizard ex"],
  ["slide1", "Browse English Pokémon TCG sets by era"],
  ["slide2", "Organize favorite cards in a digital binder"],
  ["slide3", "Explore Pokémon, featured sets, and TCG history"],
  ["slide4", "Find every card featuring a particular Pokémon"],
  ["slide5", "Track collection progress in Prismatic Evolutions"],
];

function Trailer() {
  const dialog = useRef(null);
  const video = useRef(null);

  function openTrailer() {
    if (!dialog.current.showModal) {
      window.location.assign(TRAILER_URL);
      return;
    }
    dialog.current.showModal();
    // Leave native controls available if the browser requires a second tap.
    video.current.play().catch(() => {});
  }

  function stopTrailer() {
    video.current.pause();
    video.current.currentTime = 0;
  }

  return (
    <>
      <button type="button" className="install-watch" aria-haspopup="dialog" onClick={openTrailer}>
        <span className="install-play">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path fill="currentColor" d="M4 3Q4 1 6 2L18 9Q19.6 10 18 11L6 18Q4 19 4 17Z" />
          </svg>
        </span>
        Watch trailer
      </button>
      <dialog
        ref={dialog}
        className="install-trailer"
        aria-label="PackDex trailer"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current.close();
        }}
        onClose={stopTrailer}
      >
        <button
          type="button"
          className="install-close"
          aria-label="Close trailer"
          onClick={() => dialog.current.close()}
        >
          <X size={21} aria-hidden="true" />
        </button>
        <video
          ref={video}
          controls
          playsInline
          preload="none"
          aria-label="PackDex gameplay trailer"
          src={TRAILER_URL}
        >
          <a href={TRAILER_URL}>Watch the PackDex trailer</a>
        </video>
      </dialog>
    </>
  );
}

function Gallery() {
  const reel = useRef(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const node = reel.current;
    function update() {
      setAtStart(node.scrollLeft < 2);
      setAtEnd(node.scrollLeft + node.clientWidth >= node.scrollWidth - 2);
    }
    update();
    node.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      node.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  function step(direction) {
    const node = reel.current;
    const distance = node.children[1].offsetLeft - node.children[0].offsetLeft;
    node.scrollBy({
      left: direction * distance,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }

  return (
    <section className="install-gallery" aria-labelledby="preview-title">
      <div className="install-heading">
        <h2 id="preview-title">Inside PackDex</h2>
        <div className="install-pager">
          <button
            type="button"
            aria-label="Previous screenshot"
            aria-controls="install-screens"
            disabled={atStart}
            onClick={() => step(-1)}
          >
            <ArrowLeft size={21} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next screenshot"
            aria-controls="install-screens"
            disabled={atEnd}
            onClick={() => step(1)}
          >
            <ArrowRight size={21} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div
        className="install-reel"
        id="install-screens"
        role="region"
        aria-label="App screenshots"
        tabIndex={0}
        ref={reel}
      >
        {previews.map(([name, alt]) => (
          <img
            key={name}
            src={`/install/hero/${name}.webp`}
            width="640"
            height="1391"
            loading="lazy"
            decoding="async"
            alt={alt}
          />
        ))}
      </div>
    </section>
  );
}

export default function InstallPage() {
  useSeoMetadata(INSTALL_METADATA);

  return (
    <div className="install-site">
      <a className="install-skip-link" href="#install-main">Skip to content</a>
      <main id="install-main">
        <section className="install-hero" aria-labelledby="install-title">
          <header className="install-nav">
            <a className="install-brand" href={WEB_URL} aria-label="PackDex home">
              <img src="/install/hero/mark.webp" width="170" height="170" alt="" />
              <span>Pack<strong>Dex</strong></span>
            </a>
            <a className="install-web-link" href={WEB_URL}>
              Play on the web <ArrowUpRight size={17} aria-hidden="true" />
            </a>
          </header>
          <div className="install-intro">
            <div className="install-copy">
              <h1 id="install-title">Just one <span>more pack.</span></h1>
              <p>Open virtual packs from 130+ English Pokémon TCG sets. Build your binder and trade with friends.</p>
              <div className="install-actions">
                <a className="install-app-store" href={APP_STORE_URL} aria-label="Download PackDex on the App Store">
                  <img src="/install/hero/badge.svg" width="120" height="40" alt="Download on the App Store" />
                </a>
                <Trailer />
              </div>
            </div>
            <figure className="install-stage">
              <div className="install-card install-left">
                <img src="/install/hero/left.webp" alt="Umbreon ex" width="660" height="922" />
              </div>
              <div className="install-card install-right">
                <img src="/install/hero/right.webp" alt="Gengar VMAX" width="734" height="1024" />
              </div>
              <div className="install-device">
                <div className="install-glass">
                  <img
                    src="/install/hero/phone.webp"
                    alt="A Charizard ex reveal in the PackDex 151 opening screen"
                    width="942"
                    height="2041"
                    fetchPriority="high"
                  />
                </div>
              </div>
            </figure>
          </div>
        </section>
        <Gallery />
      </main>
      <footer className="install-footer">
        <a href={WEB_URL}>pack-dex.com</a>
        <p>
          PackDex is an unofficial, fan-made Pokémon TCG companion and is not affiliated with or endorsed by
          Nintendo, Creatures, GAME FREAK, or The Pokémon Company. Pokémon names, imagery, and related trademarks
          belong to their respective owners.
        </p>
      </footer>
    </div>
  );
}
