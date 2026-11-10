/**
 * DistractorDeconstructionService
 *
 * Cognitive error diagnostic engine that analyzes student responses against
 * plausible test distractors in high-stakes CBT examinations (JEE, NEET, GATE, SAT).
 * Unpacks the exact trap mechanism, mathematical/logical slip, and micro-prevention rule.
 */

export type DistractorTrapCategory =
  | 'SIGN_DIRECTION_REVERSAL'
  | 'UNIT_DIMENSION_ERROR'
  | 'INTERMEDIATE_HALT'
  | 'RECIPROCAL_INVERSION'
  | 'FORMULA_CONFUSION'
  | 'DOMAIN_BOUNDARY_TRAP'
  | 'ATTRACTOR_HEURISTIC'

export interface DistractorDeconstruction {
  category: DistractorTrapCategory
  trapTitle: string
  trapSeverity: 'CRITICAL' | 'HIGH' | 'MEDIUM'
  cognitiveRootCause: string
  distractorDesignRationale: string
  goldenRule: string
  recommendedVerificationCheck: string
}

export class DistractorDeconstructionService {
  /**
   * Deconstructs why a student picked a specific incorrect distractor
   * over the verified correct answer.
   */
  static deconstructMistake(params: {
    questionText: string
    selectedOptionText: string
    correctOptionText: string
    topic?: string
    explanation?: string
    timeSpentSeconds?: number
  }): DistractorDeconstruction {
    const qText = (params.questionText || '').toLowerCase()
    const userAns = (params.selectedOptionText || '').trim()
    const correctAns = (params.correctOptionText || '').trim()
    const expl = (params.explanation || '').toLowerCase()
    const topic = (params.topic || '').toLowerCase()
    const timeSpent = params.timeSpentSeconds ?? 0

    // 1. Sign / Direction Reversal Trap
    if (this.isSignOrDirectionReversal(userAns, correctAns, qText)) {
      return {
        category: 'SIGN_DIRECTION_REVERSAL',
        trapTitle: 'Sign / Vector Direction Inversion Trap',
        trapSeverity: 'HIGH',
        cognitiveRootCause:
          'Calculated the correct magnitude but inverted the sign convention, coordinate orientation, or thermodynamic direction.',
        distractorDesignRationale:
          'Test makers include equal-magnitude opposite-signed distractors to catch students who compute numbers without establishing reference axes.',
        goldenRule:
          'Establish a coordinate frame first: explicitly mark (+) and (-) directions before writing force or field equations.',
        recommendedVerificationCheck:
          'Does the physical state represent bound energy (negative) or unbound (positive)? Did you account for direction of deceleration?',
      }
    }

    // 2. Intermediate Value Premature Halt (e.g. radius vs diameter, half period vs full period)
    if (this.isIntermediateValueTrap(userAns, correctAns, qText)) {
      return {
        category: 'INTERMEDIATE_HALT',
        trapTitle: 'Premature Stopping (Intermediate State Trap)',
        trapSeverity: 'CRITICAL',
        cognitiveRootCause:
          'Solved the intermediate milestone (e.g., radius, half-period, single component) and submitted without completing the final step requested by the question.',
        distractorDesignRationale:
          'Distractor authors calculate the natural midpoint of multi-step derivations to catch students who celebrate finding an answer too early.',
        goldenRule:
          "Re-read the question prompt's final sentence before locking your selection: Verify if it asks for Diameter, Total Time, or Net Force.",
        recommendedVerificationCheck:
          'Did the problem ask for radius or diameter? Net work or component work? Peak voltage or RMS voltage?',
      }
    }

    // 3. Unit / Dimensional Scaling Slip
    if (this.isUnitOrDimensionalMismatch(userAns, correctAns, qText)) {
      return {
        category: 'UNIT_DIMENSION_ERROR',
        trapTitle: 'Unit Conversion & Dimensional Scaling Slip',
        trapSeverity: 'HIGH',
        cognitiveRootCause:
          'Correct conceptual formula applied, but an SI unit multiplier (e.g., cm -> m, km/h -> m/s, or mA -> A) was omitted.',
        distractorDesignRationale:
          'Standard competitive exams frequently pair the correct numerical value in mixed units as a distractor to punish unit-skipping.',
        goldenRule:
          'Standardize all quantities to base SI units (m, kg, s, A, K) before substituting into algebraic formulas.',
        recommendedVerificationCheck:
          'Check unit dimensions on both sides of the equality: [L][T]^-1 != [L][T]^-2.',
      }
    }

    // 4. Reciprocal / Inversion Formula Slip
    if (this.isReciprocalInversionTrap(userAns, correctAns, qText, expl)) {
      return {
        category: 'RECIPROCAL_INVERSION',
        trapTitle: 'Harmonic / Reciprocal Inversion Slip',
        trapSeverity: 'MEDIUM',
        cognitiveRootCause:
          'Calculated the reciprocal sum 1/X = 1/A + 1/B correctly, but forgot the final inversion step X = 1/(1/X).',
        distractorDesignRationale:
          'Distractor intentionally mirrors the intermediate sum (1/R_eq) as an option to exploit memory dump habits in parallel circuit and lens problems.',
        goldenRule:
          'When working with reciprocals (parallel resistors, thin lenses, springs in series), write X = (A*B)/(A+B) directly.',
        recommendedVerificationCheck:
          'Equivalent resistance in parallel MUST be smaller than the smallest branch resistor. Does your answer obey this boundary?',
      }
    }

    // 5. Domain / Boundary Condition Trap
    if (this.isDomainBoundaryTrap(qText, expl)) {
      return {
        category: 'DOMAIN_BOUNDARY_TRAP',
        trapTitle: 'Domain Constraint & Boundary Condition Trap',
        trapSeverity: 'CRITICAL',
        cognitiveRootCause:
          'Algebraic manipulation produced valid roots or extrema that violate domain constraints (e.g., x > 0, denominator != 0, closed vs open intervals).',
        distractorDesignRationale:
          'Examiners deliberately craft questions with extraneous roots to separate algorithmic calculators from rigorous analytical thinkers.',
        goldenRule:
          'Always plug candidate roots back into the initial domain constraints and denominators before accepting them.',
        recommendedVerificationCheck:
          'Does this solution cause division by zero, negative logarithms, or imaginary radicands in the original equation?',
      }
    }

    // 6. Formula Confusion
    if (this.isFormulaConfusion(topic, expl)) {
      return {
        category: 'FORMULA_CONFUSION',
        trapTitle: 'Sister Formula Interference Slip',
        trapSeverity: 'HIGH',
        cognitiveRootCause:
          'Recalled an adjacent or mathematically similar formula (e.g., permutation instead of combination, or kinetic instead of potential relation).',
        distractorDesignRationale:
          'Examiners create options using adjacent sibling formulas from the same chapter to catch rote-memorization without foundational derivations.',
        goldenRule:
          'Derive key formulas from first principles or dimensional analysis rather than isolated flashcard memorization.',
        recommendedVerificationCheck:
          'Verify formula units: does kinetic energy 1/2*m*v^2 match work (kg*m^2/s^2)?',
      }
    }

    // 7. General Plausible Attractor
    return {
      category: 'ATTRACTOR_HEURISTIC',
      trapTitle: 'Plausible Distractor Attractor',
      trapSeverity: timeSpent < 20 ? 'HIGH' : 'MEDIUM',
      cognitiveRootCause:
        timeSpent < 20
          ? 'Speed-induced heuristic bias: chose an intuitively attractive answer without verifying question nuances under time pressure.'
          : 'Concept gap or plausible distractor trap: option appears reasonable on surface inspection but fails deeper physical/logical test.',
      distractorDesignRationale:
        'Engineered to exploit common cognitive shortcuts and superficial keyword association.',
      goldenRule:
        'Use the process of elimination: actively falsify three options rather than immediately confirming the first one that looks familiar.',
      recommendedVerificationCheck:
        'Can you construct a simple counter-example or test edge cases (x=0, t=infinity) to prove why this option fails?',
    }
  }

  private static isSignOrDirectionReversal(
    userAns: string,
    correctAns: string,
    qText: string
  ): boolean {
    // Check opposite signs in numbers: "+5" vs "-5" or "5" vs "-5"
    const userClean = userAns.replace(/[^0-9.-]/g, '')
    const correctClean = correctAns.replace(/[^0-9.-]/g, '')
    if (
      userClean &&
      correctClean &&
      userClean !== correctClean &&
      Math.abs(parseFloat(userClean)) === Math.abs(parseFloat(correctClean))
    ) {
      return true
    }

    // Direction keywords
    const dirPairs = [
      ['clockwise', 'anticlockwise'],
      ['clockwise', 'counterclockwise'],
      ['attractive', 'repulsive'],
      ['inward', 'outward'],
      ['upward', 'downward'],
      ['north', 'south'],
      ['east', 'west'],
      ['converging', 'diverging'],
      ['positive', 'negative'],
    ]

    const u = userAns.toLowerCase()
    const c = correctAns.toLowerCase()

    for (const [d1, d2] of dirPairs) {
      if ((u.includes(d1) && c.includes(d2)) || (u.includes(d2) && c.includes(d1))) {
        return true
      }
    }

    return (
      (qText.includes('direction') || qText.includes('sign') || qText.includes('vector')) &&
      u.startsWith('-') !== c.startsWith('-')
    )
  }

  private static isUnitOrDimensionalMismatch(
    userAns: string,
    correctAns: string,
    qText: string
  ): boolean {
    const userNum = parseFloat(userAns.replace(/[^0-9.eE-]/g, ''))
    const correctNum = parseFloat(correctAns.replace(/[^0-9.eE-]/g, ''))

    if (!isNaN(userNum) && !isNaN(correctNum) && userNum > 0 && correctNum > 0) {
      const ratio = userNum / correctNum
      // Common conversion factors: 10, 100, 1000, 3.6, 60, 3600, 10^6
      const standardMultipliers = [
        10,
        100,
        1000,
        1e4,
        1e5,
        1e6,
        3.6,
        60,
        3600,
        0.1,
        0.01,
        0.001,
        1 / 3.6,
      ]
      for (const m of standardMultipliers) {
        if (Math.abs(ratio - m) < 0.05 * m) {
          return true
        }
      }
    }

    const unitRegexes = [
      /\bkm\/h\b/i,
      /\bm\/s\b/i,
      /\bcm\b/i,
      /\bmeters?\b/i,
      /\bmillimeters?\b/i,
      /\bmicrometers?\b/i,
      /\bnanometers?\b/i,
      /\bma\b/i,
      /\bamperes?\b/i,
      /\brads?\b/i,
      /\bdegrees?\b/i,
    ]
    return (
      unitRegexes.some(regex => regex.test(qText)) && /\b(cm|km|deg|mm|rad|ma)\b/i.test(userAns)
    )
  }

  private static isIntermediateValueTrap(
    userAns: string,
    correctAns: string,
    qText: string
  ): boolean {
    const userNum = parseFloat(userAns.replace(/[^0-9.eE-]/g, ''))
    const correctNum = parseFloat(correctAns.replace(/[^0-9.eE-]/g, ''))

    if (!isNaN(userNum) && !isNaN(correctNum) && userNum > 0 && correctNum > 0) {
      // 2x or 0.5x (radius vs diameter, single vs double)
      const ratio = userNum / correctNum
      if (Math.abs(ratio - 2) < 0.01 || Math.abs(ratio - 0.5) < 0.01) {
        return true
      }
    }

    const intermediateTerms = [
      'diameter',
      'radius',
      'total time',
      'half life',
      'peak to peak',
      'amplitude',
    ]
    return intermediateTerms.some(term => qText.includes(term))
  }

  private static isReciprocalInversionTrap(
    userAns: string,
    correctAns: string,
    qText: string,
    expl: string
  ): boolean {
    const u = userAns.toLowerCase()
    const c = correctAns.toLowerCase()

    if (
      qText.includes('parallel') ||
      qText.includes('focal length') ||
      qText.includes('lens') ||
      expl.includes('1/') ||
      expl.includes('reciprocal')
    ) {
      const userNum = parseFloat(u.replace(/[^0-9.eE-]/g, ''))
      const correctNum = parseFloat(c.replace(/[^0-9.eE-]/g, ''))
      if (!isNaN(userNum) && !isNaN(correctNum) && userNum > 0 && correctNum > 0) {
        if (Math.abs(userNum * correctNum - 1) < 0.05) {
          return true
        }
      }
      return true
    }
    return false
  }

  private static isDomainBoundaryTrap(qText: string, expl: string): boolean {
    return (
      qText.includes('domain') ||
      qText.includes('boundary') ||
      qText.includes('integer') ||
      qText.includes('maximum') ||
      qText.includes('minimum') ||
      qText.includes('interval') ||
      expl.includes('extraneous') ||
      expl.includes('undefined at') ||
      expl.includes('boundary condition')
    )
  }

  private static isFormulaConfusion(topic: string, expl: string): boolean {
    const confusionIndicators = [
      'formula',
      'equation',
      'confusion',
      'distinct from',
      'kinetic',
      'potential',
      'permutation',
      'combination',
      'series',
      'parallel',
    ]
    return confusionIndicators.some(w => expl.includes(w) || topic.includes(w))
  }
}
