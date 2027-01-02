export type ContentLanguage = 'en' | 'hi'

export type QuestionCategory =
  'coding-ai' | 'exams-tests' | 'seo-design-career' | 'platform-pricing'

export interface StudentQuestionItem {
  id: number
  slug: string
  category: QuestionCategory
  questionEn: string
  questionHi: string
  shortAnswerEn: string
  shortAnswerHi: string
  relatedCourseSlug?: string
  relatedBlogSlug?: string
}

export interface CourseHeadingSection {
  h2QuestionEn: string
  h2QuestionHi: string
  answerEn: string
  answerHi: string
}

export interface PublicCourseTrack {
  slug: string
  category: 'Coding & AI' | 'Design & Marketing' | 'Competitive Exams'
  seoTitle: string
  h1Heading: string
  h1HeadingHi: string
  summaryEn: string
  summaryHi: string
  durationLabel: string
  levelLabel: string
  languagesLabel: string
  certificateName: string
  targetRoute: string
  modules: string[]
  sections: CourseHeadingSection[]
  faqs: Array<{ question: string; answer: string }>
}

export interface BlogSection {
  h2Question: string
  h2QuestionHi: string
  bodyEn: string
  bodyHi: string
  subSteps?: Array<{ h3Title: string; detailEn: string; detailHi: string }>
}

export interface BlogArticle {
  slug: string
  category: 'Python & Coding' | 'SEO & Digital Skills' | 'Competitive Exams' | 'AI & DSA'
  seoTitle: string
  h1Heading: string
  h1HeadingHi: string
  metaDescription: string
  directAnswerEn: string
  directAnswerHi: string
  publishedAt: string
  updatedAt: string
  readingMinutes: number
  relatedCourseSlug: string
  ctaLabelEn: string
  ctaRoute: string
  sections: BlogSection[]
  faqs: Array<{ question: string; answer: string }>
}

export const GSC_REGEX_PATTERNS = {
  universal:
    '^(how|what|why|when|where|who|which|can|could|should|does|do|is|are|am|was|were|will|would|may|might|how much|how long|how to|where can|where is|how do|best|free|online|learn)',
  hinglish:
    '.*(how|what|why|when|where|who|which|can|does|do|is|are|kaise|kya|kyu|kahan|kab|kitna|kaun|seekhe|sikhe|free|online|syllabus|pyq|mock).*',
} as const

export const STUDENT_QUESTIONS: StudentQuestionItem[] = [
  {
    id: 1,
    slug: 'online-course-for-beginners-in-hindi',
    category: 'coding-ai',
    questionEn: 'Which online course should beginners start with in Hindi and English?',
    questionHi: 'Beginners ke liye Hindi aur English me kaunsa online course shuru karein?',
    shortAnswerEn:
      'Beginners should start with Python for logical problem solving or Web Development (HTML, CSS, JavaScript) for building visible websites. Both tracks on LearningHub teach concepts in Hindi and English with hands-on exercises.',
    shortAnswerHi:
      'Beginners ke liye Python (logic aur automation ke liye) ya Web Development (HTML, CSS, JS websites banane ke liye) se start karna sahi rehta hai. LearningHub par dono Hindi + English explanations aur browser practice ke saath milte hain.',
    relatedCourseSlug: 'python',
    relatedBlogSlug: 'how-to-learn-python-from-scratch-in-30-days',
  },
  {
    id: 2,
    slug: 'how-to-learn-coding-from-scratch',
    category: 'coding-ai',
    questionEn: 'How to learn coding from scratch without prior experience?',
    questionHi: 'Zero experience ke saath coding bilkul basic se kaise seekhein?',
    shortAnswerEn:
      'Pick one beginner language (Python or JavaScript), practice 60 minutes daily writing small programs, build 3–5 real mini projects, and solve starter DSA challenges instead of just watching passive videos.',
    shortAnswerHi:
      'Ek language (Python ya JavaScript) chuno, roz 60 minute khud code likhkar practice karo, 3–5 chhote projects banao aur basics clear hone ke baad DSA challenges solve karo.',
    relatedCourseSlug: 'python',
    relatedBlogSlug: 'how-to-learn-coding-from-scratch',
  },
  {
    id: 3,
    slug: 'which-course-for-job-after-12th',
    category: 'seo-design-career',
    questionEn: 'Which skill-based courses help get a job after 12th?',
    questionHi: '12th ke baad job ya freelance kaam ke liye kaunse skill courses ache hain?',
    shortAnswerEn:
      'Full-Stack Web Development, Python Automation & Data Basics, SEO & Digital Marketing, and Graphic Design allow 12th-pass students to build measurable work portfolios within 3–6 months.',
    shortAnswerHi:
      '12th ke baad Web Development, Python Basics, SEO + Digital Marketing aur Graphic Design jaise practical skill tracks se aap 3–6 mahine me real portfolio projects bana sakte hain.',
    relatedCourseSlug: 'web-development',
    relatedBlogSlug: 'how-to-learn-web-development-for-free',
  },
  {
    id: 4,
    slug: 'how-long-to-learn-python',
    category: 'coding-ai',
    questionEn: 'How long does it take to learn Python from beginner level?',
    questionHi: 'Beginner level se Python seekhne me kitna time lagta hai?',
    shortAnswerEn:
      'With 60 to 90 minutes of structured daily practice, core Python syntax, functions, loops, lists, dictionaries, and basic projects take about 30 days. Intermediate automation and backend frameworks take 8–12 weeks.',
    shortAnswerHi:
      'Agar aap roz 60–90 minute practice karte hain to Python ki core syntax, loops, functions aur chhote scripts ~30 din me aa jate hain. Projects aur frameworks me 8–12 hafte lagte hain.',
    relatedCourseSlug: 'python',
    relatedBlogSlug: 'how-to-learn-python-from-scratch-in-30-days',
  },
  {
    id: 5,
    slug: 'what-is-learninghub-and-how-it-works',
    category: 'platform-pricing',
    questionEn: 'What is LearningHub and how does it work?',
    questionHi: 'LearningHub kya hai aur is par padhai kaise hoti hai?',
    shortAnswerEn:
      'LearningHub is a bilingual (Hindi & English) learning and practice platform combining career courses (Coding, Python, Web Dev, SEO, AI, Design) with 100,000+ JEE/NEET/BITSAT PYQs and the Tests A+ NTA-style CBT simulator.',
    shortAnswerHi:
      'LearningHub ek bilingual (Hindi + English) learning aur practice platform hai jahan aap Coding, Python, Web Dev, AI, SEO, Design courses ke saath JEE/NEET/BITSAT PYQs aur Tests A+ CBT mock exams practice kar sakte hain.',
    relatedCourseSlug: 'python',
  },
  {
    id: 6,
    slug: 'how-to-learn-web-development-free',
    category: 'coding-ai',
    questionEn: 'How to learn web development for free step by step?',
    questionHi: 'Web development free me step-by-step kaise seekhein?',
    shortAnswerEn:
      'Start with semantic HTML5 and responsive CSS/Tailwind layout in Week 1–2, add JavaScript DOM & API fetch in Week 3–4, then learn React and TypeScript using LearningHub free guides and browser coding sandboxes.',
    shortAnswerHi:
      'Pehle 2 hafte semantic HTML aur responsive CSS/Tailwind seekhein, agle 2 hafte JavaScript DOM & APIs, aur phir React + TypeScript par chhote projects banayein — LearningHub ke free guides aur sandbox ke saath.',
    relatedCourseSlug: 'web-development',
    relatedBlogSlug: 'how-to-learn-web-development-for-free',
  },
  {
    id: 7,
    slug: 'learn-seo-in-hindi',
    category: 'seo-design-career',
    questionEn: 'Where can beginners learn practical SEO in Hindi and English?',
    questionHi: 'Hindi aur English me practical SEO aur Google ranking kaise seekhein?',
    shortAnswerEn:
      'LearningHub’s bilingual SEO track covers user-question H1/H2 heading structure, technical sitemaps, schema JSON-LD, Open Graph previews, Search Console regex analysis, and llms.txt optimization.',
    shortAnswerHi:
      'LearningHub ke Hindi + English SEO track me aap real H1/H2 headings, technical sitemap/robots.txt, FAQ JSON-LD schema, Search Console regex filters aur llms.txt step-by-step seekhte hain.',
    relatedCourseSlug: 'seo',
    relatedBlogSlug: 'how-to-learn-seo-in-hindi-and-english',
  },
  {
    id: 8,
    slug: 'how-to-start-learning-ai',
    category: 'coding-ai',
    questionEn: 'How to start learning AI as a beginner in 2026?',
    questionHi: '2026 me AI (Artificial Intelligence) shuru se kaise seekhna start karein?',
    shortAnswerEn:
      'Begin with Python basics and data handling, understand linear algebra and probability fundamentals, learn prompt engineering & RAG workflows, and build a practical API-backed mini app before jumping into deep training math.',
    shortAnswerHi:
      'Sabse pehle Python basics aur logic strong karein, phir prompt workflows, RAG concepts aur AI APIs se mini project banayein, uske baad ML algorithms aur math depth me seekhein.',
    relatedCourseSlug: 'ai',
    relatedBlogSlug: 'how-to-start-learning-ai-and-dsa-together',
  },
  {
    id: 9,
    slug: 'fees-of-online-courses',
    category: 'platform-pricing',
    questionEn: 'What are the fees for online courses and mock tests on LearningHub?',
    questionHi: 'LearningHub par online courses aur mock tests ki fees kitni hai?',
    shortAnswerEn:
      'LearningHub offers a permanent Free tier with starter courses, DSA challenges, and chapter PYQs. Paid Pro & Tests A+ plans have transparent monthly or annual pricing with a 14-day refund policy and zero telemarketing calls.',
    shortAnswerHi:
      'LearningHub par Free tier hamesha free hai jisme starter courses, DSA problems aur chapter PYQs milte hain. Pro aur Tests A+ plans ki transparent pricing Pricing page par dekh sakte hain (zero spam calls).',
    relatedCourseSlug: 'python',
  },
  {
    id: 10,
    slug: 'how-to-get-certificate-after-course',
    category: 'platform-pricing',
    questionEn: 'How do students earn a verified certificate after completing a course?',
    questionHi: 'Course complete karne ke baad verified certificate kaise milta hai?',
    shortAnswerEn:
      'Complete the module exercises and pass the final course checkpoint assessment. LearningHub issues a publicly verifiable certificate with a unique lookup ID at /verify-certificate.',
    shortAnswerHi:
      'Course ke saare modules aur final assessment complete karne par aapko ek verifiable certificate milta hai, jise koi bhi recruiter /verify-certificate par check kar sakta hai.',
    relatedCourseSlug: 'python',
  },
  {
    id: 11,
    slug: 'learn-coding-without-college-degree',
    category: 'coding-ai',
    questionEn: 'Can I learn coding and get tech opportunities without a college degree?',
    questionHi: 'Kya bina B.Tech ya college degree ke coding seekh kar job mil sakti hai?',
    shortAnswerEn:
      'Yes. Many startups and freelance clients prioritize deployed GitHub projects, clean problem-solving skills, and consistent practice records over formal CS degrees.',
    shortAnswerHi:
      'Haan bilkul. Aaj bahut saari startups aur freelance clients degree se zyada aapke real live projects, clean code aur problem-solving skill dekhti hain.',
    relatedCourseSlug: 'web-development',
    relatedBlogSlug: 'how-to-learn-coding-from-scratch',
  },
  {
    id: 12,
    slug: 'which-programming-language-first',
    category: 'coding-ai',
    questionEn: 'Which programming language should a beginner learn first?',
    questionHi: 'Beginner ko sabse pehle kaunsi programming language seekhni chahiye?',
    shortAnswerEn:
      'Choose Python if you like readable syntax, AI, data, or automation. Choose JavaScript if you want to build websites and web apps. Choose C++ or Java mainly if your focus is campus DSA placements.',
    shortAnswerHi:
      'AI, data ya automation ke liye Python choose karein; websites aur full-stack apps banane ke liye JavaScript; aur campus DSA coding ke liye Java ya C++.',
    relatedCourseSlug: 'python',
    relatedBlogSlug: 'how-to-learn-coding-from-scratch',
  },
  {
    id: 13,
    slug: 'how-to-make-study-notes',
    category: 'exams-tests',
    questionEn: 'How to make effective notes for coding and exam revision?',
    questionHi: 'Coding aur exam revision ke liye effective short notes kaise banayein?',
    shortAnswerEn:
      'Write concise concept triggers, formula cards, and common mistakes ("distractor traps") rather than copying textbooks verbatim. Pair notes with spaced repetition reviews at Day 1, Day 3, Day 7, and Day 21.',
    shortAnswerHi:
      'Poori kitaab copy karne ki jagah crisp formulas, key code snippets aur apni galtiyon ka log banayein. Unhe Day 1, Day 3, Day 7 aur Day 21 par revise karein.',
    relatedCourseSlug: 'jee-neet-pyqs',
  },
  {
    id: 14,
    slug: 'learn-english-and-tech-communication',
    category: 'seo-design-career',
    questionEn:
      'How to improve English communication for tech interviews alongside Hindi learning?',
    questionHi:
      'Hindi medium students tech interviews ke liye English speaking aur clarity kaise sudharein?',
    shortAnswerEn:
      'Learn technical concepts first in Hindi/Hinglish so understanding stays clear, then practice explaining your code and solutions aloud in simple 2-sentence English summaries every day.',
    shortAnswerHi:
      'Concepts pehle apni comfortable Hindi/Hinglish language me samjhein, aur phir roz 10 minute apne project ya answer ko simple 2–3 English lines me bolkar practice karein.',
    relatedCourseSlug: 'web-development',
  },
  {
    id: 15,
    slug: 'how-to-stay-consistent-learning',
    category: 'exams-tests',
    questionEn: 'How do students stay consistent while learning online every day?',
    questionHi: 'Online padhte waqt daily consistency kaise maintain karein?',
    shortAnswerEn:
      'Set a realistic minimum daily streak (even 30–45 minutes), track topic completions visually, keep active distraction-free CBT/sandbox sessions, and review weekly accuracy rather than bingeing 8-hour marathons once a week.',
    shortAnswerHi:
      'Roz kam se kam 30–45 minute ka achievable daily target rakhein, topic progress track karein aur har week apna error log check karein.',
    relatedCourseSlug: 'jee-neet-pyqs',
  },
  {
    id: 16,
    slug: 'difference-between-course-and-tutorial',
    category: 'platform-pricing',
    questionEn: 'What is the difference between a structured course and a random tutorial?',
    questionHi: 'Structured course aur random YouTube tutorial me kya farq hota hai?',
    shortAnswerEn:
      'A random tutorial teaches an isolated trick with no feedback loop. A structured course sequences prerequisites cleanly, gives practice checkpoints, tests your recall, and ends with verifiable assessments.',
    shortAnswerHi:
      'Random tutorial ek topic dikha deta hai bina practice loop ke, jabki structured course step-by-step sequence, exercises, tests aur certificate feedback ke saath hota hai.',
    relatedCourseSlug: 'python',
  },
  {
    id: 17,
    slug: 'choose-right-course-for-career',
    category: 'seo-design-career',
    questionEn: 'How to choose the right technical or creative course for your career?',
    questionHi: 'Apne career goal ke hisaab se sahi course kaise select karein?',
    shortAnswerEn:
      'Match your daily strengths: choose Python/AI for logic & automation, Web Dev for product engineering, SEO/Digital Marketing for growth & freelancing, Graphic Design for visuals, or Tests A+ for IIT-JEE/NEET exams.',
    shortAnswerHi:
      'Logic aur automation pasand hai to Python/AI; apps banana ho to Web Dev; marketing/traffic growth ke liye SEO; visuals ke liye Graphic Design; aur entrance exams ke liye Tests A+ choose karein.',
    relatedCourseSlug: 'seo',
  },
  {
    id: 18,
    slug: 'online-vs-offline-learning',
    category: 'platform-pricing',
    questionEn: 'When is self-paced online learning more effective than offline coaching?',
    questionHi: 'Self-paced online learning kab offline coaching se zyada helpful hoti hai?',
    shortAnswerEn:
      'Online learning works better when you need flexible timing (job/college alongside), instant replay of hard topics, zero commute waste, and interactive computer-based mock analytics.',
    shortAnswerHi:
      'Jab aapko job/college ke saath flexible timing chahiye, topics repeat karke samajhne hon aur CBT mock analytics instantly chahiye, tab online practice zyada efficient hoti hai.',
    relatedCourseSlug: 'jee-neet-pyqs',
  },
  {
    id: 19,
    slug: 'learn-graphic-design-from-home',
    category: 'seo-design-career',
    questionEn: 'How to start learning graphic design from home?',
    questionHi: 'Ghar baithe Graphic Design kaise seekhein aur portfolio kaise banayein?',
    shortAnswerEn:
      'Learn typography, grid alignment, color contrast, and visual hierarchy first, practice redesigning 10 social posts, thumbnails, and landing hero graphics using Figma/Canva, and publish clean before-after case studies.',
    shortAnswerHi:
      'Pehle typography, alignment aur color contrast seekhein, phir 10 real thumbnails, posters aur UI banners recreate karke portfolio case studies publish karein.',
    relatedCourseSlug: 'graphic-design',
  },
  {
    id: 20,
    slug: 'skills-in-demand-2026',
    category: 'seo-design-career',
    questionEn: 'Which digital and engineering skills are in strong demand in 2026?',
    questionHi: '2026 me kaunse coding aur digital skills sabse zyada demand me hain?',
    shortAnswerEn:
      'AI workflow engineering & Python automation, Full-Stack TypeScript/React, Data Structures & System Design, Technical SEO + AI Search Optimization (llms.txt/Schema), and Product UI/Graphic Design remain highly valued.',
    shortAnswerHi:
      '2026 me Python + AI workflows, Full-Stack Web Dev, DSA & System Design, Technical SEO (Search + AI citations) aur Product Design high demand me hain.',
    relatedCourseSlug: 'ai',
  },
  {
    id: 21,
    slug: 'learn-digital-marketing-step-by-step',
    category: 'seo-design-career',
    questionEn: 'How to learn digital marketing step by step without wasting money?',
    questionHi: 'Digital marketing step-by-step bina paise barbaad kiye kaise seekhein?',
    shortAnswerEn:
      'Master organic foundations first: Search Intent & SEO, Content Writing, Search Console + Analytics, and landing page conversion before running paid ads.',
    shortAnswerHi:
      'Pehle free organic skills—SEO, keyword intent, Search Console, analytics aur content structure—seekhein, uske baad paid ad campaigns try karein.',
    relatedCourseSlug: 'digital-marketing',
    relatedBlogSlug: 'how-to-learn-seo-in-hindi-and-english',
  },
  {
    id: 22,
    slug: 'where-to-find-free-study-material',
    category: 'exams-tests',
    questionEn: 'Where can students find verified free study material and formula sheets?',
    questionHi: 'Verified free study material, notes aur PYQs kahan milenge?',
    shortAnswerEn:
      'LearningHub provides open course guides, chapter-wise JEE/NEET/BITSAT PYQ sets, formula handbooks, and interactive revision notes on both public tracks and offline PWA downloads.',
    shortAnswerHi:
      'LearningHub ke Courses, Blog aur Library section me free roadmaps, chapter-wise PYQs aur revision formula cards Hindi + English context me available hain.',
    relatedCourseSlug: 'jee-neet-pyqs',
  },
  {
    id: 23,
    slug: 'prepare-for-interview-after-course',
    category: 'coding-ai',
    questionEn: 'How should beginners prepare for technical interviews after finishing a course?',
    questionHi: 'Course complete hone ke baad coding ya tech interview ki taiyari kaise karein?',
    shortAnswerEn:
      'Spend 2 weeks polishing 2–3 live portfolio projects you can explain deeply, practice 50 core DSA patterns on LearningHub Problems, and run mock Q&A sessions explaining trade-offs clearly.',
    shortAnswerHi:
      'Apne 2–3 live projects ki working deep me samjhein, 50 core DSA problems solve karein aur Interview Simulator par answers bolkar practice karein.',
    relatedCourseSlug: 'web-development',
    relatedBlogSlug: 'how-to-learn-coding-from-scratch',
  },
  {
    id: 24,
    slug: 'learn-while-doing-job',
    category: 'seo-design-career',
    questionEn:
      'Can working professionals learn coding or digital skills alongside a full-time job?',
    questionHi: 'Kya full-time job ke saath coding, AI ya SEO seekhna possible hai?',
    shortAnswerEn:
      'Yes. A focused 45-minute morning or evening slot paired with a 3-hour weekend project block adds up to ~450 hours a year—enough to transition smoothly without quitting your job prematurely.',
    shortAnswerHi:
      'Haan! Roz 45 minute morning/evening me concept practice aur weekend par 3 ghante project banana sal bhar me career transition ke liye kaafi solid foundation banata hai.',
    relatedCourseSlug: 'python',
  },
  {
    id: 25,
    slug: 'get-internship-after-online-course',
    category: 'seo-design-career',
    questionEn: 'How do students qualify for internships after an online course?',
    questionHi: 'Online course ke baad internship kaise milti hai?',
    shortAnswerEn:
      'Combine your verified course certificate with 2 public deployed projects on GitHub/portfolio, write concise cold emails showing how you solved a real problem for that company, and include clean documentation.',
    shortAnswerHi:
      'Apne certificate ke saath 2 live deployed projects (GitHub/case study) dikhayein aur companies ko short project-proof outreach bhejein.',
    relatedCourseSlug: 'web-development',
  },
  {
    id: 26,
    slug: 'learninghub-courses-list',
    category: 'platform-pricing',
    questionEn: 'What is the full list of courses and exam tracks on LearningHub?',
    questionHi: 'LearningHub par kaun-kaun se courses aur exam tracks available hain?',
    shortAnswerEn:
      'Tracks include Python for Beginners, Full-Stack Web Development, SEO in Hindi & English, AI Basics, Graphic Design, Digital Marketing, DSA & System Design, and JEE/NEET/BITSAT PYQ + Tests A+ preparation.',
    shortAnswerHi:
      'LearningHub par Python, Web Development, SEO (Hindi+English), AI Basics, Graphic Design, Digital Marketing, DSA/System Design aur JEE/NEET/BITSAT Tests A+ available hain.',
    relatedCourseSlug: 'python',
  },
  {
    id: 27,
    slug: 'download-learninghub-notes-offline',
    category: 'exams-tests',
    questionEn: 'How can I access LearningHub notes and question packs offline?',
    questionHi: 'LearningHub notes aur test packs ko offline bina internet kaise use karein?',
    shortAnswerEn:
      'Install LearningHub as a Progressive Web App (PWA) directly from Chrome/Edge/Android and save revision packs or Tests A+ mock caches to study cleanly offline on commutes.',
    shortAnswerHi:
      'LearningHub ko apne phone ya laptop me PWA ke roop me install karein—revision notes aur cached practice packs offline bhi kaam karte hain.',
    relatedCourseSlug: 'jee-neet-pyqs',
  },
  {
    id: 28,
    slug: 'is-learninghub-free-or-paid',
    category: 'platform-pricing',
    questionEn: 'Is LearningHub completely free or paid?',
    questionHi: 'Kya LearningHub poori tarah free hai ya paid plans bhi hain?',
    shortAnswerEn:
      'LearningHub operates a freemium model: starter coding courses, public blog guides, core chapter PYQs, and foundational DSA tools are free permanently; Pro/Tests A+ tiers fund unlimited adaptive simulations and verified exams.',
    shortAnswerHi:
      'Core learning, starter courses, public blogs aur foundation PYQs hamesha free hain; full-scale adaptive mock tests aur AI tools ke liye optional Pro/Tests A+ tiers hain.',
    relatedCourseSlug: 'python',
  },
  {
    id: 29,
    slug: 'track-learning-progress',
    category: 'exams-tests',
    questionEn: 'How can students track daily learning progress and accuracy?',
    questionHi: 'Apni daily padhai ki progress, accuracy aur speed kaise track karein?',
    shortAnswerEn:
      'Use the Tests A+ Performance & Distractor Analytics dashboard to measure chapter accuracy, pacing seconds per question, streak consistency, and SM-2 spaced revision schedules.',
    shortAnswerHi:
      'Tests A+ analytics aur dashboard par aapko chapter accuracy, time-per-question pacing, distractor mistakes aur revision schedule sab clear milta hai.',
    relatedCourseSlug: 'jee-neet-pyqs',
    relatedBlogSlug: 'how-to-crack-jee-neet-with-pyqs-and-cbt-mocks',
  },
  {
    id: 30,
    slug: 'best-course-for-freelancing',
    category: 'seo-design-career',
    questionEn: 'Which skills work best for freelancing from home in India?',
    questionHi:
      'India me ghar baithe freelancing karne ke liye kaunse skills best kaam karte hain?',
    shortAnswerEn:
      'Technical & Local SEO (helping local clinics/businesses rank on Google), Web Development (React/Next.js business sites), Graphic Design (landing assets & social kits), and Python Automation scripts offer strong freelance demand.',
    shortAnswerHi:
      'Freelancing ke liye Local/Technical SEO, Web Development (business websites), Graphic Design aur Python Automation scripts sabse fast client results dilate hain.',
    relatedCourseSlug: 'seo',
    relatedBlogSlug: 'how-to-learn-seo-in-hindi-and-english',
  },
  {
    id: 31,
    slug: 'what-is-tests-a-plus-cbt-engine',
    category: 'exams-tests',
    questionEn: 'How does the Tests A+ CBT Simulator help JEE and NEET students?',
    questionHi:
      'Tests A+ CBT Simulator JEE aur NEET students ke score improve karne me kaise madad karta hai?',
    shortAnswerEn:
      'Tests A+ replicates the official NTA exam interface (color palette, countdown timer, multi-correct/numerical inputs) and breaks down why wrong options tempted you (distractor deconstruction) plus Anki export.',
    shortAnswerHi:
      'Tests A+ bilkul real NTA CBT interface deta hai, saath hi ye dikhata hai ki aapne kaunsi galti (distractor trap) ki aur Anki flashcards me export karta hai.',
    relatedCourseSlug: 'jee-neet-pyqs',
    relatedBlogSlug: 'how-to-crack-jee-neet-with-pyqs-and-cbt-mocks',
  },
]

export const PUBLIC_COURSES: PublicCourseTrack[] = [
  {
    slug: 'python',
    category: 'Coding & AI',
    seoTitle: 'Python Course for Beginners in Hindi & English (30-Day Plan) | LearningHub',
    h1Heading: 'Learn Python Programming from Scratch in Hindi & English',
    h1HeadingHi: 'Zero Se Python Programming Seekhein (Hindi & English Me Step-by-Step)',
    summaryEn:
      'Master Python syntax, problem-solving logic, file automation, and API basics in 30 days with structured exercises, Hindi/English guidance, and a verifiable completion certificate.',
    summaryHi:
      '30 din ke structured plan ke saath Python syntax, logic building, data structures aur real automation projects Hindi + English me seekhein aur verified certificate paayein.',
    durationLabel: '30 Days (60 mins/day)',
    levelLabel: 'Complete Beginner',
    languagesLabel: 'Hindi + English',
    certificateName: 'Python Programming Foundations Certificate',
    targetRoute: '/problems',
    modules: [
      'Week 1: Variables, Data Types, Conditions & Loops with Logic Drills',
      'Week 2: Functions, Lists, Dictionaries, Sets & Strings Mastery',
      'Week 3: File Handling, JSON APIs, Error Handling & CLI Mini Tools',
      'Week 4: Object-Oriented Python, Intro DSA & Verified Capstone Assessment',
    ],
    sections: [
      {
        h2QuestionEn: 'How does this Python beginner course work?',
        h2QuestionHi: 'Ye Python beginner course kaise kaam karta hai?',
        answerEn:
          'Every concept is taught using relatable real-world examples instead of dry academic jargon. You solve 5–10 short interactive exercises immediately after each lesson inside your browser.',
        answerHi:
          'Har topic simple daily examples se samjhaya jata hai aur har lesson ke turant baad browser me chhote coding tasks solve karne ko milte hain.',
      },
      {
        h2QuestionEn: 'What certificate will I get after completing Python?',
        h2QuestionHi: 'Python course poora karne ke baad kaisa certificate milega?',
        answerEn:
          'Passing the capstone project unlocks a digitally signed certificate with a public verification URL you can share on LinkedIn and your resume.',
        answerHi:
          'Capstone project pass karne par aapko unique URL wala verified digital certificate milta hai jo resume aur LinkedIn par verify ho sakta hai.',
      },
    ],
    faqs: [
      {
        question: 'Do I need maths or prior coding to start Python?',
        answer: 'No. Basic school arithmetic and logical thinking are enough to start Python.',
      },
      {
        question: 'Can I practice Python directly without heavy software setup?',
        answer:
          'Yes, you can start directly in LearningHub’s browser sandbox or run lightweight local scripts.',
      },
    ],
  },
  {
    slug: 'web-development',
    category: 'Coding & AI',
    seoTitle: 'Free Web Development Roadmap & Course (HTML, CSS, JS, React) | LearningHub',
    h1Heading: 'Full-Stack Web Development Course in Hindi & English',
    h1HeadingHi: 'Web Development Course — HTML, CSS, JavaScript Aur React Step-by-Step',
    summaryEn:
      'Go from building your first HTML page to responsive Tailwind UIs, JavaScript APIs, and production React + TypeScript web applications with clean SEO semantics.',
    summaryHi:
      'Pehle HTML page se lekar responsive Tailwind design, JavaScript APIs aur React + TypeScript real websites banana bilkul zero se seekhein.',
    durationLabel: '6–8 Weeks',
    levelLabel: 'Beginner to Intermediate',
    languagesLabel: 'Hindi + English',
    certificateName: 'Full-Stack Web Engineering Certificate',
    targetRoute: '/problems',
    modules: [
      'Module 1: Semantic HTML5, Accessible Headings & Responsive CSS Grid/Flexbox',
      'Module 2: Tailwind CSS Design Systems & Mobile-First Layouts',
      'Module 3: Modern JavaScript ES6+, Async/Await & REST API Integration',
      'Module 4: React Components, TypeScript, Routing & Performance Optimization',
    ],
    sections: [
      {
        h2QuestionEn: 'How long does it take to build a real website from scratch?',
        h2QuestionHi: 'Bilkul zero se apni pehli real website banane me kitna time lagta hai?',
        answerEn:
          'Learners typically deploy their first responsive portfolio site within 14 days and full interactive React applications within 6 weeks.',
        answerHi:
          'Roz 1 ghanta practice karne par 14 din me responsive portfolio site aur ~6 hafte me interactive React web apps ban jate hain.',
      },
      {
        h2QuestionEn: 'Can beginners get freelance or junior roles with web development?',
        h2QuestionHi:
          'Kya web development seekh kar freelance projects ya internship mil sakti hai?',
        answerEn:
          'Yes. Businesses constantly hire developers who can build fast, mobile-friendly, SEO-ready websites that load smoothly.',
        answerHi:
          'Haan, fast aur SEO-friendly business websites banane wale developers ki local businesses aur startups me lagatar demand rehti hai.',
      },
    ],
    faqs: [
      {
        question: 'Is HTML & CSS alone enough for a job?',
        answer:
          'HTML & CSS start your foundation, while JavaScript and React/TypeScript make you ready for product engineering roles.',
      },
    ],
  },
  {
    slug: 'seo',
    category: 'Design & Marketing',
    seoTitle: 'Practical SEO Course in Hindi & English (H1, Sitemap, GSC, llms.txt) | LearningHub',
    h1Heading: 'Practical SEO & AI Search Optimization in Hindi & English',
    h1HeadingHi: 'SEO Course Hindi + English Me — Google, ChatGPT Aur Gemini Ranking System',
    summaryEn:
      'Learn real customer-question SEO: search intent research, Search Console regex mining, clean H1/H2 architecture, sitemap + robots.txt + Schema JSON-LD, Open Graph previews, and llms.txt.',
    summaryHi:
      'Keyword stuffing nahi—real customer sawaal dhoondhna, GSC Regex, crisp H1/H2 headings, FAQ Schema, WhatsApp OG previews aur AI ke liye llms.txt lagana practical example ke saath seekhein.',
    durationLabel: '3 Weeks',
    levelLabel: 'Beginner to Pro',
    languagesLabel: 'Hindi + English',
    certificateName: 'Search & AI Visibility Specialist Certificate',
    targetRoute: '/faq',
    modules: [
      'Module 1: Real Customer Questions & Hindi/English Search Console Regex Mining',
      'Module 2: Clean On-Page SEO — One Clear H1, Title != H1, Zero Hype Copy',
      'Module 3: Technical Launch — XML Sitemap, Robots.txt, Open Graph & Bing Import',
      'Module 4: AI Answer Optimization — llms.txt, Direct First-100-Words & FAQ JSON-LD',
    ],
    sections: [
      {
        h2QuestionEn: 'Why should headings match real customer questions?',
        h2QuestionHi: 'Headings hamesha customer ke asli sawaal jaise kyu likhne chahiye?',
        answerEn:
          'Users search natural questions like "How long does it take?" or "Course fees kya hai?" instead of generic labels. Answering those questions directly improves Google snippets and AI citations.',
        answerHi:
          'Log Google aur ChatGPT par "How does it work?" ya "Fees kitni hai?" jaise sawal poochte hain. Unhi par H2 aur direct jawab likhne se visibility tezi se badhti hai.',
      },
      {
        h2QuestionEn: 'How does llms.txt help LearningHub and other sites appear in AI answers?',
        h2QuestionHi:
          'llms.txt file ChatGPT, Gemini aur Claude me website dikhane me kaise help karti hai?',
        answerEn:
          'Placing a clean Markdown summary at /llms.txt gives AI crawlers exact verified URLs, pricing facts, and course descriptions without parsing messy HTML.',
        answerHi:
          '/llms.txt par clean Markdown file rakhne se AI engines ko aapki website ke sahi courses, URLs aur facts seedhe aur accurately samajh aate hain.',
      },
    ],
    faqs: [
      {
        question: 'Does good SEO require paid tools from day one?',
        answer:
          'No. Google Search Console, Bing Webmaster Tools, custom regex filters, and clean HTML structure work completely free.',
      },
    ],
  },
  {
    slug: 'ai',
    category: 'Coding & AI',
    seoTitle: 'AI Basics & Practical LLM Workflows Course for Beginners | LearningHub',
    h1Heading: 'Artificial Intelligence Basics & Prompt Engineering in Hindi & English',
    h1HeadingHi: 'AI Basics Course — Prompting, Automation Aur LLM Apps Banana Seekhein',
    summaryEn:
      'Start learning AI step by step without getting overwhelmed by PhD math: structured prompting, Python AI API integration, RAG knowledge grounding, and AI search readiness.',
    summaryHi:
      'Bina confusion ke AI basics shuru karein: effective prompting, Python ke saath AI APIs, RAG knowledge systems aur real productivity workflows.',
    durationLabel: '4 Weeks',
    levelLabel: 'Beginner Friendly',
    languagesLabel: 'Hindi + English',
    certificateName: 'Applied AI & LLM Workflows Certificate',
    targetRoute: '/ai-tutor',
    modules: [
      'Week 1: How LLMs Work, Token Mechanics & Structured Prompt Patterns',
      'Week 2: Python + AI API Calls, JSON Outputs & Evaluation Checks',
      'Week 3: Retrieval-Augmented Generation (RAG) & Personal Knowledge Assistants',
      'Week 4: Building & Deploying Your First Bilingual AI Helper',
    ],
    sections: [
      {
        h2QuestionEn: 'Do I need advanced calculus before learning AI?',
        h2QuestionHi: 'AI seekhne se pehle kya heavy math aana zaroori hai?',
        answerEn:
          'Not for applied AI engineering. Start with Python scripting and API workflows first, then pick up linear algebra and statistics gradually when training custom models.',
        answerHi:
          'Applied AI apps banane ke liye pehle Python aur prompting kaafi hai; deep model research ke liye math baad me step-by-step seekha ja sakta hai.',
      },
    ],
    faqs: [
      {
        question: 'Can non-CS students learn AI workflows?',
        answer:
          'Yes—with basic Python logic, commerce, science, and design learners use AI workflows daily.',
      },
    ],
  },
  {
    slug: 'graphic-design',
    category: 'Design & Marketing',
    seoTitle: 'Graphic Design Course from Home in Hindi & English | LearningHub',
    h1Heading: 'Graphic Design & Visual Branding from Home (Beginner Track)',
    h1HeadingHi: 'Ghar Baithe Graphic Design Seekhein — Posters, Thumbnails & UI Assets',
    summaryEn:
      'Build real visual intuition from home: typography pairing, spacing grids, color accessibility, social/YouTube thumbnails, Open Graph banners, and clean client portfolios.',
    summaryHi:
      'Typography, spacing grid, color contrast, high-CTR thumbnails aur clean social/web graphics banana ghar baithe practice ke saath seekhein.',
    durationLabel: '3–4 Weeks',
    levelLabel: 'Beginner',
    languagesLabel: 'Hindi + English',
    certificateName: 'Visual & Digital Graphic Design Certificate',
    targetRoute: '/notes',
    modules: [
      'Module 1: Layout Grid, White Space & Typography Hierarchy',
      'Module 2: Color Theory, Contrast Accessibility & Brand Kits',
      'Module 3: YouTube Thumbnails, Carousels & High-Impact OG Social Banners',
      'Module 4: Client-Ready Portfolio Case Studies & Export Standards',
    ],
    sections: [
      {
        h2QuestionEn: 'What computer specifications do I need to learn graphic design from home?',
        h2QuestionHi: 'Ghar se graphic design seekhne ke liye kaunsa laptop ya internet chahiye?',
        answerEn:
          'Browser-based tools like Figma run smoothly on a regular 8 GB RAM laptop with standard Wi-Fi, so you do not need expensive workstation hardware to begin.',
        answerHi:
          'Shuruat karne ke liye regular 8 GB RAM laptop par Figma jaise browser tools bilkul smooth chalte hain.',
      },
    ],
    faqs: [
      {
        question: 'Can graphic design help me earn through freelancing?',
        answer:
          'Yes, businesses and creators continuously hire designers for landing graphics, pitch decks, and social media creatives.',
      },
    ],
  },
  {
    slug: 'digital-marketing',
    category: 'Design & Marketing',
    seoTitle: 'Digital Marketing Step-by-Step Course (SEO, Content, Analytics) | LearningHub',
    h1Heading: 'Digital Marketing Step-by-Step in Hindi & English',
    h1HeadingHi: 'Digital Marketing Step-by-Step — Content, SEO Aur Organic Growth',
    summaryEn:
      'Understand customer search psychology, content funnels, short-form video hooks (YouTube Shorts), SEO landing pages, and analytics without burning ad budget blindly.',
    summaryHi:
      'Customer search psychology, 30-day content calendar, YouTube Shorts hooks, SEO landing pages aur Google Analytics practically seekhein.',
    durationLabel: '4 Weeks',
    levelLabel: 'Beginner to Intermediate',
    languagesLabel: 'Hindi + English',
    certificateName: 'Digital Growth & Content Strategy Certificate',
    targetRoute: '/faq',
    modules: [
      'Week 1: Customer Research & Question-Based Content Strategy',
      'Week 2: SEO Landing Pages, FAQ Schema & Internal Linking',
      'Week 3: Short-Form Hooks (YouTube Shorts / Reels) & WhatsApp Sharing',
      'Week 4: Search Console, Bing Webmaster & Conversion Tracking',
    ],
    sections: [
      {
        h2QuestionEn: 'How should beginners start digital marketing with zero ad budget?',
        h2QuestionHi: 'Zero ad budget ke saath digital marketing kaise shuru karein?',
        answerEn:
          'Focus on organic traffic engines first: answer 30 real buyer questions on well-structured web pages, publish consistent short-form video explainers, and measure clicks in Search Console.',
        answerHi:
          'Pehle free organic channels par kaam karein: 30 real buyer questions par clear pages aur short videos banayein, phir Search Console data dekhkar improve karein.',
      },
    ],
    faqs: [
      {
        question: 'Is digital marketing suitable after 12th or college?',
        answer:
          'Yes, any graduate or 12th student with strong communication and consistency can start.',
      },
    ],
  },
  {
    slug: 'jee-neet-pyqs',
    category: 'Competitive Exams',
    seoTitle: 'JEE, NEET & BITSAT Chapter-Wise PYQs + Tests A+ CBT Simulator | LearningHub',
    h1Heading: 'JEE, NEET & BITSAT Chapter PYQs and Tests A+ CBT Simulator',
    h1HeadingHi: 'JEE, NEET & BITSAT PYQs Aur NTA CBT Mock Tests Practice Track',
    summaryEn:
      'Practice 100,000+ verified previous year questions (2010–2026) with NTA-identical Tests A+ CBT interface, distractor error analysis, SM-2 spaced formula revision, and offline PWA support.',
    summaryHi:
      '2010–2026 ke verified JEE, NEET aur BITSAT chapter PYQs, real NTA Tests A+ CBT mock tests, error analysis aur spaced formula revision ek jagah practice karein.',
    durationLabel: 'Self-Paced (Exam Cycle)',
    levelLabel: 'JEE / NEET / BITSAT',
    languagesLabel: 'English + Hinglish Guides',
    certificateName: 'Tests A+ Verified Performance Scorecard',
    targetRoute: '/tests-a',
    modules: [
      'Track 1: Chapter-Wise Verified PYQs (Physics, Chemistry, Mathematics, Biology)',
      'Track 2: Tests A+ NTA CBT Simulator with Official Question Palette States',
      'Track 3: Distractor Deconstruction & Careless vs Conceptual Error Tracking',
      'Track 4: SuperMemo SM-2 Formula Cards & Anki / Offline Export',
    ],
    sections: [
      {
        h2QuestionEn: 'How does the Tests A+ CBT interface match real NTA exams?',
        h2QuestionHi: 'Tests A+ simulator real NTA CBT exam se kaise match karta hai?',
        answerEn:
          'Tests A+ reproduces official question statuses (Not Visited, Answered, Marked for Review), section locking, negative marking rules, and post-test distractor diagnostics.',
        answerHi:
          'Tests A+ me real exam jaise palette colors, timer rules, numerical/MCQ inputs aur test ke baad detailed distractor error analysis milta hai.',
      },
    ],
    faqs: [
      {
        question: 'Can I attempt JEE/NEET tests offline during travel?',
        answer: 'Yes, LearningHub supports PWA offline test caching and later background sync.',
      },
    ],
  },
]

export const BLOG_ARTICLES: BlogArticle[] = [
  {
    slug: 'how-to-learn-python-from-scratch-in-30-days',
    category: 'Python & Coding',
    seoTitle: '30-Day Python Learning Plan in Hindi & English for Beginners | LearningHub',
    h1Heading: 'How to Learn Python from Scratch in 30 Days',
    h1HeadingHi: '30 Din Me Zero Se Python Kaise Seekhein (Complete Beginner Roadmap)',
    metaDescription:
      'Follow a structured 30-day Python roadmap in Hindi & English: what setup you need, daily 60-minute topics, mini projects, and common beginner mistakes to avoid.',
    directAnswerEn:
      'You can learn core Python from scratch in 30 days by practicing 60 to 90 minutes daily: spend Week 1 on variables, conditions, and loops; Week 2 on functions, lists, and dictionaries; Week 3 on file automation and APIs; and Week 4 building two real projects with problem-solving drills.',
    directAnswerHi:
      'Aap roz 60–90 minute lagakar 30 din me Python fundamentals seekh sakte hain: Week 1 me variables, conditions aur loops; Week 2 me functions, lists aur dictionaries; Week 3 me files/APIs; aur Week 4 me 2 real mini projects + coding drills complete karein.',
    publishedAt: '2026-11-11',
    updatedAt: '2026-11-11',
    readingMinutes: 6,
    relatedCourseSlug: 'python',
    ctaLabelEn: 'Start Python Track on LearningHub',
    ctaRoute: '/courses/python',
    sections: [
      {
        h2Question: 'What do I need before starting Python?',
        h2QuestionHi: 'Python shuru karne se pehle kya-kya chahiye?',
        bodyEn:
          'You only need basic comfort using a browser and a simple code editor (or LearningHub’s browser coding sandbox). Do not wait to memorize theory before writing your first print and input program.',
        bodyHi:
          'Shuru karne ke liye sirf ek basic browser ya lightweight editor chahiye. Pehle din se khud code type karein—sirf videos dekhne se programming nahi aati.',
        subSteps: [
          {
            h3Title: 'Before you start — setup checklist',
            detailEn:
              'Pick one 60-minute daily slot, open a practice notebook for error notes, and avoid switching between 5 different tutorials.',
            detailHi:
              'Roz ek fixed 60-minute slot rakhein, apni common errors likhne ke liye ek note file rakhein aur ek hi roadmap follow karein.',
          },
        ],
      },
      {
        h2Question: 'What should I study in Weeks 1 to 4?',
        h2QuestionHi: 'Week 1 se Week 4 tak ka daily breakdown kya hona chahiye?',
        bodyEn:
          'Breaking 30 days into weekly milestones prevents burnout and keeps every week tied to an actual working script you built yourself.',
        bodyHi:
          '4 weeks ko chhote achievable targets me baantne se har hafte ek real working output dikhta hai.',
        subSteps: [
          {
            h3Title: 'Week 1 & 2 — Core syntax, loops & data structures',
            detailEn:
              'Practice if/else logic, for/while loops, string slicing, lists, tuples, and dictionaries by building a CLI calculator and expense logger.',
            detailHi:
              'Conditions, loops, strings, lists aur dictionaries seekhkar chhota expense tracker aur quiz script banayein.',
          },
          {
            h3Title: 'Week 3 & 4 — Files, APIs & real mini projects',
            detailEn:
              'Read/write CSV and JSON files, handle exceptions cleanly, fetch live data with requests, and deploy a clean automation or portfolio script.',
            detailHi:
              'CSV/JSON files handle karein, APIs se data fetch karein aur week 4 me 2 verified beginner projects complete karein.',
          },
        ],
      },
      {
        h2Question: 'How long does it take to become job or internship ready?',
        h2QuestionHi: 'Python ke baad job ya internship ready hone me kitna time lagta hai?',
        bodyEn:
          'After the 30-day foundation, spend another 4–8 weeks learning either Django/FastAPI backend APIs, data analytics (Pandas/SQL), or core DSA depending on your career track.',
        bodyHi:
          '30-day foundation ke baad agle 4–8 hafte backend APIs (FastAPI/Django), SQL/Data basics ya DSA practice par focus karne se internship portfolio strong ho jata hai.',
      },
    ],
    faqs: [
      {
        question: 'How long does it take to learn Python completely?',
        answer:
          'Core foundations take 30 days with daily practice; specialization in backend, AI, or data takes 2–3 months.',
      },
      {
        question: 'Is Python available in Hindi and English on LearningHub?',
        answer:
          'Yes, every module and guide supports clear Hindi/Hinglish and English explanations.',
      },
    ],
  },
  {
    slug: 'how-to-learn-coding-from-scratch',
    category: 'Python & Coding',
    seoTitle: 'Coding Without a CS Degree: Beginner Guide in Hindi & English | LearningHub',
    h1Heading: 'How to Learn Coding from Scratch Without a CS Degree',
    h1HeadingHi: 'Bina College Degree Ke Coding Bilkul Basic Se Kaise Seekhein?',
    metaDescription:
      'Step-by-step beginner roadmap to learn coding from zero without a CS degree: choosing your first language, avoiding tutorial traps, and building real portfolio proof.',
    directAnswerEn:
      'To learn coding from scratch without a degree, pick one practical language (Python for automation/AI or JavaScript for web development), practice problem solving daily for 60 minutes, build 3 deployed portfolio projects, and document every solution clearly on GitHub instead of endlessly collecting certificates.',
    directAnswerHi:
      'Bina CS degree ke coding seekhne ke liye ek language (Python ya JavaScript) choose karein, roz 60 minute khud code likhkar practice karein, 3 real working projects deploy karein aur unhe GitHub par clean README ke saath showcase karein.',
    publishedAt: '2026-11-11',
    updatedAt: '2026-11-11',
    readingMinutes: 5,
    relatedCourseSlug: 'web-development',
    ctaLabelEn: 'Explore Web & Coding Tracks',
    ctaRoute: '/courses/web-development',
    sections: [
      {
        h2Question: 'Which programming language should beginners learn first?',
        h2QuestionHi: 'Shuruat me sabse pehle kaunsi language seekhein?',
        bodyEn:
          'If you want visual websites and fast freelance projects, pick HTML, CSS & JavaScript. If you want automation, backend logic, or AI workflows, pick Python.',
        bodyHi:
          'Agar aapko websites aur freelancing pasand hai to HTML, CSS aur JavaScript; aur agar automation ya AI banana ho to Python best starting point hai.',
      },
      {
        h2Question: 'How do you escape "tutorial hell" while self-learning?',
        h2QuestionHi: 'Tutorial hell se kaise bachein aur khud code kaise likhein?',
        bodyEn:
          'Apply the 30/70 rule: watch or read concepts for 30% of your session, then close the guide and solve exercises or modify code independently for 70% of the time.',
        bodyHi:
          '30/70 rule follow karein: sirf 30% time video/notes dekhein aur 70% time bina dekhe code edit karke chhote features khud banayein.',
      },
    ],
    faqs: [
      {
        question: 'Can I learn coding without a college degree?',
        answer:
          'Yes. Employers and clients verify working deployed projects, GitHub commits, and interview problem solving.',
      },
    ],
  },
  {
    slug: 'how-to-learn-seo-in-hindi-and-english',
    category: 'SEO & Digital Skills',
    seoTitle: 'SEO Audit, H1 Headings & llms.txt Guide in Hindi & English | LearningHub',
    h1Heading: 'How to Learn SEO Step by Step in Hindi and English',
    h1HeadingHi: 'SEO Step-by-Step Kaise Seekhein (Customer Questions, H1, Sitemap & llms.txt)',
    metaDescription:
      'Practical SEO playbook for websites: finding real customer questions via Search Console regex, writing ONE clear H1 per page, Title vs H1, schema markup, and AI llms.txt setup.',
    directAnswerEn:
      'Effective modern SEO focuses on answering real customer questions rather than stuffing hype words. Ensure one clear Topic H1 per page that differs from the Google Title tag, format H2s as customer questions, answer clearly in the first 100 words, add FAQ JSON-LD schema, submit sitemap.xml in Google Search Console & Bing, and publish /llms.txt for AI engines.',
    directAnswerHi:
      'Modern SEO ka rule simple hai: keyword stuffing nahi, real customer sawaal solve karo. Har page par ek clear H1 (Title tag se alag) rakhein, H2 ko user questions jaise likhein, pehle 100 words me seedha jawab dein, FAQ Schema + Sitemap lagayein aur AI engines ke liye /llms.txt add karein.',
    publishedAt: '2026-11-11',
    updatedAt: '2026-11-11',
    readingMinutes: 7,
    relatedCourseSlug: 'seo',
    ctaLabelEn: 'Open 30 Real Questions & GSC Regex Kit',
    ctaRoute: '/faq',
    sections: [
      {
        h2Question: 'How do you structure H1, Title tags, and H2 customer questions?',
        h2QuestionHi: 'H1, Page Title aur H2 headings likhne ka sahi formula kya hai?',
        bodyEn:
          'Write one H1 per page combining Service/Topic + Context, keep extra hero subtitles in paragraph tags, keep Title tags optimized for Google clicks (different from H1), and avoid hype adjectives.',
        bodyHi:
          'Ek page par sirf ek H1 rakhein (Service + Topic), extra design text ke liye <p> tag use karein, Title tag ko H1 se thoda alag rakhein aur "Best/Guaranteed" jaise hype words hata dein.',
      },
      {
        h2Question: 'How do you find customer questions with Google Search Console regex?',
        h2QuestionHi: 'Google Search Console me Custom Regex lagakar customer sawal kaise pakdein?',
        bodyEn:
          'Go to Search Console -> Performance -> + Add filter -> Query -> Custom (regex) and match English or Hindi/Hinglish question starters like how, what, kaise, kya, kitna, free, online.',
        bodyHi:
          'Search Console -> Performance -> Query -> Custom (regex) me question regex paste karke aap exact wahi sawaal dekh sakte hain jo users sach me Google par pooch rahe hain.',
      },
    ],
    faqs: [
      {
        question: 'Should H1 and Meta Title be identical?',
        answer:
          'No. They should cover closely related search intent while serving different roles: Title optimizes search click-through; H1 sets clear on-page context.',
      },
    ],
  },
  {
    slug: 'how-to-crack-jee-neet-with-pyqs-and-cbt-mocks',
    category: 'Competitive Exams',
    seoTitle: 'JEE & NEET Preparation Strategy: Chapter PYQs + Tests A+ CBT | LearningHub',
    h1Heading: 'How to Prepare for JEE & NEET Using PYQs and CBT Mock Tests',
    h1HeadingHi: 'Chapter PYQs Aur CBT Mock Tests Se JEE / NEET Score Kaise Improve Karein?',
    metaDescription:
      'Use chapter-wise PYQs, official NTA CBT simulation, distractor error tagging, and SuperMemo SM-2 spaced repetition to turn practice tests into steady rank gains.',
    directAnswerEn:
      'Scoring higher in JEE Main, JEE Advanced, and NEET depends on systematic error elimination: complete chapter-wise PYQs from the last 10–15 years, take timed NTA-style CBT tests weekly, classify mistakes into conceptual vs distractor traps, and schedule daily SM-2 formula revisions so older chapters stay fresh on exam day.',
    directAnswerHi:
      'JEE aur NEET me score badhane ka sabse reliable tareeka hai systematic error reduction: pichhle 10–15 saal ke chapter-wise PYQs lagayein, har hafte timed CBT mock test dein, apni galtiyan (distractor trap vs concept gap) track karein aur roz SM-2 formula revision karein.',
    publishedAt: '2026-11-11',
    updatedAt: '2026-11-11',
    readingMinutes: 6,
    relatedCourseSlug: 'jee-neet-pyqs',
    ctaLabelEn: 'Launch Tests A+ CBT Practice',
    ctaRoute: '/courses/jee-neet-pyqs',
    sections: [
      {
        h2Question: 'How many years of PYQs should a JEE or NEET aspirant solve?',
        h2QuestionHi:
          'JEE ya NEET ke liye kitne saal ke Previous Year Questions solve karne chahiye?',
        bodyEn:
          'Prioritize the latest 7 years of NTA papers thoroughly with timed discipline, then reinforce core high-weightage chapters using curated questions going back to 2010.',
        bodyHi:
          'Sabse pehle pichhle 7 saal ke NTA shift papers strict timing ke saath solve karein, phir high-weightage chapters ke liye 2010 tak ke core PYQs cover karein.',
      },
      {
        h2Question: 'Why does analyzing wrong answers matter more than taking another mock test?',
        h2QuestionHi:
          'Naya test dene se zyada pichhle test ki galti analyze karna kyu zaroori hai?',
        bodyEn:
          'Without reviewing distractors and calculation slips after a test, students repeat the exact same pacing and option-trap errors across every subsequent exam.',
        bodyHi:
          'Bina error analysis ke agla test dene se wahi calculation slips aur confusing options bar-bar marks katwate rehte hain.',
      },
    ],
    faqs: [
      {
        question: 'Does Tests A+ support offline mock practice?',
        answer:
          'Yes, LearningHub PWA lets you review saved notes and synced mocks even on weak connections.',
      },
    ],
  },
  {
    slug: 'how-to-start-learning-ai-and-dsa-together',
    category: 'AI & DSA',
    seoTitle: 'Balancing AI Basics & DSA Practice Roadmap for Students | LearningHub',
    h1Heading: 'How to Start Learning AI and DSA Together in 2026',
    h1HeadingHi: '2026 Me AI Workflows Aur DSA Practice Saath Kaise Balance Karein?',
    metaDescription:
      'Practical weekly schedule combining Data Structures & Algorithms (DSA) problem solving with Python AI engineering workflows for college students and developers.',
    directAnswerEn:
      'Balance AI and DSA cleanly by splitting your week into two focused rhythms: solve 1–2 core DSA problems daily for algorithmic interviews on Monday through Friday (45 minutes), and dedicate evenings or weekends to building applied Python LLM + RAG mini projects.',
    directAnswerHi:
      'AI aur DSA dono saath manage karne ke liye week split karein: Mon–Fri roz 45 minute 1–2 core DSA patterns practice karein, aur evening/weekends me Python AI APIs aur RAG projects banayein.',
    publishedAt: '2026-11-11',
    updatedAt: '2026-11-11',
    readingMinutes: 5,
    relatedCourseSlug: 'ai',
    ctaLabelEn: 'Explore AI Basics Track',
    ctaRoute: '/courses/ai',
    sections: [
      {
        h2Question: 'Why do AI engineers still get asked DSA in interviews?',
        h2QuestionHi: 'AI roles ke interviews me bhi DSA kyu poocha jata hai?',
        bodyEn:
          'Product companies evaluate clean code complexity, hash maps, trees, graphs, and sliding windows alongside API design because production AI services require fast low-latency systems.',
        bodyHi:
          'Companies production AI systems ke liye clean code quality, complexity optimization aur arrays/graphs/maps par strong grip check karti hain.',
      },
    ],
    faqs: [
      {
        question: 'Should I finish 500 LeetCode problems before touching AI?',
        answer:
          'No. Master ~75 core Blind-75 patterns while building practical AI projects in parallel.',
      },
    ],
  },
  {
    slug: 'how-to-learn-web-development-for-free',
    category: 'Python & Coding',
    seoTitle: 'Learn Web Development for Free Step by Step (2026 Plan) | LearningHub',
    h1Heading: 'How to Learn Full-Stack Web Development from Scratch',
    h1HeadingHi: 'Free Me Full-Stack Web Development Bilkul Shuru Se Kaise Seekhein?',
    metaDescription:
      'Zero-cost web development learning roadmap: HTML5 semantics, responsive Tailwind CSS, JavaScript DOM, React components, and SEO best practices.',
    directAnswerEn:
      'You can learn full-stack web development for free using open browser tools, structured curriculum checklists, and real project builds: spend Month 1 mastering HTML5, CSS Flexbox/Grid, and responsive design; Month 2 building JavaScript interactive apps; and Month 3 learning React, TypeScript, and backend REST APIs.',
    directAnswerHi:
      'Free resources aur structured checklists se aap Web Development bilkul zero cost me seekh sakte hain: Month 1 me HTML5 + CSS Flexbox/Grid, Month 2 me JavaScript interactive apps, aur Month 3 me React, TypeScript + backend APIs cover karein.',
    publishedAt: '2026-11-11',
    updatedAt: '2026-11-11',
    readingMinutes: 5,
    relatedCourseSlug: 'web-development',
    ctaLabelEn: 'View Web Development Course',
    ctaRoute: '/courses/web-development',
    sections: [
      {
        h2Question: 'What 3 portfolio projects prove your web development skills?',
        h2QuestionHi: 'Kaunse 3 projects aapki web development skills prove karte hain?',
        bodyEn:
          'Build (1) an SEO-optimized multi-page service/portfolio website with dark mode, (2) an interactive API dashboard with search/filters, and (3) a full-stack auth/database CRUD app.',
        bodyHi:
          '1) Clean SEO-ready multi-page website, 2) Search & filter wali interactive API app, aur 3) Auth + Database ke saath full-stack project banayein.',
      },
    ],
    faqs: [
      {
        question: 'Is paid coaching mandatory to learn React or Web Development?',
        answer:
          'No. Consistent hands-on projects and feedback matter far more than expensive bootcamps.',
      },
    ],
  },
]
