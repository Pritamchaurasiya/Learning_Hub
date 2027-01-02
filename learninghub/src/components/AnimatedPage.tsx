import { ReactNode } from 'react'
import { m, Variants, Transition } from 'framer-motion'
import { cn } from '../utils/cn'

interface AnimatedPageProps {
  children: ReactNode
  className?: string
}

const pageVariants: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
}

const pageTransition: Transition = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1],
}

export default function AnimatedPage({ children, className = '' }: AnimatedPageProps) {
  return (
    <m.div
      initial="initial"
      animate="animate"
      variants={pageVariants}
      transition={pageTransition}
      className={cn('w-full min-h-full outline-none', className)}
      role="region"
      aria-label="Page content"
    >
      {children}
    </m.div>
  )
}
