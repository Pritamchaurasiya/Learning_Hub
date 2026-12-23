import { useQuery, useMutation } from '@tanstack/react-query'
import { Target } from 'lucide-react'
import { useStore } from '../stores/useStore'
import { useLearningContextStore } from '../stores/useLearningContextStore'
import { studyPathsQuery } from '../utils/studyPaths'
import { fetchApi } from '../utils/api'

export default function StudyFocus({ onChange }: { onChange?: () => void }) {
  const userId = useStore(s => s.auth?.user?.id)
  const active = useLearningContextStore(s => s.activeExam)
  const paths = useQuery({ ...studyPathsQuery, enabled: Boolean(userId) })
  const save = useMutation({
    mutationFn: async (id: string) => {
      const path = paths.data?.find(p => p.id === id)
      const { difficulty, dailyGoal } = useLearningContextStore.getState()
      const res = await fetchApi('/auth/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          examId: path?.id ?? null,
          countryId: path?.countryId ?? null,
          subjectIds: path?.subjects?.map(s => s.id) ?? [],
          difficulty,
          dailyGoal,
        }),
      })
      return res.data
    },
    onSuccess: pref => {
      if (useStore.getState().auth.user?.id !== userId) return
      const context = useLearningContextStore.getState()
      if (pref.examId) {
        context.reconcileWithUser(pref)
        useLearningContextStore.setState({
          examAuthority: pref.exam?.authority ?? null,
          targetExamDate: pref.exam?.targetExamDate ?? null,
        })
      } else context.clearContext()
      useStore.getState().updateUser({ examPreference: pref })
      onChange?.()
    },
  })
  if (!userId) return null
  return (
    <div className="mb-4">
      <label
        htmlFor="study-focus-select"
        className="flex items-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-100"
      >
        <Target size={18} className="hidden sm:block shrink-0" aria-hidden="true" />
        <span className="shrink-0 text-xs sm:text-sm">
          {save.isPending ? 'Saving…' : 'Study focus'}
        </span>
        <select
          id="study-focus-select"
          name="studyFocus"
          aria-label="Study focus"
          className="min-h-11 w-0 min-w-0 flex-1 truncate rounded-xl border border-indigo-200 bg-white px-2 text-base dark:border-indigo-700 dark:bg-slate-900 sm:ml-auto sm:max-w-sm"
          disabled={!paths.data || save.isPending}
          value={active?.id ?? ''}
          onChange={e => save.mutate(e.target.value)}
        >
          <option value="">All paths</option>
          {active && !paths.data?.some(p => p.id === active.id) && (
            <option value={active.id}>{active.name}</option>
          )}
          {paths.data?.map(p => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {paths.isError && (
        <button className="min-h-11 underline" onClick={() => void paths.refetch()}>
          Retry loading study paths
        </button>
      )}
      {save.isError && <p role="alert">Could not save your focus. Please try again.</p>}
    </div>
  )
}
