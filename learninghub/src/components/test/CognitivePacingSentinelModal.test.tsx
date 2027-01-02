import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { CognitivePacingSentinelModal } from './CognitivePacingSentinelModal'

describe('CognitivePacingSentinelModal Component', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders nothing when isOpen is false', () => {
    const { container } = render(
      <CognitivePacingSentinelModal
        isOpen={false}
        onClose={vi.fn()}
        onMuteForSession={vi.fn()}
        triggerReason="rush_detected"
        averageTimePerQuestionSeconds={12}
        totalTimeElapsedSeconds={120}
      />
    )
    expect(container.firstChild).toBeNull()
  })

  it('renders rush detection variant with pace diagnostics', () => {
    render(
      <CognitivePacingSentinelModal
        isOpen={true}
        onClose={vi.fn()}
        onMuteForSession={vi.fn()}
        triggerReason="rush_detected"
        averageTimePerQuestionSeconds={11}
        benchmarkTimeSeconds={90}
        consecutiveRushCount={3}
        totalTimeElapsedSeconds={180}
      />
    )

    expect(screen.getByText(/Pacing Check: Rushing Alert/i)).toBeInTheDocument()
    expect(screen.getByText(/Take a Mindful Pacing Breath/i)).toBeInTheDocument()
    expect(screen.getByText(/3 consecutive questions/i)).toBeInTheDocument()
    expect(screen.getByText(/11s \/ question/i)).toBeInTheDocument()
    expect(screen.getByText(/~90s \/ question/i)).toBeInTheDocument()
  })

  it('renders endurance milestone variant', () => {
    render(
      <CognitivePacingSentinelModal
        isOpen={true}
        onClose={vi.fn()}
        onMuteForSession={vi.fn()}
        triggerReason="endurance_milestone"
        averageTimePerQuestionSeconds={65}
        benchmarkTimeSeconds={75}
        totalTimeElapsedSeconds={2700} // 45 minutes
      />
    )

    expect(screen.getByText(/Cognitive Endurance Marker/i)).toBeInTheDocument()
    expect(screen.getByText(/Pacing & Endurance Check-In/i)).toBeInTheDocument()
    expect(screen.getByText(/45 minutes/i)).toBeInTheDocument()
  })

  it('progresses through breathing phases over time', () => {
    render(
      <CognitivePacingSentinelModal
        isOpen={true}
        onClose={vi.fn()}
        onMuteForSession={vi.fn()}
        triggerReason="rush_detected"
        averageTimePerQuestionSeconds={10}
        totalTimeElapsedSeconds={120}
      />
    )

    // Initial phase: inhale
    expect(screen.getByText(/Breathe In Slowly/i)).toBeInTheDocument()

    // Advance 4 seconds: hold phase
    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(screen.getByText(/Hold & Centering/i)).toBeInTheDocument()

    // Advance another 4 seconds: exhale phase
    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(screen.getByText(/Exhale & Relax/i)).toBeInTheDocument()

    // Advance remaining time: complete
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByText(/Focus Reset Complete/i)).toBeInTheDocument()
  })

  it('calls onClose when clicking Continue Exam', () => {
    const handleClose = vi.fn()
    render(
      <CognitivePacingSentinelModal
        isOpen={true}
        onClose={handleClose}
        onMuteForSession={vi.fn()}
        triggerReason="rush_detected"
        averageTimePerQuestionSeconds={12}
        totalTimeElapsedSeconds={120}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Continue Exam/i }))
    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('calls onMuteForSession when clicking Mute button', () => {
    const handleMute = vi.fn()
    render(
      <CognitivePacingSentinelModal
        isOpen={true}
        onClose={vi.fn()}
        onMuteForSession={handleMute}
        triggerReason="rush_detected"
        averageTimePerQuestionSeconds={12}
        totalTimeElapsedSeconds={120}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Mute Pacing Alerts/i }))
    expect(handleMute).toHaveBeenCalledTimes(1)
  })
})
