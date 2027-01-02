import { describe, it, expect, beforeEach } from 'vitest'
import {
  readSavedVideoResumes,
  readLatestVideoResume,
  removeSavedVideoResume,
  formatResumeTime,
} from './videoResumeStore'

describe('videoResumeStore', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('returns valid entries sorted newest first and filters unsafe or finished entries', () => {
    localStorage.setItem(
      'lh-vid-old',
      JSON.stringify({
        time: 45,
        duration: 600,
        title: 'Old lesson',
        route: '/courses/c1/lessons/l1',
        updatedAt: 1000,
      })
    )
    localStorage.setItem(
      'lh-vid-new',
      JSON.stringify({
        time: 120,
        duration: 300,
        title: 'New lesson',
        route: '/courses/c2/lessons/l2',
        updatedAt: 5000,
      })
    )
    localStorage.setItem(
      'lh-vid-evil',
      JSON.stringify({
        time: 30,
        duration: 100,
        title: 'Bad',
        route: '//evil.example/x',
        updatedAt: 9999,
      })
    )
    localStorage.setItem(
      'lh-vid-backslash',
      JSON.stringify({
        time: 30,
        duration: 100,
        title: 'Bad2',
        route: '/courses\\x',
        updatedAt: 9999,
      })
    )
    localStorage.setItem(
      'lh-vid-done',
      JSON.stringify({
        time: 295,
        duration: 300,
        title: 'Finished',
        route: '/courses/c3/l3',
        updatedAt: 9999,
      })
    )
    localStorage.setItem('lh-vid-legacy', '42')
    localStorage.setItem('lh-vid-array', '[]')
    localStorage.setItem('lh-vid-short', JSON.stringify({ time: 1, route: '/a', updatedAt: 9999 }))
    localStorage.setItem(
      'unrelated-key',
      JSON.stringify({ time: 50, route: '/x', updatedAt: 9999 })
    )

    const list = readSavedVideoResumes(3)
    expect(list.map(i => i.title)).toEqual(['New lesson', 'Old lesson'])
    expect(readLatestVideoResume()?.key).toBe('lh-vid-new')
  })

  it('removes only lh-vid- keys and formats timestamps including hours', () => {
    localStorage.setItem(
      'lh-vid-a',
      JSON.stringify({ time: 65, duration: 400, title: 'Clip', route: '/courses/a', updatedAt: 10 })
    )
    localStorage.setItem('other', 'keep')

    removeSavedVideoResume('other')
    expect(localStorage.getItem('other')).toBe('keep')

    removeSavedVideoResume('lh-vid-a')
    expect(readLatestVideoResume()).toBeNull()

    expect(formatResumeTime(0)).toBe('0:00')
    expect(formatResumeTime(65)).toBe('1:05')
    expect(formatResumeTime(3661)).toBe('1:01:01')
    expect(formatResumeTime(-5)).toBe('0:00')
  })
})
