import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { runSandboxedJsWithResult } from '../../utils/sandboxRunner'
import { wasmSandboxService } from './WasmSandboxService'

vi.mock('../../utils/sandboxRunner', () => ({
  runSandboxedJsWithResult: vi.fn(),
  runSandboxedJs: vi.fn(),
}))

const mockedSandbox = vi.mocked(runSandboxedJsWithResult)

describe('WasmSandboxService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('supports javascript, typescript, and python', () => {
    expect(wasmSandboxService.supportsWasm('javascript')).toBe(true)
    expect(wasmSandboxService.supportsWasm('typescript')).toBe(true)
    expect(wasmSandboxService.supportsWasm('python')).toBe(true)
    expect(wasmSandboxService.supportsWasm('cpp')).toBe(false)
    expect(wasmSandboxService.supportsWasm('java')).toBe(false)
  })

  it('provides correct engine labels', () => {
    expect(wasmSandboxService.getEngineLabel('javascript')).toContain('WASM')
    expect(wasmSandboxService.getEngineLabel('python')).toContain('Pyodide')
    expect(wasmSandboxService.getEngineLabel('rust')).toContain('Cloud')
  })

  it('normalizes outputs properly (arrays, json, booleans)', () => {
    expect(wasmSandboxService.normalizeOutput('[0, 1]')).toBe('[0,1]')
    expect(wasmSandboxService.normalizeOutput('True')).toBe('true')
    expect(wasmSandboxService.normalizeOutput('  hello world  ')).toBe('hello world')
    expect(wasmSandboxService.compareOutputs('[0, 1]', '[0,1]')).toBe(true)
    expect(wasmSandboxService.compareOutputs('true', 'True')).toBe(true)
  })

  it('delegates JavaScript execution to opaque-origin sandboxRunner without calling main-thread Function', async () => {
    const code = `
      function solve(nums, target) {
        const map = new Map();
        for (let i = 0; i < nums.length; i++) {
          const complement = target - nums[i];
          if (map.has(complement)) {
            return [map.get(complement), i];
          }
          map.set(nums[i], i);
        }
        return [];
      }
    `
    const testCases = [
      { input: 'nums = [2,7,11,15], target = 9', output: '[0,1]' },
      { input: 'nums = [3,2,4], target = 6', output: '[1,2]' },
    ]

    mockedSandbox
      .mockResolvedValueOnce({
        logs: [],
        error: null,
        timedOut: false,
        hasResult: true,
        result: [0, 1],
      })
      .mockResolvedValueOnce({
        logs: [],
        error: null,
        timedOut: false,
        hasResult: true,
        result: [1, 2],
      })

    const functionSpy = vi.spyOn(globalThis, 'Function')
    const result = await wasmSandboxService.execute('javascript', code, { testCases })
    expect(functionSpy).not.toHaveBeenCalled()

    expect(mockedSandbox).toHaveBeenCalledTimes(2)
    expect(mockedSandbox.mock.calls[0]?.[0]).toContain('let nums = [2,7,11,15];')
    expect(mockedSandbox.mock.calls[0]?.[0]).toContain('let target = 9;')
    expect(mockedSandbox.mock.calls[0]?.[0]).toContain('return __lh_result__;')
    expect(mockedSandbox.mock.calls[0]?.[1]).toBe(2500)

    expect(result.status).toBe('AC')
    expect(result.overallPassed).toBe(true)
    expect(result.passedTests).toBe(2)
    expect(result.totalTests).toBe(2)
    expect(result.testResults[0]?.status).toBe('AC')
    expect(result.testResults[0]?.passed).toBe(true)
    expect(result.totalExecutionTimeMs).toBeGreaterThanOrEqual(0)
  })

  it('flags Wrong Answer (WA) when sandbox returns different output', async () => {
    const code = 'function solve() { return [99, 99]; }'
    const testCases = [{ input: 'nums = [2,7,11,15], target = 9', output: '[0,1]' }]
    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: null,
      timedOut: false,
      hasResult: true,
      result: [99, 99],
    })

    const result = await wasmSandboxService.execute('javascript', code, { testCases })

    expect(result.status).toBe('WA')
    expect(result.overallPassed).toBe(false)
    expect(result.passedTests).toBe(0)
    expect(result.testResults[0]?.actualOutput).toBe('[99,99]')
  })

  it('maps sandbox runtime errors to RE', async () => {
    const code = 'function solve() { return null.nonExistentMethod(); }'
    const testCases = [{ input: '', output: 'something' }]
    mockedSandbox.mockResolvedValueOnce({
      logs: ['before crash'],
      error: "Cannot read properties of null (reading 'nonExistentMethod')",
      timedOut: false,
      hasResult: false,
    })

    const result = await wasmSandboxService.execute('javascript', code, { testCases })

    expect(result.status).toBe('RE')
    expect(result.overallPassed).toBe(false)
    expect(result.testResults[0]?.error).toContain('nonExistentMethod')
  })

  it('maps sandbox timeouts to TLE even when error message does not contain TLE text', async () => {
    const code = 'while (true) {}'
    const testCases = [{ input: '', output: 'done' }]
    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: 'Execution timed out after 150ms.',
      timedOut: true,
      hasResult: false,
    })

    const result = await wasmSandboxService.execute('javascript', code, {
      testCases,
      timeoutMs: 150,
    })

    expect(result.status).toBe('TLE')
    expect(result.overallPassed).toBe(false)
    expect(result.testResults[0]?.error).toContain('Time Limit Exceeded')
  })

  it('uses last console log when hasResult is false and preserves falsy return values', async () => {
    mockedSandbox.mockResolvedValueOnce({
      logs: ['step 1', '42'],
      error: null,
      timedOut: false,
      hasResult: false,
    })
    const logResult = await wasmSandboxService.execute('javascript', 'console.log(42)', {
      testCases: [{ input: '', output: '42' }],
    })
    expect(logResult.status).toBe('AC')
    expect(logResult.testResults[0]?.actualOutput).toBe('42')

    mockedSandbox.mockResolvedValueOnce({
      logs: ['ignored'],
      error: null,
      timedOut: false,
      hasResult: true,
      result: 0,
    })
    const zeroResult = await wasmSandboxService.execute(
      'javascript',
      'function solve() { return 0; }',
      {
        testCases: [{ input: '', output: '0' }],
      }
    )
    expect(zeroResult.status).toBe('AC')
    expect(zeroResult.testResults[0]?.actualOutput).toBe('0')
  })

  it('reports honest RE error when browser sandbox is unavailable', async () => {
    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: 'Code sandbox is only available in a browser environment.',
      timedOut: false,
      hasResult: false,
    })

    const result = await wasmSandboxService.execute(
      'javascript',
      'function solve() { return 1; }',
      {
        testCases: [{ input: '', output: '1' }],
      }
    )
    expect(result.status).toBe('RE')
    expect(result.overallPassed).toBe(false)
    expect(result.testResults[0]?.error).toContain('browser environment')
  })

  it('never executes untrusted code in a same-origin blob Worker even when Worker exists', async () => {
    let workerAttempted = false
    class FakeWorker {
      constructor() {
        workerAttempted = true
        throw new Error('Should never spawn same-origin Worker')
      }
    }
    vi.stubGlobal('Worker', FakeWorker)
    const originalCreateObjectURL = URL.createObjectURL
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:mock-worker'),
    })

    try {
      mockedSandbox.mockResolvedValueOnce({
        logs: [],
        error: null,
        timedOut: false,
        hasResult: true,
        result: 7,
      })

      const functionSpy = vi.spyOn(globalThis, 'Function')
      const result = await wasmSandboxService.execute(
        'javascript',
        'function solve(a, b) { return a + b; }',
        {
          testCases: [{ input: 'a = 3, b = 4', output: '7' }],
        }
      )

      expect(workerAttempted).toBe(false)
      expect(functionSpy).not.toHaveBeenCalled()
      expect(mockedSandbox).toHaveBeenCalledTimes(1)
      expect(result.status).toBe('AC')
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: originalCreateObjectURL,
      })
    }
  })

  it('avoids var s collision, preserves multiline/quoted args, normalizes null, and ignores spoofed TLE text', async () => {
    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: null,
      timedOut: false,
      hasResult: true,
      result: true,
    })
    await wasmSandboxService.execute('javascript', 'function solve(s) { return s === "()"; }', {
      testCases: [{ input: 's = "()"', output: 'true' }],
    })
    const wrapped = mockedSandbox.mock.calls[0]?.[0] ?? ''
    expect(wrapped).toContain('let s = "()";')
    expect(wrapped).toContain('const __lh_sol__ = new Solution();')
    expect(wrapped).not.toContain('var s = new Solution()')

    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: null,
      timedOut: false,
      hasResult: true,
      result: 9,
    })
    await wasmSandboxService.execute('javascript', 'function solve(a, b) { return a + b; }', {
      testCases: [{ input: 'nums = [1, 2]\ntarget = 9', output: '9' }],
    })
    expect(mockedSandbox.mock.calls[1]?.[0]).toContain('solve(nums, target)')

    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: null,
      timedOut: false,
      hasResult: true,
      result: null,
    })
    const nullRes = await wasmSandboxService.execute(
      'javascript',
      'function solve() { return null; }',
      {
        testCases: [{ input: `t = 'a"b'`, output: 'null' }],
      }
    )
    expect(mockedSandbox.mock.calls[2]?.[0]).toContain('let t = "a\\"b";')
    expect(nullRes.status).toBe('AC')
    expect(nullRes.testResults[0]?.actualOutput).toBe('null')

    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: 'Time Limit Exceeded spoofed',
      timedOut: false,
      hasResult: false,
    })
    const spoofRes = await wasmSandboxService.execute(
      'javascript',
      'throw new Error("Time Limit Exceeded spoofed")',
      { testCases: [{ input: '', output: '1' }] }
    )
    expect(spoofRes.status).toBe('RE')
  })

  it('executes custom testcase input', async () => {
    const code = 'function solve(nums, target) { return nums.length; }'
    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: null,
      timedOut: false,
      hasResult: true,
      result: 5,
    })

    const result = await wasmSandboxService.execute('javascript', code, {
      customInput: 'nums = [1, 2, 3, 4, 5], target = 10',
    })

    expect(mockedSandbox.mock.calls[0]?.[0]).toContain('let nums = [1, 2, 3, 4, 5];')
    expect(result.status).toBe('AC')
    expect(result.testResults[0]?.actualOutput).toBe('5')
  })

  it('handles Python WASM execution correctly', async () => {
    const code = `
class Solution:
    def twoSum(self, nums, target):
        return [0, 1]
    `
    const testCases = [{ input: 'nums = [2,7,11,15], target = 9', output: '[0,1]' }]

    const result = await wasmSandboxService.execute('python', code, { testCases })

    expect(result.status).toBe('AC')
    expect(result.overallPassed).toBe(true)
    expect(result.engine).toContain('Pyodide')
  })

  it('returns UNSUPPORTED for languages requiring cloud compilation', async () => {
    const result = await wasmSandboxService.execute('cpp', '#include <iostream>', {})
    expect(result.status).toBe('UNSUPPORTED')
    expect(result.executionMode).toBe('cloud')
    expect(result.engine).toContain('Cloud')
  })

  it('tolerates inverted arguments execute(code, language)', async () => {
    const code = 'function solve(a, b) { return a + b; }'
    const testCases = [{ input: 'a = 3, b = 4', output: '7' }]
    mockedSandbox.mockResolvedValueOnce({
      logs: [],
      error: null,
      timedOut: false,
      hasResult: true,
      result: 7,
    })

    const result = await wasmSandboxService.execute(code, 'javascript', { testCases })
    expect(result.status).toBe('AC')
    expect(result.passedTests).toBe(1)
  })
})
