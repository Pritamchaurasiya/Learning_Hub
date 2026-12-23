import { GraduationCap, ArrowUpRight } from 'lucide-react'
import { z } from 'zod'
import { lessonId } from '../lib/contracts'
const resource = z.strictObject({
  pdf: z.url({ protocol: /^https$/ }).optional(),
  video: z.url({ protocol: /^https$/ }).optional(),
  stream: z
    .string()
    .regex(/^[a-f0-9]{32}$/)
    .optional(),
})
const media = z.record(lessonId, resource)
import Studio from './Studio'
export default function Page() {
  return (
    <>
      <a className="skip" href="#lesson">
        Skip to the lesson
      </a>
      <header>
        <div className="frame flex items-center justify-between gap-3">
          <a className="brand" href="https://learninghub-385.pages.dev/dashboard">
            <span>
              <GraduationCap size={23} />
            </span>
            LearningHub
          </a>
          <a className="navlink" href="https://learninghub-385.pages.dev/ai-tutor">
            AI Tutor <ArrowUpRight size={17} />
          </a>
        </div>
      </header>
      <Studio resources={media.parse(JSON.parse(process.env.STUDIO_MEDIA || '{}'))} />
    </>
  )
}
