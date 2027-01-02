import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu, X, ArrowRight, Keyboard, Globe2 } from 'lucide-react'
import { Wordmark } from './Wordmark'

import { useCountry } from '../../hooks/useCountry'
import { useViewTransitionNavigate } from '../../hooks/useViewTransitionNavigate'
import { useStore } from '../../stores/useStore'

interface PublicHeaderProps {
  onOpenShortcuts?: () => void
}

export function PublicHeader({ onOpenShortcuts }: PublicHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const menuToggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const supportsNative =
      typeof CSS !== 'undefined' &&
      Boolean(CSS.supports?.('(animation-timeline: scroll()) and (animation-range: 0% 100%)'))
    if (supportsNative) return

    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => {
    if (!mobileMenuOpen) return
    const desktop = window.matchMedia('(min-width: 1024px)')
    const closeOnResize = () => {
      if (desktop.matches) setMobileMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) {
        setMobileMenuOpen(false)
        menuToggle.current?.focus()
      }
    }
    desktop.addEventListener('change', closeOnResize)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      desktop.removeEventListener('change', closeOnResize)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [mobileMenuOpen])
  const vtNavigate = useViewTransitionNavigate()
  const { openPermissionModal, isFeatureEnabled } = useCountry()
  const personalize = () => {
    setMobileMenuOpen(false)
    openPermissionModal()
  }
  const isAuthenticated = useStore(s => s.auth.isAuthenticated)

  const links = [
    ['My Library', '/library'],
    ['Tests A+', '/tests-a'],
    ['Student Updates', '/updates'],
    ['DSA Practice', '/problems'],
    ['Pricing', '/pricing'],
  ]
  const items = links.map(([name, to]) => (
    <Link key={to} to={to} onClick={() => setMobileMenuOpen(false)}>
      {name}
    </Link>
  ))
  return (
    <header
      className="lh-top lh-header-elevate safe-area-pt"
      data-scrolled={scrolled ? 'true' : undefined}
    >
      <div className="lh-wrap lh-row">
        <Wordmark to={isAuthenticated ? '/dashboard' : '/'} />
        <nav className="hidden lg:flex" aria-label="Main Navigation">
          {items}
        </nav>
        <div className="lh-row lh-actions">
          {isFeatureEnabled && (
            <button
              type="button"
              className="hidden lg:grid"
              aria-label="Personalize exams"
              title="Personalize exams"
              onClick={personalize}
            >
              <Globe2 size={20} aria-hidden="true" />
            </button>
          )}
          {onOpenShortcuts && (
            <button
              type="button"
              aria-label="Keyboard Shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden lg:grid"
              onClick={onOpenShortcuts}
            >
              <Keyboard size={20} aria-hidden="true" />
            </button>
          )}
          <Link className="lh-login" to={isAuthenticated ? '/dashboard' : '/auth'}>
            {isAuthenticated ? 'Dashboard' : 'Sign In'}
          </Link>
          {!isAuthenticated && (
            <Link className="lh-button hidden sm:inline-flex" to="/auth?mode=signup">
              Create account <ArrowRight size={17} aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            ref={menuToggle}
            aria-controls="public-mobile-navigation"
            onClick={() => setMobileMenuOpen(open => !open)}
            className="grid lg:hidden"
            aria-label={mobileMenuOpen ? 'Close Menu' : 'Open Menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </div>
      <nav
        id="public-mobile-navigation"
        aria-label="Mobile navigation"
        hidden={!mobileMenuOpen}
        className="lh-mobile lg:hidden"
      >
        {items}
        {isFeatureEnabled && (
          <button type="button" className="flex min-h-11 items-center" onClick={personalize}>
            Personalize exams
          </button>
        )}
        {!isAuthenticated && <Link to="/auth?mode=signup">Create account</Link>}
        <button
          type="button"
          className="lh-button flex w-full"
          onClick={() => {
            setMobileMenuOpen(false)
            vtNavigate('/practice')
          }}
        >
          Start Free Practice
        </button>
      </nav>
    </header>
  )
}
export default PublicHeader
