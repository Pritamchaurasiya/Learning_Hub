/* eslint-disable security/detect-non-literal-fs-filename */
import fs from 'fs'
import path from 'path'
import { IStorageProvider } from './IStorageProvider'
import { AppError, ErrorCode } from '../../middleware/errorHandler'
import logger from '../../utils/logger'

const ENCODED_TRAVERSAL_PATTERN = /(%2e|%2f|%5c)/i
const URL_SCHEME_OR_DRIVE_PATTERN = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|[\\/])/

export class LocalDiskProvider implements IStorageProvider {
  private readonly basePath: string
  private readonly baseUrl: string

  constructor() {
    this.basePath = path.join(process.cwd(), 'uploads')
    this.baseUrl = (() => {
      const url =
        process.env.BASE_URL ?? (process.env.NODE_ENV === 'test' ? 'http://localhost:5000' : '')
      if (!url) {
        throw new Error('BASE_URL environment variable is required for file storage URL generation')
      }
      return `${url.replace(/\/+$/, '')}/uploads`
    })()

    if (!fs.existsSync(this.basePath)) {
      fs.mkdirSync(this.basePath, { recursive: true })
    }
  }

  private resolveSafePath(key: string): {
    baseDir: string
    resolved: string
    normalizedKey: string
  } {
    if (typeof key !== 'string' || key.length === 0 || key !== key.trim()) {
      throw new AppError('Invalid storage key', 400, ErrorCode.INVALID_INPUT)
    }

    if (key.includes('\0')) {
      throw new AppError('Invalid storage key', 400, ErrorCode.INVALID_INPUT)
    }

    if (URL_SCHEME_OR_DRIVE_PATTERN.test(key)) {
      throw new AppError('Invalid storage key', 400, ErrorCode.INVALID_INPUT)
    }

    if (ENCODED_TRAVERSAL_PATTERN.test(key)) {
      throw new AppError('Invalid storage key', 400, ErrorCode.INVALID_INPUT)
    }

    const slashNormalized = key.replace(/\\/g, '/')
    if (slashNormalized.startsWith('/') || slashNormalized.endsWith('/')) {
      throw new AppError('Invalid storage key', 400, ErrorCode.INVALID_INPUT)
    }

    const segments = slashNormalized.split('/')
    if (segments.some(seg => seg === '..')) {
      throw new AppError('Invalid storage key', 400, ErrorCode.INVALID_INPUT)
    }

    const normalizedKey = path.posix.normalize(slashNormalized)
    if (
      !normalizedKey ||
      normalizedKey === '.' ||
      normalizedKey.startsWith('/') ||
      normalizedKey.split('/').includes('..')
    ) {
      throw new AppError('Invalid storage key', 400, ErrorCode.INVALID_INPUT)
    }

    const baseDir = path.resolve(this.basePath)
    const resolved = path.resolve(baseDir, normalizedKey)
    if (!resolved.startsWith(baseDir + path.sep)) {
      throw new AppError('Invalid storage key', 400, ErrorCode.INVALID_INPUT)
    }

    return { baseDir, resolved, normalizedKey }
  }

  private async assertNoSymlinkEscape(baseDir: string, targetPath: string): Promise<string> {
    await fs.promises.mkdir(baseDir, { recursive: true })
    const realBase = await fs.promises.realpath(baseDir)

    const relative = path.relative(baseDir, targetPath)
    const parts = relative.split(path.sep).filter(Boolean)
    let cursor = baseDir

    for (const part of parts) {
      cursor = path.join(cursor, part)
      let stat: fs.Stats
      try {
        stat = await fs.promises.lstat(cursor)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          break
        }
        throw err
      }
      if (stat.isSymbolicLink()) {
        throw new AppError('Invalid storage path', 403, ErrorCode.FORBIDDEN)
      }
      const realCursor = await fs.promises.realpath(cursor)
      if (realCursor !== realBase && !realCursor.startsWith(realBase + path.sep)) {
        throw new AppError('Invalid storage path', 403, ErrorCode.FORBIDDEN)
      }
    }

    return realBase
  }

  async uploadFile(key: string, body: Buffer, _mimetype: string): Promise<string> {
    const { baseDir, resolved, normalizedKey } = this.resolveSafePath(key)
    const dir = path.dirname(resolved)

    const realBase = await this.assertNoSymlinkEscape(baseDir, dir)
    await fs.promises.mkdir(dir, { recursive: true })

    const realDir = await fs.promises.realpath(dir)
    if (realDir !== realBase && !realDir.startsWith(realBase + path.sep)) {
      throw new AppError('Invalid storage path', 403, ErrorCode.FORBIDDEN)
    }

    try {
      const existingStat = await fs.promises.lstat(resolved)
      if (existingStat.isSymbolicLink() || !existingStat.isFile()) {
        throw new AppError('Invalid storage path', 403, ErrorCode.FORBIDDEN)
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err
      }
    }

    const flags =
      fs.constants.O_WRONLY |
      fs.constants.O_CREAT |
      fs.constants.O_TRUNC |
      (fs.constants.O_NOFOLLOW ?? 0)
    const handle = await fs.promises.open(resolved, flags, 0o644)
    try {
      await handle.writeFile(body)
    } finally {
      await handle.close()
    }

    logger.info(`[LocalDiskProvider] File uploaded successfully to ${resolved}`)

    return `${this.baseUrl}/${normalizedKey}`
  }

  async deleteFile(key: string): Promise<boolean> {
    let baseDir: string
    let resolved: string
    try {
      const safe = this.resolveSafePath(key)
      baseDir = safe.baseDir
      resolved = safe.resolved
    } catch (error) {
      logger.warn('[LocalDiskProvider] Rejected unsafe delete key', {
        reason: error instanceof Error ? error.message : String(error),
      })
      return false
    }

    try {
      try {
        await fs.promises.realpath(baseDir)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          return false
        }
        throw err
      }

      try {
        await this.assertNoSymlinkEscape(baseDir, path.dirname(resolved))
      } catch (error) {
        logger.warn('[LocalDiskProvider] Refusing to delete through symlinked directory', {
          reason: error instanceof Error ? error.message : String(error),
        })
        return false
      }

      let stat: fs.Stats
      try {
        stat = await fs.promises.lstat(resolved)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          return false
        }
        throw err
      }

      if (stat.isSymbolicLink() || !stat.isFile()) {
        logger.warn('[LocalDiskProvider] Refusing to delete symlink or non-file path')
        return false
      }

      const realBase = await fs.promises.realpath(baseDir)
      const realFile = await fs.promises.realpath(resolved)
      if (!realFile.startsWith(realBase + path.sep)) {
        logger.error('[LocalDiskProvider] Refusing to delete path outside storage root')
        return false
      }

      await fs.promises.unlink(realFile)
      logger.info(`[LocalDiskProvider] File deleted successfully: ${realFile}`)
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return false
      }
      logger.error(
        '[LocalDiskProvider] Error deleting file',
        error instanceof Error ? error : new Error(String(error))
      )
      return false
    }
  }

  async getFileUrl(key: string): Promise<string> {
    const { normalizedKey } = this.resolveSafePath(key)
    return `${this.baseUrl}/${normalizedKey}`
  }
}
