import { useState } from 'react'
import { tutorLanguages, type TutorLanguage } from '../services/ebookTutor'

// Only the language preference is saved. Drafts and AI replies stay in memory.
export function useTutorLanguage(owner?: string) {
  const key = `lh-tutor-language:${JSON.stringify(owner ?? null)}`
  const [language, set] = useState<TutorLanguage>(() => {
    try {
      const saved = localStorage.getItem(key)
      return tutorLanguages.find(item => item === saved) ?? 'English'
    } catch {
      return 'English'
    }
  })
  function choose(next: TutorLanguage) {
    set(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      /* Private browsing. */
    }
  }
  return [language, choose] as const
}
