import { Router } from 'express'
import {
  listNotes,
  getNote,
  createNote,
  updateNote,
  deleteNote,
} from '../../controllers/userNotesController'
import { authenticate } from '../../middleware/authMiddleware'

const router = Router()

router.use(authenticate)
router.get('/', listNotes)
router.post('/', createNote)
router.get('/:id', getNote)
router.put('/:id', updateNote)
router.patch('/:id', updateNote)
router.delete('/:id', deleteNote)

export default router
