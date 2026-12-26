import { usesStudio, explainSelection, studySummary, type TutorLanguage } from './ebookTutor'
import { fetchApi } from '../utils/api'
import type { EbookMetadata, EbookChapter, EbookHighlight, HighlightColor } from '../types/ebook'

export const DEMO_EBOOKS: EbookMetadata[] = [
  {
    id: 'ebook-dsa-handbook',
    title: 'Data Structures & Algorithms: The Interactive Handbook',
    slug: 'dsa-interactive-handbook',
    author: 'Dr. Sarah Chen & Alex Rivera',
    coverUrl:
      'https://images.unsplash.com/photo-1516116211227-bbc13c73395b?w=600&auto=format&fit=crop&q=80',
    description:
      'A visual and mathematical guide to mastering algorithms, asymptotic notation, graphs, dynamic programming, and complexity theory.',
    category: 'Computer Science',
    difficulty: 'Intermediate',
    totalChapters: 6,
    estimatedReadingTimeMins: 180,
    rating: 4.9,
    reviewCount: 342,
    fileSizeBytes: 4.8 * 1024 * 1024,
    tags: ['Algorithms', 'Data Structures', 'Big-O', 'Dynamic Programming'],
    publishedAt: '2026-01-15',
  },
  {
    id: 'ebook-system-design-primer',
    title: 'Distributed Systems & Microservices Architecture',
    slug: 'system-design-architecture-primer',
    author: 'Marcus Vance & Elena Rostova',
    coverUrl:
      'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=600&auto=format&fit=crop&q=80',
    description:
      'High-scale architecture design patterns, distributed consensus (Raft/Paxos), caching hierarchies, and event-driven pipelines.',
    category: 'Cloud Computing',
    difficulty: 'Advanced',
    totalChapters: 8,
    estimatedReadingTimeMins: 240,
    rating: 4.95,
    reviewCount: 512,
    fileSizeBytes: 6.2 * 1024 * 1024,
    tags: ['System Design', 'Kafka', 'Redis', 'Microservices', 'Distributed Systems'],
    publishedAt: '2026-02-01',
  },
  {
    id: 'ebook-ml-foundations',
    title: 'Foundations of Deep Learning & Neural Network Mathematics',
    slug: 'ml-deep-learning-foundations',
    author: 'Dr. Priya Patel & Andrew Ng Lab',
    coverUrl:
      'https://images.unsplash.com/photo-1620712943543-bcc4688e7485?w=600&auto=format&fit=crop&q=80',
    description:
      'Linear algebra, multivariable calculus, backpropagation derivations, transformers, attention mechanisms, and loss manifolds.',
    category: 'Data Science',
    difficulty: 'Advanced',
    totalChapters: 7,
    estimatedReadingTimeMins: 210,
    rating: 4.88,
    reviewCount: 289,
    fileSizeBytes: 5.5 * 1024 * 1024,
    tags: ['Machine Learning', 'Mathematics', 'Transformers', 'Backprop'],
    publishedAt: '2026-02-10',
  },
]

export const DEMO_CHAPTERS: Record<string, EbookChapter[]> = {
  'ebook-dsa-handbook': [
    {
      id: 'ch-dsa-1',
      ebookId: 'ebook-dsa-handbook',
      title: '1. Asymptotic Analysis & Master Theorem Foundations',
      order: 1,
      estimatedReadTimeMins: 15,
      summary:
        'This chapter establishes formal bounds for runtime and memory complexity. We dissect Big-O, Big-Omega, Big-Theta, and master the Master Theorem for divide-and-conquer recurrence relations.',
      keyTakeaways: [
        'Big-O describes an asymptotic upper bound that need not be tight.',
        'Master Theorem solves recurrences of the form T(n) = aT(n/b) + f(n).',
        'Amortized analysis accounts for rare expensive operations distributed over many fast ones (e.g. dynamic array resizing).',
      ],
      glossary: [
        {
          id: 'g-1',
          term: 'Big-O Notation',
          definition:
            'A mathematical notation describing the limiting behavior of a function when the argument tends towards infinity.',
        },
        {
          id: 'g-2',
          term: 'Recurrence Relation',
          definition:
            'An equation that defines a sequence based on a rule to find the subsequent term from previous terms.',
        },
      ],
      contentMarkdown: `# Chapter 1: Asymptotic Analysis & Recurrences

## 1.1 The Mathematical Necessity of Asymptotic Bounds
In modern software engineering, evaluating algorithmic performance solely by wall-clock time is inherently flawed. Hardware architectures, CPU cache hierarchies, operating system scheduler context-switches, and memory bus bandwidth introduce non-deterministic variance.

**Asymptotic analysis** abstracts machine-dependent constants to quantify how resource requirements scale relative to input size $n$.

### 1.1.1 The Formal Definitions
- **Big-O ($O$)**: Upper Bound. $f(n) = O(g(n))$ if there exist positive constants $c$ and $n_0$ such that $0 \le f(n) \le c \cdot g(n)$ for all $n \ge n_0$.
- **Big-Omega ($\Omega$)**: Lower Bound. $f(n) = \Omega(g(n))$ if $0 \le c \cdot g(n) \le f(n)$ for all $n \ge n_0$.
- **Big-Theta ($\Theta$)**: Exact Asymptotic Bound. $f(n) = \Theta(g(n))$ if and only if $f(n) = O(g(n))$ and $f(n) = \Omega(g(n))$.

---

## 1.2 The Master Theorem
For recurrence relations characterizing divide-and-conquer algorithms of the form:

$$T(n) = a \\cdot T(n / b) + f(n)$$

where $a \\ge 1$, $b > 1$, and $f(n)$ is an asymptotically positive function:

1. **Case 1 (Leaf-heavy)**: If $f(n) = O(n^{\\log_b a - \\epsilon})$ for some constant $\\epsilon > 0$, then $T(n) = \\Theta(n^{\\log_b a})$.
2. **Case 2 (Balanced)**: If $f(n) = \\Theta(n^{\\log_b a} \\log^k n)$ for $k \\ge 0$, then $T(n) = \\Theta(n^{\\log_b a} \\log^{k+1} n)$.
3. **Case 3 (Root-heavy)**: If $f(n) = \\Omega(n^{\\log_b a + \\epsilon})$ for some constant $\\epsilon > 0$, and if $a \\cdot f(n/b) \\le c \\cdot f(n)$ for some constant $c < 1$ and all sufficiently large $n$, then $T(n) = \\Theta(f(n))$.

---

## 1.3 Amortized Complexity: The Dynamic Array Case Study
When an array of capacity $C$ reaches its threshold, allocating a new memory buffer of size $2C$ and copying $n$ elements requires $O(n)$ time. However, because doubling occurs only every $n$ insertions:

$$\\text{Amortized Cost per Insertion} = \\frac{n \\times O(1) + \\sum_{i=1}^{\\log_2 n} 2^i}{n} = \\frac{O(n) + O(2n)}{n} = O(1)$$

Thus, the aggregate cost per operation remains constant in the long run.`,
    },
    {
      id: 'ch-dsa-2',
      ebookId: 'ebook-dsa-handbook',
      title: '2. Priority Queues, Binary Heaps & Fibonacci Heaps',
      order: 2,
      estimatedReadTimeMins: 20,
      summary:
        'A comprehensive exploration of array-backed binary heaps, d-ary heaps, decrease-key optimizations, and Fibonacci heaps utilized in Dijkstra and Prim algorithms.',
      contentMarkdown: `# Chapter 2: Priority Queues & Advanced Heap Structures

A **Priority Queue** is an abstract data type where each element has an associated key/priority, and elements with higher priority are dequeued before lower-priority elements.

## 2.1 Binary Heap Mechanics
An implicit binary heap is structured as a complete binary tree laid out sequentially in contiguous array memory:
- Parent of node at index $i$: $\\lfloor (i - 1) / 2 \\rfloor$
- Left child: $2i + 1$
- Right child: $2i + 2$

### Sift-Up vs Sift-Down
- **Sift-Up (Insert)**: Places the new key at the array tail and bubbles upward in $O(\\log n)$ time.
- **Sift-Down (Extract-Min)**: Replaces the root with the last element and sinks downward in $O(\\log n)$ time.
- **Linear-Time Build Heap**: By sifting down from index $\\lfloor n / 2 \\rfloor$ down to 0, total operations equal $\\sum_{h=0}^{\\lfloor \\log n \\rfloor} \\frac{n}{2^{h+1}} O(h) = O(n)$.`,
    },
  ],
}

type EbookHighlightRecord = {
  id: string
  chapterId: string
  text: string
  color?: string | null
  startOffset?: number | null
  endOffset?: number | null
  note?: string | null
  createdAt: string | Date
}

const HIGHLIGHT_COLORS: HighlightColor[] = ['yellow', 'green', 'blue', 'coral', 'purple']

function normalizeHighlight(record: EbookHighlightRecord): EbookHighlight {
  const color = HIGHLIGHT_COLORS.includes(record.color as HighlightColor)
    ? (record.color as HighlightColor)
    : 'yellow'
  return {
    id: record.id,
    serverId: record.id,
    chapterId: record.chapterId,
    text: record.text,
    color,
    startOffset: Number.isInteger(record.startOffset) ? (record.startOffset as number) : 0,
    endOffset: Number.isInteger(record.endOffset)
      ? (record.endOffset as number)
      : (record.startOffset ?? 0) + record.text.length,
    note: record.note || undefined,
    createdAt:
      record.createdAt instanceof Date ? record.createdAt.toISOString() : record.createdAt,
  }
}

export const ebookService = {
  async getEbooks(params?: { category?: string; search?: string }): Promise<EbookMetadata[]> {
    try {
      const query = new URLSearchParams()
      if (params?.category && params.category !== 'All') query.set('category', params.category)
      if (params?.search) query.set('search', params.search)
      const res = (await fetchApi(`/ebooks?${query.toString()}`)) as { data: EbookMetadata[] }
      if (res?.data && res.data.length > 0) return res.data
    } catch {}
    // Fallback to rich curated local books
    let list = [...DEMO_EBOOKS]
    if (params?.category && params.category !== 'All') {
      list = list.filter(b => b.category.toLowerCase() === params.category!.toLowerCase())
    }
    if (params?.search) {
      const q = params.search.toLowerCase()
      list = list.filter(
        b => b.title.toLowerCase().includes(q) || b.description.toLowerCase().includes(q)
      )
    }
    return list
  },

  async getEbookById(id: string, signal?: AbortSignal): Promise<EbookMetadata | null> {
    try {
      const res = (await fetchApi(`/ebooks/${encodeURIComponent(id)}`, { signal })) as {
        data: EbookMetadata
      }
      if (res?.data) return res.data
    } catch (error) {
      if (signal?.aborted) throw error
    }
    return DEMO_EBOOKS.find(b => b.id === id) || null
  },

  async getChapters(ebookId: string, signal?: AbortSignal): Promise<EbookChapter[]> {
    try {
      const res = (await fetchApi(`/ebooks/${encodeURIComponent(ebookId)}/chapters`, {
        signal,
      })) as {
        data: EbookChapter[]
      }
      if (Array.isArray(res?.data))
        return res.data.filter(c => c.ebookId === ebookId && typeof c.contentMarkdown === 'string')
    } catch (error) {
      if (signal?.aborted || !Object.prototype.hasOwnProperty.call(DEMO_CHAPTERS, ebookId))
        throw error
    }
    return Object.prototype.hasOwnProperty.call(DEMO_CHAPTERS, ebookId)
      ? DEMO_CHAPTERS[ebookId]
      : []
  },

  async getChapter(ebookId: string, chapterId: string): Promise<EbookChapter | null> {
    const chapters = await this.getChapters(ebookId)
    return chapters.find(c => c.id === chapterId) || null
  },

  async getProgress(id: string, signal: AbortSignal) {
    const { data } = await fetchApi<{
      data: { lastChapterId: string; percentComplete: number } | null
    }>(`/ebooks/${encodeURIComponent(id)}/progress`, { bypassCache: true, signal })
    return data
  },

  async saveProgress(id: string, chapterId: string, progressPercent: number) {
    return fetchApi(`/ebooks/${encodeURIComponent(id)}/progress`, {
      method: 'POST',
      body: JSON.stringify({ chapterId, progressPercent }),
    })
  },

  async getHighlights(ebookId: string, signal?: AbortSignal): Promise<EbookHighlight[]> {
    const response = await fetchApi<{ data: EbookHighlightRecord[] }>(
      `/ebooks/${encodeURIComponent(ebookId)}/highlights`,
      { bypassCache: true, signal }
    )
    if (!Array.isArray(response.data)) throw new Error('Invalid ebook highlights response')
    return response.data.map(normalizeHighlight)
  },

  async saveHighlight(
    ebookId: string,
    highlight: Omit<EbookHighlight, 'id' | 'createdAt' | 'serverId'>
  ): Promise<EbookHighlight> {
    const response = await fetchApi<{ data: EbookHighlightRecord }>(
      `/ebooks/${encodeURIComponent(ebookId)}/highlights`,
      {
        method: 'POST',
        body: JSON.stringify({
          chapterId: highlight.chapterId,
          text: highlight.text,
          color: highlight.color,
          startOffset: highlight.startOffset,
          endOffset: highlight.endOffset,
          note: highlight.note ?? '',
        }),
      }
    )
    if (!response.data?.id) throw new Error('Highlight was not saved')
    return normalizeHighlight(response.data)
  },

  async updateHighlightNote(
    ebookId: string,
    highlightId: string,
    note: string
  ): Promise<EbookHighlight> {
    const response = await fetchApi<{ data: EbookHighlightRecord }>(
      `/ebooks/${encodeURIComponent(ebookId)}/highlights/${encodeURIComponent(highlightId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ note }),
      }
    )
    if (!response.data?.id) throw new Error('Highlight note was not saved')
    return normalizeHighlight(response.data)
  },

  async deleteHighlight(ebookId: string, highlightId: string): Promise<void> {
    await fetchApi(
      `/ebooks/${encodeURIComponent(ebookId)}/highlights/${encodeURIComponent(highlightId)}`,
      { method: 'DELETE' }
    )
  },

  async summarizeChapterAI(
    chapterTitle: string,
    content: string,
    language: TutorLanguage = 'English'
  ) {
    if (usesStudio()) return studySummary(content, language)
    const res = await fetchApi<{
      data: { source: string; summary: string; keyTakeaways: string[] }
    }>('/ai/ebook/summarize-chapter', {
      method: 'POST',
      body: JSON.stringify({ chapterTitle, chapterContent: content.slice(0, 16000) }),
    })
    const data = res.data
    if (
      data?.source !== 'ai' ||
      typeof data.summary !== 'string' ||
      !Array.isArray(data.keyTakeaways) ||
      !data.keyTakeaways.every(v => typeof v === 'string')
    )
      throw new Error('Summary unavailable')
    return data
  },

  async explainParagraphAI(
    paragraph: string,
    context: string,
    language: TutorLanguage = 'English'
  ) {
    if (usesStudio()) return explainSelection(paragraph, language)
    const res = await fetchApi<{ data: { source: string; explanation: string; analogy?: string } }>(
      '/ai/ebook/explain-paragraph',
      {
        method: 'POST',
        body: JSON.stringify({ paragraphText: paragraph, chapterContext: context.slice(0, 10000) }),
      }
    )
    if (res.data?.source !== 'ai' || typeof res.data.explanation !== 'string')
      throw new Error('Explanation unavailable')
    return res.data
  },
}
