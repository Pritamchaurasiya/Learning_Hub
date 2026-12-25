import { mentorService } from '../../src/services/MentorService'
import { userNotesService } from '../../src/services/UserNotesService'

describe('Wave 9 ownership hardening (MentorService & UserNotesService)', () => {
  it('fails closed when cancelSession is called without userId or by another user', async () => {
    const session = await mentorService.bookSession('owner-user-1', {
      mentor_id: 'mentor-1',
      scheduled_at: new Date().toISOString(),
      duration_minutes: 30,
      topic: 'Security Audit',
    })

    await expect(mentorService.cancelSession(session.id, undefined, 'spoof')).rejects.toThrow(
      /Unauthorized/
    )
    await expect(mentorService.cancelSession(session.id, 'other-user-2', 'spoof')).rejects.toThrow(
      /Unauthorized/
    )

    const cancelled = await mentorService.cancelSession(session.id, 'owner-user-1', 'Done')
    expect(cancelled.status).toBe('cancelled')
  })

  it('prevents UserNotesService update/delete by non-owners and ignores disallowed fields', async () => {
    const note = await userNotesService.createNote(
      {
        title: 'Private Note',
        content: 'Initial',
        sourceType: 'general',
        sourceTitle: 'General Notes',
        tags: ['sec'],
      },
      'note-owner-1'
    )

    await expect(
      userNotesService.updateNote(note.id, { title: 'Hacked' }, 'intruder-2')
    ).rejects.toThrow(/Not authorized/)
    await expect(userNotesService.updateNote(note.id, { title: 'Hacked' })).rejects.toThrow(
      /Not authorized/
    )

    expect(await userNotesService.deleteNote(note.id)).toBe(false)
    const deletedByOther = await userNotesService.deleteNote(note.id, 'intruder-2')
    expect(deletedByOther).toBe(false)

    // Runtime mass-assignment guard (disallowed fields ignored even if passed unchecked)
    const updated = await userNotesService.updateNote(
      note.id,
      { title: 'Updated', ...({ userId: 'attacker', id: 'forged' } as Record<string, unknown>) },
      'note-owner-1'
    )
    expect(updated.title).toBe('Updated')
    expect(updated.userId).toBe('note-owner-1')
    expect(updated.id).toBe(note.id)

    expect(await userNotesService.deleteNote(note.id, 'note-owner-1')).toBe(true)
  })
})
