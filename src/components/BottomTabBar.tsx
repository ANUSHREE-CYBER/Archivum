// Phone navigation: Library, a raised rose Add button, Stats — all within
// thumb reach. Only rendered on phones (App decides); desktop keeps the
// header's segmented control and the vault header's + Archive.
//
// Fixed to the bottom of the viewport, with the home-indicator safe area
// added under it. No backdrop-filter: the Quiet wall drifts behind it every
// frame, and a blurred backdrop would be recomputed on every one of them —
// the .92 tint alone reads the same.
function BottomTabBar({ view, onView, onAdd }: {
  view: 'library' | 'stats'
  onView: (view: 'library' | 'stats') => void
  onAdd: () => void
}) {
  return (
    <nav className="tab-bar" aria-label="Main">
      <button
        type="button"
        className={`tab-bar-btn${view === 'library' ? ' is-active' : ''}`}
        aria-current={view === 'library' ? 'page' : undefined}
        onClick={() => onView('library')}
      >
        {/* three book spines, the middle one leaning */}
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="4" width="4" height="16" rx="1" />
          <rect x="9" y="6" width="4" height="14" rx="1" />
          <path d="M15.2 6.6l3.7-1.1 3.1 13.9-3.7 1-3.1-13.8z" />
        </svg>
        <span>Library</span>
      </button>

      <div className="tab-bar-add-slot">
        <button type="button" className="tab-bar-add" aria-label="Add to your archive" onClick={onAdd}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>

      <button
        type="button"
        className={`tab-bar-btn${view === 'stats' ? ' is-active' : ''}`}
        aria-current={view === 'stats' ? 'page' : undefined}
        onClick={() => onView('stats')}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d="M5 20V12M10 20V6M15 20v-9M20 20V9M3 20.5h18" />
        </svg>
        <span>Stats</span>
      </button>
    </nav>
  )
}

export default BottomTabBar
