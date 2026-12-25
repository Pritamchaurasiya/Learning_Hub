import { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useFocusTrap } from '../../hooks/useFocus'
import { X, Keyboard } from 'lucide-react'

interface KeyboardShortcutsModalProps {
  isOpen: boolean
  onClose: () => void
}

const shortcutGroups = [
  {
    title: 'On this page',
    items: [
      { keys: ['Tab'], description: 'Move to the next control' },
      { keys: ['Shift', 'Tab'], description: 'Move to the previous control' },
      { keys: ['Enter'], description: 'Activate the focused link or button' },
      { keys: ['?'], description: 'Toggle this shortcuts guide' },
      { keys: ['Esc'], description: 'Close the guide' },
    ],
  },
]

export function KeyboardShortcutsModal({ isOpen, onClose }: KeyboardShortcutsModalProps) {
  const dialog = useFocusTrap(isOpen)
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
        />

        {/* Modal Dialog */}
        <motion.section
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-labelledby="landing-shortcuts-title"
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-2xl p-6 shadow-2xl z-10 text-white"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
                <Keyboard className="w-4 h-4 text-blue-400" />
              </div>
              <div>
                <h3 id="landing-shortcuts-title" className="text-base font-bold text-white">
                  Keyboard Shortcuts
                </h3>
                <p className="text-xs text-slate-400">
                  Power-user keybindings for zero-mouse study
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Close shortcuts"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="py-4 space-y-6 max-h-[60vh] overflow-y-auto">
            {shortcutGroups.map(group => (
              <div key={group.title}>
                <h4 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-3">
                  {group.title}
                </h4>
                <div className="space-y-2">
                  {group.items.map(item => (
                    <div
                      key={item.description}
                      className="flex items-center justify-between p-2 rounded-lg bg-slate-950/60 border border-slate-800/80 text-xs"
                    >
                      <span className="text-slate-300">{item.description}</span>
                      <div className="flex items-center gap-1">
                        {item.keys.map(k => (
                          <kbd
                            key={k}
                            className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] font-bold text-amber-400 shadow-sm"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
            <span>
              Press{' '}
              <kbd className="px-1.5 py-0.5 bg-slate-800 rounded border border-slate-700 text-amber-400">
                Esc
              </kbd>{' '}
              to dismiss
            </span>
            <span>LearningHub Studio Engine</span>
          </div>
        </motion.section>
      </div>
    </AnimatePresence>
  )
}

export default KeyboardShortcutsModal
