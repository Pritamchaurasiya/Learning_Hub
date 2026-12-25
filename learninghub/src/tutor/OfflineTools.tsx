import { availableInstall, installApp, watchInstall } from '../utils/appInstall'
import { useState, useSyncExternalStore } from 'react'
import { Download, FileText } from 'lucide-react'
import { studyBook, downloadFile } from './offline'
import { exported, topics, type Thread } from './study'

export default function OfflineTools({ thread }: { thread: Thread }) {
  const [include, setInclude] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const offer = useSyncExternalStore(watchInstall, availableInstall)
  const installed = accepted || window.matchMedia('(display-mode: standalone)').matches
  return (
    <div className="tutor-settings">
      <h3>Take your lessons with you</h3>
      <p>
        Save {topics.length} English lessons, examples and {topics.length * 3} practice questions as
        one HTML file. Open it in any browser, even without a connection.
      </p>
      {!!thread.turns.length && (
        <label>
          <FileText />
          <span>
            Include this session
            <small>This can include private notes and AI answers. Keep the file private.</small>
          </span>
          <input
            type="checkbox"
            aria-label="Include this session"
            checked={include}
            onChange={e => setInclude(e.target.checked)}
          />
        </label>
      )}
      <button
        className="primary"
        onClick={() => downloadFile(studyBook(include ? thread : undefined), true)}
      >
        <Download /> Download study book
      </button>
      {!!thread.turns.length && (
        <button onClick={() => downloadFile(exported(thread), false)}>
          <FileText /> Export session as Markdown
        </button>
      )}
      <h3>{installed ? 'LearningHub is installed' : 'Install LearningHub'}</h3>
      {!installed && offer && (
        <button className="primary" onClick={() => void installApp().then(setAccepted)}>
          <Download /> Install this app
        </button>
      )}
      {!installed && (
        <p>
          In Chrome or Edge, open the browser menu and choose Install app or Add to Home screen. In
          Safari, use Share → Add to Home Screen.
        </p>
      )}
      <p>
        Open AI Tutor once online before leaving. Local lessons, quizzes, the graph lab and
        on-device review work offline. Live AI, sync and new searches need a connection.
      </p>
    </div>
  )
}
