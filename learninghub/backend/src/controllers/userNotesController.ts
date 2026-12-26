import { Request, Response } from 'express'
import { userNotesService, UserNote } from '../services/UserNotesService'
import { asyncHandler } from '../utils/errorHandler'
import {
  sendSuccess,
  sendNotFound,
  sendUnauthorized,
  sendForbidden,
  sendValidationError,
} from '../utils/responseHelper'

const ALLOWED_SOURCE_TYPES = new Set<UserNote['sourceType']>([
  'lecture',
  'ebook',
  'live',
  'general',
])

function pickAllowedNoteUpdates(
  body: Record<string, unknown>
): Partial<
  Pick<
    UserNote,
    | 'title'
    | 'content'
    | 'sourceType'
    | 'sourceTitle'
    | 'courseId'
    | 'lessonId'
    | 'timestampSeconds'
    | 'tags'
  >
> {
  const updates: Partial<
    Pick<
      UserNote,
      | 'title'
      | 'content'
      | 'sourceType'
      | 'sourceTitle'
      | 'courseId'
      | 'lessonId'
      | 'timestampSeconds'
      | 'tags'
    >
  > = {}
  if (typeof body.title === 'string') updates.title = body.title
  if (typeof body.content === 'string') updates.content = body.content
  if (
    typeof body.sourceType === 'string' &&
    ALLOWED_SOURCE_TYPES.has(body.sourceType as UserNote['sourceType'])
  ) {
    updates.sourceType = body.sourceType as UserNote['sourceType']
  }
  if (typeof body.sourceTitle === 'string') updates.sourceTitle = body.sourceTitle
  if (typeof body.courseId === 'string') updates.courseId = body.courseId
  if (typeof body.lessonId === 'string') updates.lessonId = body.lessonId
  if (typeof body.timestampSeconds === 'number' && Number.isFinite(body.timestampSeconds)) {
    updates.timestampSeconds = body.timestampSeconds
  }
  if (Array.isArray(body.tags)) {
    updates.tags = body.tags.filter((t): t is string => typeof t === 'string')
  }
  return updates
}

export const listNotes = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.userId
  if (!userId) {
    sendUnauthorized(res, 'Authentication required')
    return
  }
  const query = req.query.query as string | undefined
  const tag = req.query.tag as string | undefined
  const notes = await userNotesService.getNotes(userId, query, tag)
  sendSuccess(res, notes, undefined, 200, { count: notes.length })
})

export const getNote = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.userId
  if (!userId) {
    sendUnauthorized(res, 'Authentication required')
    return
  }
  const id = req.params.id as string
  const note = await userNotesService.getNoteById(id)
  if (!note) {
    sendNotFound(res, 'Note not found')
    return
  }
  if (!note.isTemplate && note.userId !== userId) {
    sendForbidden(res, 'Not authorized to access this note')
    return
  }
  sendSuccess(res, note)
})

export const createNote = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.userId
  if (!userId) {
    sendUnauthorized(res, 'Authentication required')
    return
  }
  const { title, content, sourceType, sourceTitle, courseId, lessonId, timestampSeconds, tags } =
    req.body || {}
  if (!title || !content || typeof title !== 'string' || typeof content !== 'string') {
    sendValidationError(res, 'title and content are required')
    return
  }
  const normalizedSourceType: UserNote['sourceType'] =
    typeof sourceType === 'string' && ALLOWED_SOURCE_TYPES.has(sourceType as UserNote['sourceType'])
      ? (sourceType as UserNote['sourceType'])
      : 'general'
  const note = await userNotesService.createNote(
    {
      title,
      content,
      sourceType: normalizedSourceType,
      sourceTitle:
        typeof sourceTitle === 'string' && sourceTitle.trim() ? sourceTitle : 'General Notes',
      courseId: typeof courseId === 'string' ? courseId : undefined,
      lessonId: typeof lessonId === 'string' ? lessonId : undefined,
      timestampSeconds:
        typeof timestampSeconds === 'number' && Number.isFinite(timestampSeconds)
          ? timestampSeconds
          : undefined,
      tags: Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [],
    },
    userId
  )
  sendSuccess(res, note, 'Note created successfully', 201)
})

export const updateNote = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.userId
  if (!userId) {
    sendUnauthorized(res, 'Authentication required')
    return
  }
  const id = req.params.id as string
  const existing = await userNotesService.getNoteById(id)
  if (!existing) {
    sendNotFound(res, 'Note not found')
    return
  }
  if (!existing.userId || existing.userId !== userId) {
    sendForbidden(res, 'Not authorized to modify this note')
    return
  }
  const updates = pickAllowedNoteUpdates((req.body ?? {}) as Record<string, unknown>)
  const updated = await userNotesService.updateNote(id, updates, userId)
  sendSuccess(res, updated, 'Note updated successfully')
})

export const deleteNote = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.userId
  if (!userId) {
    sendUnauthorized(res, 'Authentication required')
    return
  }
  const id = req.params.id as string
  const existing = await userNotesService.getNoteById(id)
  if (!existing) {
    sendNotFound(res, 'Note not found')
    return
  }
  if (!existing.userId || existing.userId !== userId) {
    sendForbidden(res, 'Not authorized to delete this note')
    return
  }
  const deleted = await userNotesService.deleteNote(id, userId)
  if (!deleted) {
    sendNotFound(res, 'Note not found')
    return
  }
  sendSuccess(res, { deleted: true }, 'Note deleted successfully')
})
