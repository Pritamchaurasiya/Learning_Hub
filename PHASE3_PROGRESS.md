# Phase 3: PERFORMANCE & ARCHITECTURE - In Progress

**Date:** November 2026  
**Status:** ACTIVE

---

## P-1: Bundle Size Optimization ✅ COMPLETED
**Changes Made:**
- Merged `editor-grammars` + `editor-core` into single `editor` chunk
- Enabled `vite-plugin-compression2` for brotli + gzip pre-compression
- Excluded heavy libs (`framer-motion`, `recharts`, `katex`, `codemirror`) from pre-bundling
- Added `cssCodeSplit: true` and `reportCompressedSize: true`
- Optimized manual chunks ordering (core libs first)

**Target:** <120KB gzipped initial (verification needed with `ANALYZE=true npm run build`)

---

## P-2: Request Timeout in fetchApi ✅ ALREADY IMPLEMENTED
**Location:** `learninghub/src/utils/api.ts`
- 30s per-attempt timeout via `AbortController` in `executeWithTimeout`
- Timeout applies to both initial request AND 401-refresh retry
- Caller signal chaining prevents bypass

---

## P-3: Zustand Store Hydration Flash ✅ COMPLETED
**Location:** `learninghub/src/main.tsx`
- Created `HydrationGate` component using `onRehydrateStorage` callback
- Wraps `CountryProvider` and `App` to prevent flash

---

## P-4: Header Unnecessary Re-renders ✅ COMPLETED
**Location:** `learninghub/src/components/Header.tsx` - Already optimized with `useShallow`
**Location:** `learninghub/src/App.tsx` - Updated to use `useShallow` for auth, theme, fetchMe, logout, addToast
**Location:** `learninghub/src/App.tsx` - Updated ProtectedLayout and PublicRoute to use `useShallow`

---

## P-5: Database Query N+1 Patterns 🔄 IN PROGRESS
**Location:** Django views across all apps
- **Fix:** Audit all `prefetch_related`/`select_related` usage
- Add `django-query-profiler` in dev