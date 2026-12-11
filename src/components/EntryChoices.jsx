import "./store.css";

const StoreIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8h16l-1.2 11.2a2 2 0 0 1-2 1.8H7.2a2 2 0 0 1-2-1.8z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </svg>
);

const CustomIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 2l9 5v10l-9 5-9-5V7z" />
    <path d="M12 12l9-5M12 12L3 7M12 12v10" />
  </svg>
);

const Arrow = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/**
 * Two large entry blocks on the landing screen:
 * ready-made store, or custom prints priced by the gram.
 */
export default function EntryChoices({ onStore, onCustom, pricePerGram }) {
  return (
    <div className="entry-choices">
      <a href="/store" className="entry-choice" onClick={(e) => { e.preventDefault(); onStore(); }}>
        <span className="entry-choice-icon"><StoreIcon /></span>
        <span className="entry-choice-title">Shop Ready-Made</span>
        <span className="entry-choice-desc">Keychains, gifts and gadgets at fixed prices.</span>
        <span className="entry-choice-cta">Browse the store <Arrow /></span>
      </a>
      <a href="/order" className="entry-choice entry-choice-accent" onClick={(e) => { e.preventDefault(); onCustom(); }}>
        <span className="entry-choice-icon"><CustomIcon /></span>
        <span className="entry-choice-title">Custom Print</span>
        <span className="entry-choice-desc">Upload your design and get an instant quote at {pricePerGram} EGP per gram.</span>
        <span className="entry-choice-cta">Start a custom order <Arrow /></span>
      </a>
    </div>
  );
}
