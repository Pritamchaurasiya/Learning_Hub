import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { VideoPlayer, formatVideoTime, sanitizeMediaUrl, parseVttCues } from './VideoPlayer'

describe('VideoPlayer component', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('formats durations cleanly including hours', () => {
    expect(formatVideoTime(0)).toBe('0:00')
    expect(formatVideoTime(65)).toBe('1:05')
    expect(formatVideoTime(3661)).toBe('1:01:01')
    expect(formatVideoTime(Number.NaN)).toBe('0:00')
  })

  it('renders honest empty state when no video source is attached', () => {
    render(<VideoPlayer src={null} title="Raft Consensus Overview" durationLabel="14:20" />)
    expect(screen.getByText('Raft Consensus Overview')).toBeInTheDocument()
    expect(screen.getByText(/No recorded video stream/i)).toBeInTheDocument()
    expect(screen.getByText(/14:20/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Play' })).not.toBeInTheDocument()
  })

  it('wires play, mute, playback speed, and timestamp note pinning to the video element', async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const onPinNote = vi.fn()

    render(
      <VideoPlayer
        src="https://example.com/lecture.mp4"
        poster="https://example.com/poster.webp"
        title="Lecture 1"
        captions={[{ src: '/captions.vtt', srclang: 'en', label: 'English', default: true }]}
        onPinNote={onPinNote}
      />
    )

    const video = document.querySelector('video') as HTMLVideoElement
    expect(video).toBeTruthy()
    expect(video.getAttribute('poster')).toBe('https://example.com/poster.webp')

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(playSpy).toHaveBeenCalled()

    Object.defineProperty(video, 'paused', { value: false, configurable: true })
    const pauseButton = await screen.findByRole('button', { name: 'Pause' })
    fireEvent.click(pauseButton)
    expect(pauseSpy).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Mute' }))
    expect(video.muted).toBe(true)

    fireEvent.change(screen.getByLabelText('Playback speed'), { target: { value: '1.5' } })
    expect(video.playbackRate).toBe(1.5)

    fireEvent.click(screen.getByRole('button', { name: 'Pin note at current timestamp' }))
    expect(onPinNote).toHaveBeenCalledWith(0, '0:00')
  })

  it('shows retry error UI when video fails to load', () => {
    render(<VideoPlayer src="https://example.com/broken.mp4" title="Broken clip" />)
    const video = document.querySelector('video') as HTMLVideoElement
    fireEvent.error(video)
    expect(screen.getByRole('alert')).toHaveTextContent(/failed to load/i)
    expect(screen.getByRole('button', { name: /Retry playback/i })).toBeInTheDocument()
  })

  it('sanitizes video/caption URLs and rejects unsafe schemes', () => {
    expect(sanitizeMediaUrl('https://cdn.example.com/v.mp4')).toBe('https://cdn.example.com/v.mp4')
    expect(sanitizeMediaUrl('/showcase/learninghub-showcase.mp4')).toBe(
      '/showcase/learninghub-showcase.mp4'
    )
    expect(sanitizeMediaUrl('javascript:alert(1)')).toBeNull()
    expect(sanitizeMediaUrl('data:text/html,<script>alert(1)</script>')).toBeNull()
    expect(sanitizeMediaUrl('//evil.example/video.mp4')).toBeNull()
    expect(sanitizeMediaUrl('/bad\\path.mp4')).toBeNull()
  })

  it('parses WebVTT cues cleanly including CRLF and comma decimals', () => {
    const cues = parseVttCues(
      'WEBVTT\r\n\r\n1\r\n00:00:01,500 --> 00:00:04.000\r\nWelcome to\r\nLearningHub\r\n\r\n00:05.000 --> 00:08.500\r\nStart practicing\r\n'
    )
    expect(cues).toHaveLength(2)
    expect(cues[0]).toMatchObject({ start: 1.5, end: 4, text: 'Welcome to LearningHub' })
    expect(cues[1]).toMatchObject({ start: 5, end: 8.5, text: 'Start practicing' })
  })
})
