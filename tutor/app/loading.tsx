export default function Loading() {
  return (
    <main className="frame" role="status" aria-label="Loading practice">
      <div className="mt-8 h-14 rounded-xl bg-slate-200 motion-safe:animate-pulse" />
      <div className="workspace">
        <div className="panel h-[31rem]" />
        <div className="panel h-[38rem]" />
        <div className="panel h-80" />
      </div>
    </main>
  )
}
