import type { TestResult } from './testsAService'

export interface AnkiCardPayload {
  front: string
  back: string
  tags: string[]
}

export class AnkiExportService {
  /**
   * Converts question results from an exam into formatted Anki flashcard payloads.
   */
  static generateCardsFromTestResult(result: TestResult, onlyMistakes = true): AnkiCardPayload[] {
    const list = result.question_results || []
    const targetQuestions = onlyMistakes ? list.filter(q => q.is_correct === false) : list

    return targetQuestions.map((q, idx) => {
      const qNum = idx + 1
      const title = result.test_title || 'Assessment'
      const cleanText = (q.question_text || `Question ${qNum}`).trim()

      // Format options if available
      let optionsText = ''
      const rawOptions = q.options || (q as any).options
      if (Array.isArray(rawOptions) && rawOptions.length > 0) {
        optionsText = `\n\n${rawOptions
          .map((opt: any, optIdx: number) => {
            const letter = String.fromCharCode(65 + optIdx)
            return `(${letter}) ${opt?.text || opt}`
          })
          .join('<br>')}`
      }

      // Format your selected answer
      const userSelected =
        Array.isArray(q.selected_options) && q.selected_options.length > 0
          ? q.selected_options
              .map((opt: any) => (typeof opt === 'string' ? opt : opt?.text || opt?.id || ''))
              .filter(Boolean)
              .join(', ') || 'None / Unattempted'
          : 'None / Unattempted'

      // Format correct answer
      const correctAnswer =
        Array.isArray(q.correct_options) && q.correct_options.length > 0
          ? q.correct_options
              .map((opt: any) => (typeof opt === 'string' ? opt : opt?.text || opt?.id || ''))
              .filter(Boolean)
              .join(', ') || 'Check solution below'
          : 'Check solution below'

      const front = `<strong>[${title} - Q${qNum}]</strong><br>${cleanText.replace(/\n/g, '<br>')}${optionsText ? `<br>${optionsText}` : ''}`

      const explanation = (q.explanation || 'No step-by-step solution provided.').replace(
        /\n/g,
        '<br>'
      )

      const back = `<strong>Correct Answer:</strong> ${correctAnswer}<br><strong>Your Answer:</strong> <span style="color:${q.is_correct ? '#10b981' : '#ef4444'}">${userSelected}</span><br><br><strong>Explanation:</strong><br>${explanation}`

      // Generate sanitized tags
      const sanitizedExam = (result.test_title || 'Test')
        .replace(/[^a-zA-Z0-9_]/g, '_')
        .slice(0, 30)
      const sanitizedTopic = (q.topic || 'General').replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 30)

      const tags = [
        'LearningHub',
        'TestsA',
        q.is_correct ? 'Correct' : 'ExamMistake',
        sanitizedExam,
        sanitizedTopic,
      ]

      return { front, back, tags }
    })
  }

  /**
   * Generates a Tab-Separated Values (TSV) string formatted for standard Anki text file import.
   * Anki format: Front \t Back \t Tags (space-separated)
   */
  static generateAnkiTsv(cards: AnkiCardPayload[]): string {
    const lines = cards.map(c => {
      // Escape internal tabs and newlines
      const safeFront = c.front.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>')
      const safeBack = c.back.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>')
      const safeTags = c.tags.map(t => t.replace(/\s+/g, '_')).join(' ')
      return `${safeFront}\t${safeBack}\t${safeTags}`
    })
    return lines.join('\n')
  }

  /**
   * Generates standard RFC 4180 CSV string with headers.
   */
  static generateCsv(cards: AnkiCardPayload[]): string {
    const header = ['Front', 'Back', 'Tags'].map(h => `"${h}"`).join(',')
    const rows = cards.map(c => {
      const escape = (val: string) => `"${val.replace(/"/g, '""')}"`
      return [escape(c.front), escape(c.back), escape(c.tags.join(', '))].join(',')
    })
    return [header, ...rows].join('\n')
  }

  /**
   * Triggers client-side browser file download.
   */
  static triggerDownload(content: string, filename: string, mimeType: string): void {
    if (typeof window === 'undefined') return
    const blob = new Blob([content], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }
}
