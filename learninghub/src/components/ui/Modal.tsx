import { Fragment, type ReactNode, useEffect, useCallback, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { m, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { cn } from '../../utils/cn'
import { Button } from './Button'

let openModalCount = 0

function lockScroll() {
  openModalCount += 1
  if (openModalCount === 1) {
    document.body.style.overflow = 'hidden'
    const main = document.getElementById('main-content')
    if (main) main.style.overflowY = 'hidden'
  }
}

function unlockScroll() {
  openModalCount = Math.max(0, openModalCount - 1)
  if (openModalCount === 0) {
    document.body.style.overflow = ''
    const main = document.getElementById('main-content')
    if (main) main.style.overflowY = ''
  }
}

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title?: string
  description?: string
  children: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full'
  showCloseButton?: boolean
  closeOnOverlayClick?: boolean
  closeOnEscape?: boolean
  footer?: ReactNode
  className?: string
}

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  size = 'md',
  showCloseButton = true,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  footer,
  className,
}: ModalProps) {
  const modalRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  // Handle escape key
  const handleEscape = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeOnEscape) {
        onClose()
      }
    },
    [closeOnEscape, onClose]
  )

  useEffect(() => {
    if (!isOpen) return
    document.addEventListener('keydown', handleEscape)
    lockScroll()

    return () => {
      document.removeEventListener('keydown', handleEscape)
      unlockScroll()
    }
  }, [isOpen, handleEscape])

  // Scoped focus trap (never grabs a parent/sibling dialog)
  useEffect(() => {
    if (!isOpen) return
    const modal = modalRef.current
    if (!modal) return

    const previousActive = document.activeElement as HTMLElement | null
    const selector =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

    let focusableElements = modal.querySelectorAll<HTMLElement>(selector)
    const updateFocusableElements = () => {
      focusableElements = modal.querySelectorAll<HTMLElement>(selector)
    }

    focusableElements[0]?.focus()

    const handleTabKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      updateFocusableElements()
      if (focusableElements.length === 0) return
      const currentFirst = focusableElements[0]
      const currentLast = focusableElements[focusableElements.length - 1]

      if (e.shiftKey && document.activeElement === currentFirst) {
        e.preventDefault()
        currentLast?.focus()
      } else if (!e.shiftKey && document.activeElement === currentLast) {
        e.preventDefault()
        currentFirst?.focus()
      }
    }

    const observer = new MutationObserver(updateFocusableElements)
    observer.observe(modal, { childList: true, subtree: true })

    modal.addEventListener('keydown', handleTabKey)
    return () => {
      observer.disconnect()
      modal.removeEventListener('keydown', handleTabKey)
      previousActive?.focus?.()
    }
  }, [isOpen])

  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    full: 'max-w-full mx-4',
  }

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <Fragment>
          {/* Backdrop */}
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50"
            onClick={closeOnOverlayClick ? onClose : undefined}
            aria-hidden="true"
          />

          {/* Modal */}
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 safe-area-pt safe-area-pb">
            <m.div
              ref={modalRef}
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 14 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? titleId : undefined}
              aria-describedby={description ? descriptionId : undefined}
              className={cn(
                'relative w-full bg-white/95 dark:bg-gray-900/95 text-gray-900 dark:text-gray-100 rounded-3xl shadow-2xl backdrop-blur-2xl border border-slate-200/80 dark:border-slate-800/80',
                'max-h-[90dvh] sm:max-h-[85dvh] flex flex-col overflow-hidden',
                // eslint-disable-next-line security/detect-object-injection
                sizeClasses[size],
                className
              )}
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              {(title ?? showCloseButton) && (
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800">
                  <div className="flex-1 min-w-0">
                    {title && (
                      <h2
                        id={titleId}
                        className="text-lg font-semibold text-gray-900 dark:text-white"
                      >
                        {title}
                      </h2>
                    )}
                    {description && (
                      <p
                        id={descriptionId}
                        className="mt-1 text-sm text-gray-500 dark:text-gray-400"
                      >
                        {description}
                      </p>
                    )}
                  </div>
                  {showCloseButton && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={onClose}
                      aria-label="Close modal"
                      className="ml-4 min-h-[44px] min-w-[44px]"
                    >
                      <X className="h-5 w-5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              )}

              {/* Content */}
              <div className="px-6 py-4 flex-1 overflow-y-auto overscroll-contain">{children}</div>

              {/* Footer */}
              {footer && (
                <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/50">
                  {footer}
                </div>
              )}
            </m.div>
          </div>
        </Fragment>
      )}
    </AnimatePresence>,
    document.body
  )
}
