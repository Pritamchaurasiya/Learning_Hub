// Lazy-loaded CodeMirror dependencies
// This module is only imported when the editor is actually needed

export async function getLanguageExtension(lang: string) {
  switch (lang) {
    case 'python': {
      const { python } = await import('@codemirror/lang-python')
      return python()
    }
    case 'c':
    case 'cpp': {
      const { cpp } = await import('@codemirror/lang-cpp')
      return cpp()
    }
    case 'typescript': {
      const { javascript } = await import('@codemirror/lang-javascript')
      return javascript({ typescript: true })
    }
    case 'javascript':
    default: {
      const { javascript } = await import('@codemirror/lang-javascript')
      return javascript({ jsx: true })
    }
  }
}

export async function getCodeMirrorTheme() {
  const { oneDark } = await import('@codemirror/theme-one-dark')
  return oneDark
}

export async function getEditorView() {
  const { EditorView } = await import('@codemirror/view')
  return EditorView
}

export async function getCodeMirrorBasicSetup() {
  const { basicSetup } = await import('@codemirror/basic-setup')
  return basicSetup
}
