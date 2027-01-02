import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useId,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Subtitles,
  RotateCcw,
  BookmarkPlus,
  Loader2,
  AlertCircle,
  Columns2,
  ListVideo,
  FileText,
  SlidersHorizontal,
} from 'lucide-react'
import { cn } from '../../utils/cn'

export interface VideoSource {
  src: string
  type: string
  label?: string
}

export interface VideoCaptionTrack {
  src: string
  srclang: string
  label: string
  default?: boolean
}

export interface VideoChapter {
  time: number
  title: string
}

export interface VideoTranscriptCue {
  id: string
  start: number
  end: number
  text: string
}

export interface VideoResumeMeta {
  title?: string
  route?: string
}

export interface VideoPlayerProps {
  /** Primary video URL (MP4/WebM/HLS `.m3u8`). Optional so missing videos render an honest state. */
  src?: string | null
  /** Optional multi-source negotiation (WebM VP9/AV1 + MP4 fallback) or quality options. */
  sources?: VideoSource[]
  poster?: string | null
  title?: string
  description?: string
  durationLabel?: string
  captions?: VideoCaptionTrack[]
  chapters?: VideoChapter[]
  /** Stable key used to persist playback resume position in localStorage. */
  storageKey?: string
  /** Optional metadata saved alongside resume time for Continue Learning & Command Palette. */
  persistMeta?: VideoResumeMeta
  /** Optional external seek request timestamp (seconds) plus monotonic token. */
  seekRequest?: { time: number; id: number } | null
  /** Defer poster & metadata downloads when placed below the fold. */
  lazy?: boolean
  width?: number
  height?: number
  className?: string
  theaterMode?: boolean
  onToggleTheater?: () => void
  onPinNote?: (timestampSeconds: number, formatted: string) => void
  onTimeUpdate?: (currentTime: number, duration: number) => void
  onEnded?: () => void
  autoPlayMuted?: boolean
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2]

/** Allows only safe media URL schemes (`https:`, `http:`, `blob:`, or single-slash relative paths). */
export function sanitizeMediaUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') || trimmed.includes('\\') ? null : trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'blob:'
    ) {
      return trimmed
    }
    return null
  } catch {
    return null
  }
}

function parseVttTimestamp(token: string): number | null {
  const cleaned = token.trim().split(' ')[0] ?? ''
  const parts = cleaned.replace(',', '.').split(':')
  if (parts.length !== 2 && parts.length !== 3) return null
  const nums = parts.map(Number)
  if (nums.some(n => !Number.isFinite(n) || n < 0)) return null
  return nums.length === 3 ? nums[0]! * 3600 + nums[1]! * 60 + nums[2]! : nums[0]! * 60 + nums[1]!
}

/** Lightweight linear WebVTT parser for synchronized clickable transcripts. */
export function parseVttCues(rawVtt: string): VideoTranscriptCue[] {
  const lines = rawVtt.replace(/\r\n?/g, '\n').split('\n')
  const cues: VideoTranscriptCue[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]?.trim() ?? ''
    const arrowIdx = line.indexOf('-->')
    if (arrowIdx !== -1) {
      const start = parseVttTimestamp(line.slice(0, arrowIdx))
      const end = parseVttTimestamp(line.slice(arrowIdx + 3))
      i++
      const textLines: string[] = []
      while (i < lines.length && (lines[i]?.trim() ?? '') !== '') {
        textLines.push(lines[i]!.trim())
        i++
      }
      const text = textLines.join(' ').trim()
      if (start !== null && end !== null && end >= start && text) {
        cues.push({ id: `cue-${cues.length}-${Math.round(start)}`, start, end, text })
      }
    } else {
      i++
    }
  }
  return cues
}

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${mins}:${String(secs).padStart(2, '0')}`
}

/**
 * Accessible, zero-CLS HTML5 video player with real media element bindings:
 * - Play/pause, mute, volume, playback rate (0.5x–2x), seek scrubber, buffered bar
 * - Scoped fullscreen (container, not `documentElement`), PiP, theater mode toggle
 * - Captions `<track>` toggle, chapter markers, timestamped note pinning
 * - Keyboard shortcuts (Space/K, M, F, P, J/L, ←/→, ↑/↓, C, 0–9)
 * - Resume-from-last-position persistence (`localStorage`)
 * - Below-the-fold lazy loading (`loading="lazy"` + `IntersectionObserver` fallback)
 * - Live `prefers-reduced-motion` guard pausing autoplaying media
 */
export function VideoPlayer({
  src,
  sources,
  poster,
  title = 'Video lesson',
  description,
  durationLabel,
  captions = [],
  chapters = [],
  storageKey,
  persistMeta,
  seekRequest,
  lazy = false,
  width = 1280,
  height = 720,
  className,
  theaterMode = false,
  onToggleTheater,
  onPinNote,
  onTimeUpdate,
  onEnded,
  autoPlayMuted = false,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const scrubberRef = useRef<HTMLDivElement>(null)
  const timeTooltipId = useId()
  const speedSelectId = useId()
  const qualitySelectId = useId()

  const safePoster = sanitizeMediaUrl(poster)
  const safeCaptions: VideoCaptionTrack[] = captions.flatMap(track => {
    const safeSrc = sanitizeMediaUrl(track.src)
    return safeSrc ? [{ ...track, src: safeSrc }] : []
  })

  const rawResolvedSources: VideoSource[] =
    sources && sources.length > 0
      ? sources.flatMap(s => {
          const safeSrc = sanitizeMediaUrl(s.src)
          return safeSrc ? [{ ...s, src: safeSrc }] : []
        })
      : (() => {
          const safeSrc = sanitizeMediaUrl(src)
          if (!safeSrc) return []
          return [
            {
              src: safeSrc,
              type: safeSrc.toLowerCase().endsWith('.webm')
                ? 'video/webm'
                : safeSrc.toLowerCase().endsWith('.m3u8')
                  ? 'application/vnd.apple.mpegurl'
                  : 'video/mp4',
            },
          ]
        })()

  const labeledSources = rawResolvedSources.filter(s => Boolean(s.label))
  const [selectedSourceIdx, setSelectedSourceIdx] = useState(0)
  const resolvedSources =
    labeledSources.length > 1 && selectedSourceIdx < rawResolvedSources.length
      ? [
          rawResolvedSources[selectedSourceIdx]!,
          ...rawResolvedSources.filter((_, idx) => idx !== selectedSourceIdx),
        ]
      : rawResolvedSources

  const sourceSignature = rawResolvedSources.map(s => `${s.src}:${s.type}`).join('|')
  const hasMedia = resolvedSources.length > 0
  const isHlsOnly =
    hasMedia &&
    resolvedSources.every(
      s => s.type.includes('mpegurl') || s.src.toLowerCase().split(/[?#]/)[0]!.endsWith('.m3u8')
    )
  const canPlayNativeHls =
    typeof document !== 'undefined' &&
    typeof document.createElement('video').canPlayType === 'function' &&
    Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl'))

  const [shouldLoadMedia, setShouldLoadMedia] = useState(!lazy)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isBuffering, setIsBuffering] = useState(false)
  const [isMuted, setIsMuted] = useState(autoPlayMuted)
  const [volume, setVolume] = useState(autoPlayMuted ? 0 : 1)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [bufferedEnd, setBufferedEnd] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [captionsEnabled, setCaptionsEnabled] = useState(safeCaptions.some(c => c.default))
  const [chaptersOpen, setChaptersOpen] = useState(false)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [transcriptCues, setTranscriptCues] = useState<VideoTranscriptCue[]>([])
  const [transcriptError, setTranscriptError] = useState<string | null>(null)
  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const [hoverPct, setHoverPct] = useState(0)
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [resumeRestored, setResumeRestored] = useState<number | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const lastSavedRef = useRef(0)
  const lastCallbackRef = useRef(0)

  // Clear auto-hide timer on unmount to prevent updates on unmounted trees
  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current)
      }
    }
  }, [])

  // Flag browsers without native HLS support honestly (no heavy hls.js bundle added)
  useEffect(() => {
    if (isHlsOnly && !canPlayNativeHls) {
      setMediaError(
        'This browser cannot play HLS (.m3u8) streams natively. Try Safari or an MP4/WebM source.'
      )
    }
  }, [isHlsOnly, canPlayNativeHls])

  // Load VTT transcript on demand when transcript panel is opened
  const primaryCaptionSrc = safeCaptions[0]?.src ?? null
  useEffect(() => {
    if (!transcriptOpen || !primaryCaptionSrc) return
    let active = true
    setTranscriptError(null)
    fetch(primaryCaptionSrc)
      .then(res => {
        if (!res.ok) throw new Error('Transcript unavailable')
        return res.text()
      })
      .then(text => {
        if (!active) return
        setTranscriptCues(parseVttCues(text))
      })
      .catch(() => {
        if (!active) return
        setTranscriptCues([])
        setTranscriptError('Transcript could not be loaded for this lesson.')
      })
    return () => {
      active = false
    }
  }, [transcriptOpen, primaryCaptionSrc])

  // IntersectionObserver fallback when native `loading="lazy"` on HTMLMediaElement is unsupported
  useEffect(() => {
    if (!lazy || shouldLoadMedia) return
    const supportsNative =
      typeof HTMLMediaElement !== 'undefined' &&
      Object.prototype.hasOwnProperty.call(HTMLMediaElement.prototype, 'loading')
    if (supportsNative) {
      setShouldLoadMedia(true)
      return
    }
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShouldLoadMedia(true)
      return
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setShouldLoadMedia(true)
          observer.disconnect()
        }
      },
      { rootMargin: '200px 0px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [lazy, shouldLoadMedia])

  // Pause autoplaying video if user enables prefers-reduced-motion live
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = (prefersReduced: boolean) => {
      const video = videoRef.current
      if (prefersReduced && autoPlayMuted && video) {
        video.removeAttribute('autoplay')
        video.pause()
      }
    }
    sync(mq.matches)
    const onChange = (e: MediaQueryListEvent) => sync(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [autoPlayMuted])

  // Keep `<video>` element properties synced with React controls
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = isMuted
    video.volume = isMuted ? 0 : Math.max(0, Math.min(1, volume))
  }, [isMuted, volume])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.playbackRate = playbackRate
  }, [playbackRate])

  // Toggle caption tracks
  useEffect(() => {
    const video = videoRef.current
    if (!video?.textTracks) return
    for (let i = 0; i < video.textTracks.length; i++) {
      const track = video.textTracks[i]
      if (track) track.mode = captionsEnabled && i === 0 ? 'showing' : 'hidden'
    }
  }, [captionsEnabled, hasMedia, shouldLoadMedia])

  // External seek requests (e.g., clicking a pinned timestamped note)
  useEffect(() => {
    if (!seekRequest || !videoRef.current) return
    const video = videoRef.current
    video.currentTime = Math.max(0, Math.min(duration || seekRequest.time, seekRequest.time))
    setCurrentTime(video.currentTime)
  }, [seekRequest, duration])

  // Track fullscreen changes cleanly
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // Auto-hide controls while playing on pointer devices
  const pingControls = useCallback(() => {
    setControlsVisible(true)
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current)
    if (isPlaying) {
      hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 3000)
    }
  }, [isPlaying])

  useEffect(() => {
    if (!isPlaying) {
      setControlsVisible(true)
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current)
    }
  }, [isPlaying])

  // Reset error & restore position when source list changes
  useEffect(() => {
    setMediaError(
      isHlsOnly && !canPlayNativeHls
        ? 'This browser cannot play HLS (.m3u8) streams natively. Try Safari or an MP4/WebM source.'
        : null
    )
    setCurrentTime(0)
    setDuration(0)
    setBufferedEnd(0)
    setIsPlaying(false)
    setResumeRestored(null)
    setSelectedSourceIdx(0)
    setTranscriptCues([])
    setTranscriptError(null)
    lastSavedRef.current = 0
  }, [sourceSignature, isHlsOnly, canPlayNativeHls])

  const persistPosition = useCallback(
    (time: number, total: number) => {
      if (!storageKey || total <= 0) return
      const now = Date.now()
      if (now - lastSavedRef.current < 2500 && time < total - 2) return
      lastSavedRef.current = now
      try {
        if (time >= total - 2) {
          localStorage.removeItem(storageKey)
        } else {
          localStorage.setItem(
            storageKey,
            JSON.stringify({
              time,
              duration: total,
              title: persistMeta?.title ?? title,
              route:
                persistMeta?.route ??
                (typeof window !== 'undefined' ? window.location.pathname : undefined),
              updatedAt: now,
            })
          )
        }
      } catch {
        // Ignore storage quota errors
      }
    },
    [storageKey, persistMeta?.title, persistMeta?.route, title]
  )

  const handleLoadedMetadata = () => {
    const video = videoRef.current
    if (!video) return
    setDuration(Number.isFinite(video.duration) ? video.duration : 0)
    video.playbackRate = playbackRate
    video.muted = isMuted
    if (storageKey) {
      try {
        const raw = localStorage.getItem(storageKey)
        if (raw) {
          const parsed = Number.isFinite(Number(raw))
            ? { time: Number(raw) }
            : (JSON.parse(raw) as { time?: number })
          if (
            typeof parsed.time === 'number' &&
            parsed.time > 3 &&
            parsed.time < video.duration - 5
          ) {
            video.currentTime = parsed.time
            setCurrentTime(parsed.time)
            setResumeRestored(parsed.time)
          }
        }
      } catch {
        // Ignore malformed localStorage
      }
    }
  }

  const handleQualityChange = (nextIdx: number) => {
    const video = videoRef.current
    const prevTime = video?.currentTime ?? currentTime
    const wasPlaying = video ? !video.paused : isPlaying
    setSelectedSourceIdx(nextIdx)
    window.setTimeout(() => {
      const v = videoRef.current
      if (!v) return
      v.load()
      v.currentTime = prevTime
      v.playbackRate = playbackRate
      if (wasPlaying) {
        void v.play().catch(() => setIsPlaying(false))
      }
    }, 0)
  }

  const togglePlay = useCallback(async () => {
    const video = videoRef.current
    if (!video) return
    setMediaError(null)
    try {
      if (video.paused || video.ended) {
        await video.play()
        setIsPlaying(true)
      } else {
        video.pause()
        setIsPlaying(false)
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setMediaError('Autoplay was blocked by your browser. Click Play again to start.')
      } else {
        setMediaError('Could not play this video stream right now.')
      }
      setIsPlaying(false)
    }
  }, [])

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current
      if (!video) return
      const next = Math.max(0, Math.min(video.duration || duration || 0, video.currentTime + delta))
      video.currentTime = next
      setCurrentTime(next)
    },
    [duration]
  )

  const seekToTime = useCallback(
    (targetSeconds: number) => {
      const video = videoRef.current
      const clamped = Math.max(
        0,
        Math.min(video?.duration || duration || targetSeconds, targetSeconds)
      )
      if (video) {
        video.currentTime = clamped
      }
      setCurrentTime(clamped)
    },
    [duration]
  )

  const seekToPercent = useCallback(
    (pct: number) => {
      const video = videoRef.current
      if (!video || !duration) return
      const clamped = Math.max(0, Math.min(1, pct))
      video.currentTime = clamped * duration
      setCurrentTime(video.currentTime)
    },
    [duration]
  )

  const toggleMute = useCallback(() => {
    setIsMuted(prev => {
      const next = !prev
      if (!next && volume === 0) setVolume(0.8)
      return next
    })
  }, [volume])

  const toggleFullscreen = useCallback(async () => {
    const host = containerRef.current
    if (!host) return
    try {
      if (!document.fullscreenElement) {
        await host.requestFullscreen?.()
      } else {
        await document.exitFullscreen?.()
      }
    } catch {
      // Fullscreen unsupported or denied
    }
  }, [])

  const togglePiP = useCallback(async () => {
    const video = videoRef.current as
      | (HTMLVideoElement & {
          requestPictureInPicture?: () => Promise<unknown>
        })
      | null
    if (!video || !document.pictureInPictureEnabled) return
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture?.()
      } else {
        await video.requestPictureInPicture?.()
      }
    } catch {
      // PiP unsupported or denied
    }
  }, [])

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    ) {
      return
    }
    if (!hasMedia) return
    pingControls()
    const key = e.key.toLowerCase()
    if (key === ' ' || key === 'k') {
      e.preventDefault()
      void togglePlay()
    } else if (key === 'm') {
      e.preventDefault()
      toggleMute()
    } else if (key === 'f') {
      e.preventDefault()
      void toggleFullscreen()
    } else if (key === 'p') {
      e.preventDefault()
      void togglePiP()
    } else if (key === 'j') {
      e.preventDefault()
      seekBy(-10)
    } else if (key === 'l') {
      e.preventDefault()
      seekBy(10)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      seekBy(-5)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      seekBy(5)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIsMuted(false)
      setVolume(v => Math.min(1, Number((v + 0.1).toFixed(2))))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setVolume(v => Math.max(0, Number((v - 0.1).toFixed(2))))
    } else if (key === 'c' && captions.length > 0) {
      e.preventDefault()
      setCaptionsEnabled(prev => !prev)
    } else if (/^[0-9]$/.test(key)) {
      e.preventDefault()
      seekToPercent(Number(key) / 10)
    }
  }

  const handleScrubberClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const bar = scrubberRef.current
    if (!bar || !duration) return
    const rect = bar.getBoundingClientRect()
    seekToPercent((e.clientX - rect.left) / rect.width)
  }

  const handleScrubberMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    const bar = scrubberRef.current
    if (!bar || !duration) return
    const rect = bar.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    setHoverPct(pct * 100)
    setHoverTime(pct * duration)
  }

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0
  const canPiP = typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled)

  const activeChapter =
    chapters.length > 0
      ? ([...chapters].reverse().find(ch => currentTime >= ch.time) ?? chapters[0])
      : null

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseMove={pingControls}
      onFocus={pingControls}
      role="region"
      aria-label={`Video player: ${title}`}
      className={cn(
        'relative flex w-full flex-col bg-slate-950 overflow-hidden select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
        className
      )}
    >
      <div
        className={cn(
          'relative w-full bg-slate-950 overflow-hidden',
          isFullscreen ? 'flex-1 min-h-0' : 'aspect-video'
        )}
      >
        {hasMedia && shouldLoadMedia ? (
          <video
            ref={videoRef}
            width={width}
            height={height}
            poster={safePoster ?? undefined}
            preload={lazy ? 'none' : 'metadata'}
            playsInline
            autoPlay={autoPlayMuted}
            loop={autoPlayMuted}
            muted={isMuted}
            {...(lazy ? ({ loading: 'lazy' } as Record<string, string>) : {})}
            className="h-full w-full object-contain"
            onClick={() => void togglePlay()}
            onLoadedMetadata={handleLoadedMetadata}
            onPlay={() => {
              setIsPlaying(true)
              setIsBuffering(false)
            }}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => setIsBuffering(true)}
            onCanPlay={() => setIsBuffering(false)}
            onTimeUpdate={e => {
              const v = e.currentTarget
              setCurrentTime(v.currentTime)
              if (v.buffered.length > 0) {
                setBufferedEnd(v.buffered.end(v.buffered.length - 1))
              }
              persistPosition(v.currentTime, v.duration)
              const now = Date.now()
              if (onTimeUpdate && now - lastCallbackRef.current >= 250) {
                lastCallbackRef.current = now
                onTimeUpdate(v.currentTime, v.duration)
              }
            }}
            onEnded={() => {
              setIsPlaying(false)
              if (storageKey) {
                try {
                  localStorage.removeItem(storageKey)
                } catch {
                  // Ignore
                }
              }
              onEnded?.()
            }}
            onError={() => {
              setIsBuffering(false)
              setIsPlaying(false)
              setMediaError('This video failed to load. Check your connection or retry.')
            }}
          >
            {resolvedSources.map(source => (
              <source
                key={`${source.src}-${source.label ?? ''}`}
                src={source.src}
                type={source.type}
              />
            ))}
            {safeCaptions.map(track => (
              <track
                key={`${track.srclang}-${track.src}`}
                src={track.src}
                kind="captions"
                srcLang={track.srclang}
                label={track.label}
                default={track.default}
              />
            ))}
          </video>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/60 p-6 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-400/25 bg-indigo-500/15 text-indigo-300">
              <Play className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-slate-100">{title}</h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-300">
              {description ??
                'No recorded video stream is attached to this lesson yet. Use the overview, code sandbox, and notes below to study interactively.'}
            </p>
            {durationLabel && (
              <span className="mt-3 rounded-full border border-slate-700 bg-slate-900/80 px-3 py-1 font-mono text-[11px] text-slate-300">
                Estimated study time: {durationLabel}
              </span>
            )}
          </div>
        )}

        {/* Buffering indicator */}
        {isBuffering && hasMedia && !mediaError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/30">
            <Loader2 className="h-10 w-10 animate-spin text-white" aria-label="Buffering video" />
          </div>
        )}

        {/* Resume badge */}
        {resumeRestored !== null && !isPlaying && hasMedia && !mediaError && (
          <div className="absolute left-4 top-4 flex items-center gap-2 rounded-xl border border-white/15 bg-slate-950/85 px-3 py-1.5 text-xs text-slate-100 backdrop-blur-md">
            <span>Resumed at {formatVideoTime(resumeRestored)}</span>
            <button
              type="button"
              onClick={() => {
                const video = videoRef.current
                if (video) video.currentTime = 0
                setCurrentTime(0)
                setResumeRestored(null)
              }}
              className="font-semibold text-indigo-300 hover:text-indigo-200 underline"
            >
              Start over
            </button>
          </div>
        )}

        {/* Error state */}
        {mediaError && (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/92 p-6 text-center"
          >
            <AlertCircle className="h-9 w-9 text-rose-400" aria-hidden="true" />
            <p className="max-w-sm text-sm text-slate-200">{mediaError}</p>
            <button
              type="button"
              onClick={() => {
                if (isHlsOnly && !canPlayNativeHls) return
                setMediaError(null)
                videoRef.current?.load()
                void togglePlay()
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Retry playback
            </button>
          </div>
        )}

        {/* Floating Chapters menu */}
        {chaptersOpen && chapters.length > 0 && hasMedia && (
          <div
            role="menu"
            aria-label="Video chapters"
            className="absolute bottom-20 right-3 z-20 max-h-60 w-64 overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/95 p-2 shadow-2xl backdrop-blur-md"
          >
            <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Chapters
            </p>
            {chapters.map(ch => {
              const isActive = activeChapter?.time === ch.time && activeChapter.title === ch.title
              return (
                <button
                  key={`${ch.time}-${ch.title}`}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    seekToTime(ch.time)
                    setChaptersOpen(false)
                  }}
                  className={cn(
                    'flex w-full min-h-[40px] items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors',
                    isActive
                      ? 'bg-indigo-600/30 text-indigo-200'
                      : 'text-slate-200 hover:bg-white/10'
                  )}
                >
                  <span className="truncate">{ch.title}</span>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                    {formatVideoTime(ch.time)}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {/* Synchronized clickable VTT Transcript overlay */}
        {transcriptOpen && primaryCaptionSrc && hasMedia && (
          <div
            role="region"
            aria-label="Video transcript"
            className="absolute inset-y-3 right-3 z-20 flex w-72 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-950/95 shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Transcript
              </span>
              <button
                type="button"
                onClick={() => setTranscriptOpen(false)}
                aria-label="Close transcript"
                className="rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-white/10"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {transcriptError ? (
                <p className="p-2 text-xs text-slate-400">{transcriptError}</p>
              ) : transcriptCues.length === 0 ? (
                <p className="p-2 text-xs text-slate-400">No transcript cues available.</p>
              ) : (
                transcriptCues.map(cue => {
                  const isActive = currentTime >= cue.start && currentTime <= cue.end
                  return (
                    <button
                      key={cue.id}
                      type="button"
                      onClick={() => seekToTime(cue.start)}
                      className={cn(
                        'flex w-full gap-2 rounded-xl px-2.5 py-2 text-left text-xs leading-relaxed transition-colors',
                        isActive
                          ? 'bg-indigo-600/35 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      )}
                    >
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-indigo-300 mt-0.5">
                        {formatVideoTime(cue.start)}
                      </span>
                      <span>{cue.text}</span>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Control bar (docked below stage outside fullscreen so captions/video are never obscured) */}
      {hasMedia && (
        <div
          className={cn(
            isFullscreen
              ? cn(
                  'absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent px-3 pb-3 pt-10 transition-opacity duration-200 sm:px-4',
                  controlsVisible || !isPlaying || chaptersOpen || transcriptOpen
                    ? 'opacity-100'
                    : 'opacity-0 pointer-events-none'
                )
              : 'border-t border-white/10 bg-slate-950 px-3 pb-2.5 pt-2 sm:px-4'
          )}
        >
          {/* Scrubber & clickable chapters */}
          <div className="relative mb-2">
            {hoverTime !== null && (
              <div
                id={timeTooltipId}
                className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-white shadow"
                style={{ left: `${Math.max(4, Math.min(96, hoverPct))}%` }}
              >
                {formatVideoTime(hoverTime)}
              </div>
            )}
            <div
              ref={scrubberRef}
              role="slider"
              tabIndex={0}
              aria-label="Seek video position"
              aria-valuemin={0}
              aria-valuemax={Math.floor(duration)}
              aria-valuenow={Math.floor(currentTime)}
              aria-valuetext={`${formatVideoTime(currentTime)} of ${formatVideoTime(duration)}`}
              onClick={handleScrubberClick}
              onMouseMove={handleScrubberMove}
              onMouseLeave={() => setHoverTime(null)}
              onKeyDown={e => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault()
                  seekBy(-5)
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault()
                  seekBy(5)
                }
              }}
              className="group/scrub relative flex h-5 cursor-pointer items-center"
            >
              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/20 transition-all group-hover/scrub:h-2">
                <div
                  className="absolute inset-y-0 left-0 bg-white/35"
                  style={{ width: `${bufferedPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-indigo-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {duration > 0 &&
                chapters.map(ch => (
                  <button
                    key={`${ch.time}-${ch.title}`}
                    type="button"
                    title={`${ch.title} (${formatVideoTime(ch.time)})`}
                    aria-label={`Jump to chapter ${ch.title} at ${formatVideoTime(ch.time)}`}
                    onClick={e => {
                      e.stopPropagation()
                      seekToTime(ch.time)
                    }}
                    className="absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 hover:scale-125 hover:bg-indigo-300 transition-transform"
                    style={{ left: `${Math.max(0, Math.min(100, (ch.time / duration) * 100))}%` }}
                  />
                ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => void togglePlay()}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-white hover:bg-white/10"
              >
                {isPlaying ? (
                  <Pause className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Play className="h-5 w-5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-white hover:bg-white/10"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-5 w-5" aria-hidden="true" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={e => {
                  const val = Number(e.target.value)
                  setVolume(val)
                  setIsMuted(val === 0)
                }}
                aria-label="Volume"
                className="hidden h-1.5 w-16 cursor-pointer accent-indigo-400 sm:block"
              />

              <span className="ml-1 font-mono text-[11px] tabular-nums text-slate-200 sm:text-xs">
                {formatVideoTime(currentTime)} /{' '}
                {duration > 0 ? formatVideoTime(duration) : (durationLabel ?? '0:00')}
              </span>

              {activeChapter && (
                <span className="hidden truncate max-w-[160px] text-xs text-slate-300 md:inline">
                  • {activeChapter.title}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              {onPinNote && (
                <button
                  type="button"
                  onClick={() => onPinNote(currentTime, formatVideoTime(currentTime))}
                  aria-label="Pin note at current timestamp"
                  title="Pin note at current timestamp"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 hover:text-white"
                >
                  <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {chapters.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setChaptersOpen(prev => !prev)
                    setTranscriptOpen(false)
                  }}
                  aria-label="Chapters"
                  aria-pressed={chaptersOpen}
                  className={cn(
                    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-white/10',
                    chaptersOpen ? 'text-indigo-300' : 'text-slate-300'
                  )}
                >
                  <ListVideo className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {primaryCaptionSrc && (
                <button
                  type="button"
                  onClick={() => {
                    setTranscriptOpen(prev => !prev)
                    setChaptersOpen(false)
                  }}
                  aria-label="Transcript"
                  aria-pressed={transcriptOpen}
                  className={cn(
                    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-white/10',
                    transcriptOpen ? 'text-indigo-300' : 'text-slate-300'
                  )}
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {safeCaptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCaptionsEnabled(prev => !prev)}
                  aria-label="Captions"
                  aria-pressed={captionsEnabled}
                  className={cn(
                    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-white/10',
                    captionsEnabled ? 'text-indigo-300' : 'text-slate-300'
                  )}
                >
                  <Subtitles className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {labeledSources.length > 1 && (
                <div className="hidden items-center gap-1 sm:flex">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                  <label htmlFor={qualitySelectId} className="sr-only">
                    Video quality
                  </label>
                  <select
                    id={qualitySelectId}
                    value={selectedSourceIdx}
                    onChange={e => handleQualityChange(Number(e.target.value))}
                    aria-label="Video quality"
                    className="min-h-[44px] rounded-xl border border-white/15 bg-slate-900/90 px-2 text-xs font-semibold text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    {rawResolvedSources.map((source, idx) => (
                      <option key={`${source.src}-${idx}`} value={idx}>
                        {source.label ?? `Source ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <label htmlFor={speedSelectId} className="sr-only">
                Playback speed
              </label>
              <select
                id={speedSelectId}
                value={playbackRate}
                onChange={e => setPlaybackRate(Number(e.target.value))}
                aria-label="Playback speed"
                className="min-h-[44px] rounded-xl border border-white/15 bg-slate-900/90 px-2 text-xs font-semibold text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                {SPEED_OPTIONS.map(rate => (
                  <option key={rate} value={rate}>
                    {rate}x
                  </option>
                ))}
              </select>

              {canPiP && (
                <button
                  type="button"
                  onClick={() => void togglePiP()}
                  aria-label="Toggle Picture in Picture"
                  className="hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-white hover:bg-white/10 sm:inline-flex"
                >
                  <PictureInPicture2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {onToggleTheater && (
                <button
                  type="button"
                  onClick={onToggleTheater}
                  aria-label="Theater mode"
                  aria-pressed={theaterMode}
                  className="hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-white hover:bg-white/10 lg:inline-flex"
                >
                  <Columns2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-white hover:bg-white/10"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
