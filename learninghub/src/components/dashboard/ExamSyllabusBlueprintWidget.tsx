import React, { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen,
  Award,
  Clock,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  TrendingUp,
  FileText,
  Sparkles,
} from 'lucide-react'
import { Card } from '../ui/Card'
import { Button } from '../ui/Button'
import { useLearningContextStore } from '../../stores/useLearningContextStore'
import { TARGET_EXAMS_REGISTRY } from '../../services/pyqData'

export const ExamSyllabusBlueprintWidget: React.FC = () => {
  const navigate = useNavigate()
  const activeExam = useLearningContextStore(s => s.activeExam)
  const activeSubjects = useLearningContextStore(s => s.activeSubjects)

  const examName = activeExam?.name || 'Competitive Exam'
  const examSlug = activeExam?.slug || 'exam'

  // Match exam in PYQ/target registry for detailed official pattern
  const matchedMeta = useMemo(() => {
    return TARGET_EXAMS_REGISTRY.find(
      e =>
        e.slug === examSlug ||
        examSlug.includes(e.slug) ||
        e.slug.includes(examSlug) ||
        e.name.toLowerCase().includes(examName.toLowerCase())
    )
  }, [examSlug, examName])

  const defaultMarks = matchedMeta?.totalMarksDefault || 200
  const defaultDuration = matchedMeta?.durationMinutesDefault || 120
  const markingScheme =
    matchedMeta?.markingSchemeDescription ||
    '+2 for Correct, -0.5 for Incorrect (1/4th penalty), 0 for Unattempted.'
  const conductingBody =
    matchedMeta?.conductingBody || activeExam?.authority || 'National Testing Authority'

  const subjects = useMemo(() => {
    if (activeSubjects && activeSubjects.length > 0) return activeSubjects
    if (activeExam?.subjects && activeExam.subjects.length > 0) return activeExam.subjects
    return [
      { id: 'sub-1', name: 'General Intelligence & Reasoning', slug: 'reasoning' },
      { id: 'sub-2', name: 'General Awareness & Current Affairs', slug: 'general-awareness' },
      { id: 'sub-3', name: 'Quantitative Aptitude / Mathematics', slug: 'quant' },
      { id: 'sub-4', name: 'English Language & Comprehension', slug: 'english' },
    ]
  }, [activeSubjects, activeExam])

  return (
    <Card className="p-6 gradient-border bg-white/90 dark:bg-slate-900/80 backdrop-blur-2xl shadow-xl space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800/60 shadow-sm">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black text-gray-900 dark:text-white tracking-tight">
                {examName} Pattern & Syllabus Blueprint
              </h3>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60">
                Official Standard
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Conducted by {conductingBody} • Verified sectional blueprint & scoring matrix
            </p>
          </div>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate('/tests-a?mode=pyq')}
          className="text-xs font-bold shrink-0 gap-1.5 self-start sm:self-auto"
        >
          <FileText className="w-3.5 h-3.5 text-indigo-500" />
          View PYQ Papers
        </Button>
      </div>

      {/* 4 Pattern Highlights */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-gray-50/80 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5 text-gray-400 text-[10px] font-black uppercase tracking-wider">
            <Clock className="w-3.5 h-3.5 text-indigo-500" />
            Duration
          </div>
          <p className="text-lg font-black text-gray-900 dark:text-white mt-1 tabular-nums">
            {defaultDuration} <span className="text-xs font-medium text-gray-500">Mins</span>
          </p>
          <p className="text-[10px] text-gray-400">Timed CBT Interface</p>
        </div>

        <div className="p-3.5 rounded-2xl bg-gray-50/80 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5 text-gray-400 text-[10px] font-black uppercase tracking-wider">
            <Award className="w-3.5 h-3.5 text-amber-500" />
            Total Marks
          </div>
          <p className="text-lg font-black text-gray-900 dark:text-white mt-1 tabular-nums">
            {defaultMarks} <span className="text-xs font-medium text-gray-500">Pts</span>
          </p>
          <p className="text-[10px] text-gray-400">Standard Test Paper</p>
        </div>

        <div className="p-3.5 rounded-2xl bg-gray-50/80 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5 text-gray-400 text-[10px] font-black uppercase tracking-wider">
            <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
            Negative Penalty
          </div>
          <p className="text-sm font-black text-rose-600 dark:text-rose-400 mt-1 truncate">
            Active Penalty
          </p>
          <p className="text-[10px] text-gray-400">Strict negative penalty</p>
        </div>

        <div className="p-3.5 rounded-2xl bg-gray-50/80 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5 text-gray-400 text-[10px] font-black uppercase tracking-wider">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            Target Cutoff
          </div>
          <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {Math.round(defaultMarks * 0.72)}+
          </p>
          <p className="text-[10px] text-gray-400">Safe Tier-1 Target</p>
        </div>
      </div>

      {/* Marking Policy Alert Banner */}
      <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
        <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
        <div>
          <span className="font-extrabold">Marking Scheme Rule: </span>
          <span>{markingScheme}</span>
        </div>
      </div>

      {/* Subject-Wise Syllabus Checklist */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">
            Subject-Wise Syllabus Checklist ({subjects.length} Subjects)
          </h4>
          <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
            High-Yield Focus
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {subjects.map((sub, idx) => (
            <div
              key={sub.id || idx}
              onClick={() =>
                navigate(`/tests-a?exam=${examSlug}&subject=${encodeURIComponent(sub.name)}`)
              }
              className="p-3 rounded-2xl bg-gray-50/60 dark:bg-slate-800/40 hover:bg-indigo-50/50 dark:hover:bg-slate-800/80 border border-gray-200/50 dark:border-slate-800 hover:border-indigo-200 dark:hover:border-indigo-800/50 transition-all cursor-pointer flex items-center justify-between group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-6 h-6 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 flex items-center justify-center text-xs font-black shrink-0">
                  {idx + 1}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 dark:text-white truncate">
                    {sub.name}
                  </p>
                  <p className="text-[10px] text-gray-400">
                    {sub.topics ? `${sub.topics.length} Key Topics` : 'Comprehensive Exam Coverage'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all shrink-0" />
            </div>
          ))}
        </div>
      </div>

      {/* Quick Launch Action Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
        <p className="text-xs text-gray-500 dark:text-gray-400 text-center sm:text-left">
          Ready to gauge your score against national cutoffs?
        </p>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Button
            variant="primary"
            onClick={() => navigate('/tests-a')}
            className="flex-1 sm:flex-none text-xs font-bold gap-1.5 shadow-md shadow-indigo-500/20"
          >
            <CheckCircle2 className="w-4 h-4" />
            Attempt Full Mock Test
          </Button>
        </div>
      </div>
    </Card>
  )
}
