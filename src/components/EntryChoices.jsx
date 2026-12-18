import './store.css';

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
 * Compact landing choices between Ready-Made Shop and Custom 3D Print.
 */
export default function EntryChoices({ onStore, onCustom, pricePerGram, storeSettings = {} }) {
  const storeEnabled = storeSettings?.enabled !== false;
  const storeTitle = storeSettings?.entry_store_title || 'Ready-Made Shop';
  const storeDesc = storeSettings?.entry_store_desc || 'Keychains, desk gear, and gifts at fixed EGP prices.';
  const customTitle = storeSettings?.entry_custom_title || 'Custom 3D Print';
  const customDesc = storeSettings?.entry_custom_desc || 'Upload an STL or 3MF file for an instant per-gram quote.';

  if (!storeEnabled) {
    return (
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
        <a href="/order" className="btn btn-accent" onClick={(e) => { e.preventDefault(); onCustom(); }}>
          Start a Custom Order
        </a>
      </div>
    );
  }

  return (
    <div className="entry-choices">
      <a href="/store" className="entry-choice" onClick={(e) => { e.preventDefault(); onStore(); }}>
        <div className="entry-choice-top">
          <span className="entry-choice-icon"><StoreIcon /></span>
          <span className="entry-choice-title">{storeTitle}</span>
        </div>
        <span className="entry-choice-desc">{storeDesc}</span>
        <span className="entry-choice-cta">Browse items <Arrow /></span>
      </a>
      <a href="/order" className="entry-choice entry-choice-accent" onClick={(e) => { e.preventDefault(); onCustom(); }}>
        <div className="entry-choice-top">
          <span className="entry-choice-icon"><CustomIcon /></span>
          <span className="entry-choice-title">{customTitle}</span>
        </div>
        <span className="entry-choice-desc">{customDesc} ({pricePerGram || 3.5} EGP/g)</span>
        <span className="entry-choice-cta">Upload model <Arrow /></span>
      </a>
    </div>
  );
}
