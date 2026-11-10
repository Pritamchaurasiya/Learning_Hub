import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DistractorDeconstructionCard } from './DistractorDeconstructionCard'

describe('DistractorDeconstructionCard', () => {
  const baseProps = {
    questionText: 'Find the gravitational potential at distance r from a mass M.',
    selectedOptionText: '+5.0 J/kg',
    correctOptionText: '-5.0 J/kg',
    topic: 'Gravitation',
    explanation: 'V = -GM/r.',
    timeSpentSeconds: 45,
  }

  it('renders collapsed state with trap title and "Unpack Trap" button', () => {
    render(<DistractorDeconstructionCard {...baseProps} />)

    expect(screen.getByText('Distractor Deconstruction:')).toBeInTheDocument()
    expect(screen.getByText(/Sign \/ Vector Direction Inversion/i)).toBeInTheDocument()
    expect(screen.getByText('Unpack Trap')).toBeInTheDocument()
  })

  it('expands to show cognitive root cause and golden rule when clicked', () => {
    render(<DistractorDeconstructionCard {...baseProps} />)

    const toggleBtn = screen.getByRole('button', { name: /Distractor Deconstruction:/i })
    fireEvent.click(toggleBtn)

    expect(screen.getByText('Why You Selected This Option')).toBeInTheDocument()
    expect(screen.getByText('Examiner Trap Strategy')).toBeInTheDocument()
    expect(screen.getByText('Golden Rule To Avoid This Trap')).toBeInTheDocument()
    expect(screen.getByText(/Establish a coordinate frame first/i)).toBeInTheDocument()
    expect(screen.getByText('Hide Analysis')).toBeInTheDocument()
  })

  it('renders directly expanded when defaultExpanded is true', () => {
    render(<DistractorDeconstructionCard {...baseProps} defaultExpanded={true} />)

    expect(screen.getByText('Why You Selected This Option')).toBeInTheDocument()
    expect(screen.getByText('Self-Verification Check:')).toBeInTheDocument()
  })
})
