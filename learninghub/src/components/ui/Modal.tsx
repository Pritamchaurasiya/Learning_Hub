import { Fragment, type ReactNode, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { cn } from '../../utils/cn'
import { Button } from './Button'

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
    if (isOpen) {
      document.addEventListener('keydown', handleEscape)
      document.body.style.overflow = 'hidden'
    }

    return () => {
      document.removeEventListener('keydown', handleEscape)
      document.body.style.overflow = ''
    }
  }, [isOpen, handleEscape])

  // Focus trap
  useEffect(() => {
    if (!isOpen) return

    const modal = document.querySelector('[role="dialog"]')
    if (!modal) return

    let focusableElements = modal.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    )

    const updateFocusableElements = () => {
      focusableElements = modal.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
    }

    const firstElement = focusableElements[0] as HTMLElement

    firstElement?.focus()

    const handleTabKey = (e: Event) => {
      const keyboardEvent = e as KeyboardEvent
      if (keyboardEvent.key !== 'Tab') return

      // Re-query in case DOM changed
      updateFocusableElements()
      const currentFirst = focusableElements[0] as HTMLElement
      const currentLast = focusableElements[focusableElements.length - 1] as HTMLElement

      if (keyboardEvent.shiftKey && document.activeElement === currentFirst) {
        keyboardEvent.preventDefault()
        currentLast?.focus()
      } else if (!keyboardEvent.shiftKey && document.activeElement === currentLast) {
        keyboardEvent.preventDefault()
        currentFirst?.focus()
      }
    }

    // Use MutationObserver to detect content changes and update focusable elements
    const observer = new MutationObserver(updateFocusableElements)
    observer.observe(modal, { childList: true, subtree: true })

    modal.addEventListener('keydown', handleTabKey as EventListener)
    return () => {
      observer.disconnect()
      modal.removeEventListener('keydown', handleTabKey as EventListener)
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
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50"
            onClick={closeOnOverlayClick ? onClose : undefined}
            aria-hidden="true"
          />

          {/* Modal */}
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? 'modal-title' : undefined}
              aria-describedby={description ? 'modal-description' : undefined}
              className={cn(
                'relative w-full bg-white/95 dark:bg-gray-900/95 text-gray-900 dark:text-gray-100 rounded-3xl shadow-2xl backdrop-blur-2xl border border-white/20 dark:border-gray-800/50',
                'max-h-[90vh] sm:max-h-[85vh] flex flex-col overflow-hidden',
                // eslint-disable-next-line security/detect-object-injection
                sizeClasses[size],
                className
              )}
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              {(title ?? showCloseButton) && (
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800">
                  <div className="flex-1">
                    {title && (
                      <h2
                        id="modal-title"
                        className="text-lg font-semibold text-gray-900 dark:text-white"
                      >
                        {title}
                      </h2>
                    )}
                    {description && (
                      <p
                        id="modal-description"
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
                      className="ml-4"
                    >
                      <X className="h-5 w-5" />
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
            </motion.div>
          </div>
        </Fragment>
      )}
    </AnimatePresence>,
    document.body
  )
}
