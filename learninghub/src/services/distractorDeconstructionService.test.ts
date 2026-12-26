import { describe, it, expect } from 'vitest'
import { DistractorDeconstructionService } from './distractorDeconstructionService'

describe('DistractorDeconstructionService', () => {
  it('identifies SIGN_DIRECTION_REVERSAL when magnitudes match with inverted signs', () => {
    const analysis = DistractorDeconstructionService.deconstructMistake({
      questionText: 'Find the gravitational potential at distance r from a mass M.',
      selectedOptionText: '+5.0 J/kg',
      correctOptionText: '-5.0 J/kg',
      topic: 'Gravitation',
      explanation: 'Potential is negative: V = -GM/r.',
    })

    expect(analysis.category).toBe('SIGN_DIRECTION_REVERSAL')
    expect(analysis.trapTitle).toContain('Sign / Vector Direction Inversion')
    expect(analysis.goldenRule).toContain('coordinate frame')
  })

  it('identifies SIGN_DIRECTION_REVERSAL when direction words are inverted (clockwise vs anticlockwise)', () => {
    const analysis = DistractorDeconstructionService.deconstructMistake({
      questionText: 'Determine the direction of induced current in the loop.',
      selectedOptionText: 'Clockwise direction',
      correctOptionText: 'Anticlockwise direction',
      topic: 'Electromagnetic Induction',
    })

    expect(analysis.category).toBe('SIGN_DIRECTION_REVERSAL')
  })

  it('identifies UNIT_DIMENSION_ERROR when values differ by standard SI conversion multiplier (e.g. 1000)', () => {
    const analysis = DistractorDeconstructionService.deconstructMistake({
      questionText: 'Calculate the resistance of a 1 km copper wire in ohms.',
      selectedOptionText: '0.015 ohms',
      correctOptionText: '15 ohms',
      topic: 'Current Electricity',
    })

    expect(analysis.category).toBe('UNIT_DIMENSION_ERROR')
    expect(analysis.trapTitle).toContain('Unit Conversion')
    expect(analysis.goldenRule).toContain('SI units')
  })

  it('identifies INTERMEDIATE_HALT when answer is half or double (radius vs diameter)', () => {
    const analysis = DistractorDeconstructionService.deconstructMistake({
      questionText: 'Find the diameter of the circular orbit described by the particle.',
      selectedOptionText: '5 cm',
      correctOptionText: '10 cm',
      topic: 'Circular Motion',
    })

    expect(analysis.category).toBe('INTERMEDIATE_HALT')
    expect(analysis.trapTitle).toContain('Premature Stopping')
    expect(analysis.goldenRule).toContain("Re-read the question prompt's final sentence")
  })

  it('identifies RECIPROCAL_INVERSION when question involves parallel resistors or harmonic sum', () => {
    const analysis = DistractorDeconstructionService.deconstructMistake({
      questionText: 'Two resistors of 6 ohms and 3 ohms are connected in parallel. Find R_eq.',
      selectedOptionText: '0.5 ohms',
      correctOptionText: '2 ohms',
      topic: 'Circuits',
      explanation: '1/R_eq = 1/6 + 1/3 = 1/2, so R_eq = 2 ohms.',
    })

    expect(analysis.category).toBe('RECIPROCAL_INVERSION')
    expect(analysis.goldenRule).toContain('reciprocal')
  })

  it('identifies DOMAIN_BOUNDARY_TRAP when question involves constraints or boundary conditions', () => {
    const analysis = DistractorDeconstructionService.deconstructMistake({
      questionText: 'Find the real domain and boundary interval for which log(x - 2) is defined.',
      selectedOptionText: '[2, infinity)',
      correctOptionText: '(2, infinity)',
      topic: 'Functions',
      explanation: 'Strict inequality required: x - 2 > 0 implies x > 2, not included at boundary.',
    })

    expect(analysis.category).toBe('DOMAIN_BOUNDARY_TRAP')
    expect(analysis.trapSeverity).toBe('CRITICAL')
  })

  it('falls back to ATTRACTOR_HEURISTIC with speed-induced flag when answered in under 20s', () => {
    const analysis = DistractorDeconstructionService.deconstructMistake({
      questionText: 'Which property remains constant in an isobaric thermodynamic process?',
      selectedOptionText: 'Temperature',
      correctOptionText: 'Pressure',
      topic: 'Thermodynamics',
      timeSpentSeconds: 12,
    })

    expect(analysis.category).toBe('ATTRACTOR_HEURISTIC')
    expect(analysis.trapTitle).toContain('Plausible Distractor Attractor')
    expect(analysis.cognitiveRootCause).toContain('Speed-induced')
  })
})
