import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { motion, AnimatePresence } from 'framer-motion'
import { Toaster } from 'sonner'
import { supabase } from './lib/supabase'
import LandingPage from './pages/LandingPage'
import MediaSearch from './components/MediaSearch'
import EntryList from './components/EntryList'
import type { EditableEntry } from './components/EntryEditModal'
import RingCursor from './components/RingCursor'
import QuietWallBackground from './components/QuietWallBackground'
import ThemeToggle from './components/ThemeToggle'
import BottomTabBar from './components/BottomTabBar'
import BottomSheet from './components/BottomSheet'
import { useIsPhone } from './lib/useIsPhone'
import type { Theme } from './lib/theme'

// Stats is still loaded on demand: most sessions never open it. Recharts is
// gone (the charts are plain divs now), so the chunk is small, but keeping
// the boundary costs nothing and keeps Stats' code out of the vault's bundle.
const StatsDashboard = lazy(() => import('./components/StatsDashboard'))

function StatsFallback() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 360, color: 'var(--color-text-faint)' }}>
      Loading…
    </div>
  )
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [activeView, setActiveView] = useState<'library' | 'stats'>('library')
  const [showAdd, setShowAdd] = useState(false)
  const [headerCollapsed, setHeaderCollapsed] = useState(false)
  // Bumped by the "/" shortcut; MediaSearch focuses its input on each change
  const [searchFocusSignal, setSearchFocusSignal] = useState(0)
  const mainRef = useRef<HTMLElement>(null)
  // Lifted out of EntryList so the backdrop can build its poster wall;
  // EntryList still does the fetching and mutating through the setter
  const [entries, setEntries] = useState<EditableEntry[]>([])
  // Always opens dark: no localStorage, no prefers-color-scheme. Light lasts
  // for the visit; a reload or signing out goes back to dark.
  const [theme, setTheme] = useState<Theme>('dark')
  const isPhone = useIsPhone()

  // The backdrop's poster wall is built from the user's own posters
  const backdropPosters = useMemo(
    () => entries.flatMap(e => (e.poster_url ? [e.poster_url] : [])),
    [entries],
  )
  // What's already archived, keyed the way the Add drawer's results can
  // match it (type + title), so a result can read "In vault ✓"
  const vaultKeys = useMemo(
    () => new Set(entries.map(e => `${e.type}|${e.title.toLowerCase()}`)),
    [entries],
  )

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      // Clear stale counts on sign-out so a subsequent login (same or
      // different account) never briefly flashes the previous session's
      // header numbers before the new fetch completes.
      if (!session) {
        setEntries([])
        setTheme('dark')
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // The theme is a class on <html>, so every var() in index.css follows it.
  // Only ever set while signed in: the landing page is always dark (the
  // spotlight hero needs the darkness), whatever the state says. A layout
  // effect, not a plain one, so the class lands in the same commit as the
  // re-render — ThemeToggle's flushSync relies on that for the snapshot.
  useLayoutEffect(() => {
    const light = !!session && theme === 'light'
    document.documentElement.classList.toggle('light', light)
    // browser chrome (mobile address bar, PWA title bar) follows the page
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#F3EDE4' : '#080808')
  }, [session, theme])

  // Hysteresis band: collapse on the way down at 96px, expand on the way back
  // up at 40px. setState with an unchanged boolean is a no-op in React, so this
  // costs one comparison per scroll event and re-renders only on a real flip.
  // (The band alone can't stop flapping — collapsing must not move the page
  // either; EntryList's useReservedHeight sees to that.)
  //
  // A scroll event that comes with a change in <main>'s height wasn't the
  // reader scrolling: it's the browser clamping scrollTop as a mobile address
  // bar shows or hides. Those are skipped rather than allowed to flip the
  // header.
  const mainHeight = useRef(0)
  function handleVaultScroll(e: React.UIEvent<HTMLElement>) {
    const el = e.currentTarget
    if (el.clientHeight !== mainHeight.current) {
      const first = mainHeight.current === 0
      mainHeight.current = el.clientHeight
      if (!first) return
    }
    const y = el.scrollTop
    setHeaderCollapsed(prev => (prev ? y > 40 : y > 96))
  }

  // The two views share one scroll container. Switching swaps the content
  // out from under it, so reset both the position and the collapse state
  // rather than landing in the new view mid-scroll with a header collapsed
  // for a page that's gone. Used by the header's segmented control and the
  // phone tab bar.
  function switchView(view: 'library' | 'stats') {
    setActiveView(view)
    mainRef.current?.scrollTo({ top: 0 })
    setHeaderCollapsed(false)
  }

  // The phone tab bar's Add: the Add search opens as a sheet over whichever
  // view you're on. Same showAdd state as the desktop drawer, so crossing the
  // breakpoint with it open just moves it between the two.
  function handlePhoneAdd() {
    setShowAdd(true)
  }

  // The +Add button rides along in the collapsed header, but the drawer it
  // opens sits at the top of the page — tapping it from 2000px down would
  // otherwise open a panel nowhere near the viewport. Opening returns to the
  // top; closing leaves the scroll position alone.
  function handleToggleAdd() {
    setShowAdd(open => {
      if (!open) {
        mainRef.current?.scrollTo({
          top: 0,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        })
      }
      return !open
    })
  }

  // "/" anywhere in the vault opens the Add drawer and focuses its search.
  // Skipped while typing (so "/" still types in inputs), while a modal is
  // open (its focus trap owns the keyboard), on the Stats view, and with a
  // modifier held. The handler is re-bound each render, which is fine: it
  // only reads current state, and the listener is a single cheap closure.
  useEffect(() => {
    if (!session || activeView !== 'library') return
    function onKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      if (!showAdd) handleToggleAdd()
      setSearchFocusSignal(n => n + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (loading) return null

  const footer = (
    <footer
      className="app-footer px-6 py-2 text-xs text-center"
      style={{
        borderTop: '1px solid var(--color-border)',
        color: 'var(--color-text-muted)',
      }}
    >
      This product uses the TMDB API but is not endorsed or certified by TMDB. Additional data from AniList and Open Library.
    </footer>
  )

  if (!session) return (
    <>
      <RingCursor />
      <LandingPage />
    </>
  )

  return (
    <>
      <RingCursor />
      <Toaster
        theme={theme}
        // bottom-right would land under the phone tab bar
        position={isPhone ? 'top-center' : 'bottom-right'}
        duration={3000}
        toastOptions={{
          style: {
            background: 'var(--color-surface)',
            border: '1px solid var(--color-accent)',
            color: 'var(--color-text)',
          },
        }}
      />
      <div className="flex h-full flex-col text-(--color-text) vault-page">
        <QuietWallBackground posters={backdropPosters} scrollRef={mainRef} />
        <header className="app-header">
          <div className="app-header-left">
            <span className="app-wordmark">A<span className="app-wordmark-sc">RCHIVUM.</span></span>
            {/* One segmented control. The rose pill is a single element that
                slides between the two buttons (left 4 → 100), so switching
                reads as one thing moving rather than two buttons swapping
                colours. The buttons sit above it and only change text colour. */}
            {!isPhone && <div className="view-switch" role="tablist" aria-label="View">
              <span
                aria-hidden="true"
                className="view-switch-indicator"
                style={{ left: activeView === 'library' ? 4 : 100 }}
              />
              {(['library', 'stats'] as const).map(view => (
                <button
                  key={view}
                  role="tab"
                  aria-selected={activeView === view}
                  onClick={() => switchView(view)}
                  className={`view-switch-btn cursor-pointer${activeView === view ? ' is-active' : ''}`}
                >
                  {view === 'library' ? 'Library' : 'Stats'}
                </button>
              ))}
            </div>}
          </div>
          {/* On phones the header keeps only the wordmark and the theme
              toggle: Library/Stats move to the tab bar and Log out to the
              bottom of Stats */}
          <div className="app-header-right">
            <ThemeToggle theme={theme} onChange={setTheme} />
            {!isPhone && (
              <button
                onClick={() => supabase.auth.signOut()}
                className="app-logout cursor-pointer"
              >
                Log out
              </button>
            )}
          </div>
        </header>
        {/* <main> is the scroll container (not the window), so the collapse
            threshold is read from here and handed down rather than measured
            inside EntryList. Two thresholds, not one: collapsing shortens the
            header, which shortens the page, and a single threshold would sit
            right where that shrink can bounce the content back across it. */}
        <main ref={mainRef} className="app-main flex-1 overflow-y-auto" onScroll={handleVaultScroll}>
          <AnimatePresence mode="wait">
          {activeView === 'library' ? (
            <motion.div
              key="library"
              initial={{ opacity: 0, scale: 0.97, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.35, ease: 'easeInOut' } }}
              exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.25, ease: 'easeInOut' } }}
            >
              {/* The identity row, the filter controls and the Add toggle are
                  now one sticky header, assembled inside EntryList (the filter
                  state lives there). App still owns the drawer and hands it
                  down to be rendered directly under that row. */}
              <EntryList
                userId={session.user.id}
                refreshKey={refreshKey}
                entries={entries}
                setEntries={setEntries}
                // on phones the Add search is a sheet, not the header's drawer
                showAdd={showAdd && !isPhone}
                onToggleAdd={handleToggleAdd}
                collapsed={headerCollapsed}
                addDrawer={
                  /* Drawer slide: animating height 0 → auto (clipped by
                     overflow hidden) reads as the panel sliding down from
                     under the header row */
                  <AnimatePresence>
                    {showAdd && !isPhone && (
                      <motion.div
                        key="add-panel"
                        className="vault-drawer"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: 'easeInOut' }}
                        style={{ overflow: 'hidden' }}
                      >
                        <MediaSearch
                          userId={session.user.id}
                          onSaved={() => setRefreshKey(k => k + 1)}
                          vaultKeys={vaultKeys}
                          focusSignal={searchFocusSignal}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                }
              />
            </motion.div>
          ) : (
            <motion.div
              key="stats"
              initial={{ opacity: 0, scale: 0.97, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.35, ease: 'easeInOut' } }}
              exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.25, ease: 'easeInOut' } }}
            >
              <Suspense fallback={<StatsFallback />}>
                <StatsDashboard userId={session.user.id} />
              </Suspense>
              {isPhone && (
                <div className="stats-signout">
                  <button onClick={() => supabase.auth.signOut()} className="stats-signout-btn">
                    Log out
                  </button>
                </div>
              )}
            </motion.div>
          )}
          </AnimatePresence>
          {/* Phones: the attribution scrolls with the page instead, since a
              fixed footer would sit under the tab bar and its raised Add */}
          {isPhone && footer}
        </main>
        {!isPhone && footer}
        {isPhone && <BottomTabBar view={activeView} onView={switchView} onAdd={handlePhoneAdd} />}
        {isPhone && (
          <BottomSheet open={showAdd} onClose={() => setShowAdd(false)} label="Add to your archive" className="add-sheet-panel">
            <MediaSearch
              userId={session.user.id}
              onSaved={() => setRefreshKey(k => k + 1)}
              vaultKeys={vaultKeys}
              variant="sheet"
            />
          </BottomSheet>
        )}
      </div>
    </>
  )
}

export default App
