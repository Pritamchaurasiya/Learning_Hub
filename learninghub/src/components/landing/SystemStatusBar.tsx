import { memo } from 'react'
import { useNetworkStatus } from '../../hooks/useNetworkStatus'
import { Keyboard, Wifi, WifiOff } from 'lucide-react'

interface SystemStatusBarProps {
  onOpenKeyboardShortcuts?: () => void
}

export const SystemStatusBar = memo(function SystemStatusBar({
  onOpenKeyboardShortcuts,
}: SystemStatusBarProps) {
  const { isOnline } = useNetworkStatus()
  const ConnectionIcon = isOnline ? Wifi : WifiOff
  return (
    <div className="bg-slate-950 border-b border-slate-800/80 px-4 py-2 text-xs text-slate-400 font-mono">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <span role="status" className="flex items-center gap-2 text-slate-200">
          <ConnectionIcon aria-hidden="true" className="h-4 w-4" />
          {isOnline ? 'Browser online' : 'Browser offline'}
        </span>
        <div className="flex items-center gap-3">
          {onOpenKeyboardShortcuts && (
            <button
              onClick={onOpenKeyboardShortcuts}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 hover:border-slate-700 transition-colors text-[11px]"
              title="View Keyboard Shortcuts"
            >
              <Keyboard className="w-3 h-3 text-slate-400" />
              <span>Press</span>
              <kbd className="px-1 py-0.2 bg-slate-950 rounded border border-slate-700 font-bold text-amber-400">
                ?
              </kbd>
            </button>
          )}
        </div>
      </div>
    </div>
  )
})

export default SystemStatusBar
