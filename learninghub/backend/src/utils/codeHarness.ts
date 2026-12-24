/**
 * Multi-Language Test Harness Generator for Algorithmic Coding Arena
 *
 * Wraps user-submitted function code with execution and serialization logic
 * for JavaScript/Node, Python, C++, and Java.
 */

export interface HarnessOptions {
  code: string
  language: string
  functionName?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  input: any
}

export class CodeHarness {
  /**
   * Detects the main function name in user code if not explicitly provided.
   */
  public static detectFunctionName(code: string, language: string): string | null {
    const lang = language.toLowerCase()

    if (
      lang === 'javascript' ||
      lang === 'js' ||
      lang === 'node' ||
      lang === 'typescript' ||
      lang === 'ts'
    ) {
      // function twoSum(...)
      const fnMatch = code.match(/function\s+([a-zA-Z0-9_$]+)\s*\(/)
      if (fnMatch && fnMatch[1]) return fnMatch[1]

      // const twoSum = (...) => or const twoSum = function(...)
      const varMatch = code.match(
        /(?:const|let|var)\s+([a-zA-Z0-9_$]+)\s*=\s*(?:function|\([^)]*\)\s*=>)/
      )
      if (varMatch && varMatch[1]) return varMatch[1]
    }

    if (lang === 'python' || lang === 'python3' || lang === 'py') {
      // def two_sum(...) or def twoSum(...)
      const pyMatch = code.match(/def\s+([a-zA-Z0-9_]+)\s*\(/)
      if (pyMatch && pyMatch[1] && pyMatch[1] !== '__init__') return pyMatch[1]
    }

    return null
  }

  /**
   * Normalizes test case input into an argument array for function invocation.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public static extractArguments(input: any): any[] {
    if (input === null || input === undefined) {
      return []
    }

    if (Array.isArray(input)) {
      return input
    }

    if (typeof input === 'object') {
      // If input is an object like { nums: [2, 7, 11, 15], target: 9 }, extract values in order
      return Object.values(input)
    }

    return [input]
  }

  /**
   * Builds an executable source code string containing user code and the harness.
   */
  public static buildHarness(options: HarnessOptions): { wrappedCode: string; stdin: string } {
    const { code, language, input } = options
    const lang = language.toLowerCase()
    const detectedFn = options.functionName || this.detectFunctionName(code, lang)
    const args = this.extractArguments(input)

    // JavaScript / Node / TypeScript
    if (
      lang === 'javascript' ||
      lang === 'js' ||
      lang === 'node' ||
      lang === 'typescript' ||
      lang === 'ts'
    ) {
      if (detectedFn) {
        const wrappedCode = `${code}

// Antigravity Algorithmic Execution Harness
;(function() {
  try {
    const __fn = typeof ${detectedFn} === 'function' ? ${detectedFn} : (typeof globalThis !== 'undefined' ? globalThis['${detectedFn}'] : null);
    if (typeof __fn !== 'function') {
      console.error("Function '${detectedFn}' not found or is not callable.");
      return;
    }
    const __args = ${JSON.stringify(args)};
    const __result = __fn(...__args);
    if (__result !== undefined) {
      console.log(JSON.stringify(__result));
    }
  } catch (__err) {
    console.error(__err && __err.message ? __err.message : String(__err));
  }
})();`
        return { wrappedCode, stdin: '' }
      }
    }

    // Python
    if (lang === 'python' || lang === 'python3' || lang === 'py') {
      if (detectedFn) {
        const wrappedCode = `${code}

# Antigravity Algorithmic Execution Harness
import json
import sys

try:
    __fn = globals().get('${detectedFn}')
    if not callable(__fn):
        sys.stderr.write("Function '${detectedFn}' not found or is not callable.\\n")
    else:
        __args = ${JSON.stringify(args)}
        __result = __fn(*__args)
        if __result is not None:
            print(json.dumps(__result))
except Exception as __err:
    sys.stderr.write(str(__err) + "\\n")
`
        return { wrappedCode, stdin: '' }
      }
    }

    // Default / Stdin-based Competitive Programming
    let stdin = ''
    if (typeof input === 'string') {
      stdin = input
    } else if (typeof input === 'object' && input !== null) {
      stdin = JSON.stringify(input)
    } else if (input !== undefined && input !== null) {
      stdin = String(input)
    }

    return { wrappedCode: code, stdin }
  }
}
