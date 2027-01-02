import express from 'express'
import fs from 'fs'
import os from 'os'
import path from 'path'
import request from 'supertest'
import {
  createUpload,
  deleteFile,
  FileType,
  generateFileKey,
  getSafeExtensionForMime,
  verifyFileMagicBytes,
} from '../services/FileUploadService'
import { mediaService } from '../services/MediaService'
import { LocalDiskProvider } from '../services/storage/LocalDiskProvider'
import { storageProvider } from '../services/storage/StorageFactory'
import { errorHandler } from '../middleware/errorHandler'

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const GIF_MAGIC = Buffer.from('GIF89a\x01\x00\x01\x00', 'binary')
const WEBP_MAGIC = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'binary')
const PDF_MAGIC = Buffer.from('%PDF-1.4\n%fake\n', 'ascii')
const OLE2_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00])
function buildMinimalZip(entryNames: string[]): Buffer {
  const localChunks: Buffer[] = []
  const cdChunks: Buffer[] = []
  let offset = 0

  for (const name of entryNames) {
    const nameBuf = Buffer.from(name, 'utf8')
    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    const entryChunk = Buffer.concat([localHeader, nameBuf])
    localChunks.push(entryChunk)

    const cdHeader = Buffer.alloc(46)
    cdHeader.writeUInt32LE(0x02014b50, 0)
    cdHeader.writeUInt16LE(20, 4)
    cdHeader.writeUInt16LE(20, 6)
    cdHeader.writeUInt16LE(nameBuf.length, 28)
    cdHeader.writeUInt32LE(offset, 42)
    cdChunks.push(Buffer.concat([cdHeader, nameBuf]))
    offset += entryChunk.length
  }

  const cdBuf = Buffer.concat(cdChunks)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entryNames.length, 8)
  eocd.writeUInt16LE(entryNames.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)

  return Buffer.concat([...localChunks, cdBuf, eocd])
}

const DOCX_ZIP = buildMinimalZip(['[Content_Types].xml', 'word/document.xml'])
const XLSX_ZIP = buildMinimalZip(['[Content_Types].xml', 'xl/workbook.xml'])
const FAKE_DOCX_POLYGLOT = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from('<script>alert(1)</script>[Content_Types].xmlword/', 'ascii'),
])

describe('Upload middleware, magic-byte validation, key safety, and LocalDiskProvider containment', () => {
  const buildApp = (mw: express.RequestHandler) => {
    const app = express()
    app.post('/upload', mw, (req, res) => {
      const hasBuffer = Boolean(
        req.file && Buffer.isBuffer(req.file.buffer) && req.file.buffer.length > 0
      )
      res.status(hasBuffer ? 200 : 500).json({ hasBuffer, size: req.file?.size ?? 0 })
    })
    app.use(errorHandler)
    return app
  }

  it('populates req.file.buffer via FileUploadService.createUpload(AVATAR)', async () => {
    const res = await request(buildApp(createUpload(FileType.AVATAR).single('file')))
      .post('/upload')
      .attach('file', PNG_MAGIC, { filename: 'avatar.png', contentType: 'image/png' })
    expect(res.status).toBe(200)
    expect(res.body.hasBuffer).toBe(true)
    expect(res.body.size).toBe(PNG_MAGIC.length)
  })

  it('populates req.file.buffer via shared mediaService', async () => {
    const res = await request(buildApp(mediaService.single('file')))
      .post('/upload')
      .attach('file', PNG_MAGIC, { filename: 'photo.png', contentType: 'image/png' })
    expect(res.status).toBe(200)
    expect(res.body.hasBuffer).toBe(true)
  })

  it('rejects disallowed MIME types with 415 UNSUPPORTED_MEDIA_TYPE (never 500)', async () => {
    const res = await request(buildApp(createUpload(FileType.AVATAR).single('file')))
      .post('/upload')
      .attach('file', Buffer.from('console.log(1)'), {
        filename: 'evil.html',
        contentType: 'text/html',
      })
    expect(res.status).toBe(415)
    expect(res.body.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })

  it('rejects spoofed MIME uploads whose bytes do not match claimed MIME type (415)', async () => {
    const htmlPayload = Buffer.from('<html><script>alert(1)</script></html>')
    const avatarRes = await request(buildApp(createUpload(FileType.AVATAR).single('file')))
      .post('/upload')
      .attach('file', htmlPayload, { filename: 'spoof.png', contentType: 'image/png' })
    expect(avatarRes.status).toBe(415)
    expect(avatarRes.body.code).toBe('UNSUPPORTED_MEDIA_TYPE')

    const sharedRes = await request(buildApp(mediaService.single('file')))
      .post('/upload')
      .attach('file', htmlPayload, { filename: 'spoof.pdf', contentType: 'application/pdf' })
    expect(sharedRes.status).toBe(415)
    expect(sharedRes.body.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })

  it('rejects oversized uploads with 413 PAYLOAD_TOO_LARGE', async () => {
    const tooLarge = Buffer.concat([PNG_MAGIC, Buffer.alloc(2 * 1024 * 1024)])
    const res = await request(buildApp(createUpload(FileType.AVATAR).single('file')))
      .post('/upload')
      .attach('file', tooLarge, { filename: 'huge.png', contentType: 'image/png' })
    expect(res.status).toBe(413)
    expect(res.body.code).toBe('PAYLOAD_TOO_LARGE')
  })

  it('verifies magic bytes across all 10 supported MIME types and rejects disguised payloads', () => {
    expect(verifyFileMagicBytes(JPEG_MAGIC, 'image/jpeg')).toBe(true)
    expect(verifyFileMagicBytes(PNG_MAGIC, 'image/png')).toBe(true)
    expect(verifyFileMagicBytes(GIF_MAGIC, 'image/gif')).toBe(true)
    expect(verifyFileMagicBytes(Buffer.from('GIF87a'), 'image/gif')).toBe(true)
    expect(verifyFileMagicBytes(WEBP_MAGIC, 'image/webp')).toBe(true)
    expect(verifyFileMagicBytes(PDF_MAGIC, 'application/pdf')).toBe(true)
    expect(verifyFileMagicBytes(OLE2_MAGIC, 'application/msword')).toBe(true)
    expect(verifyFileMagicBytes(OLE2_MAGIC, 'application/vnd.ms-excel')).toBe(true)
    expect(
      verifyFileMagicBytes(
        DOCX_ZIP,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
    ).toBe(true)
    expect(
      verifyFileMagicBytes(
        XLSX_ZIP,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      )
    ).toBe(true)
    expect(verifyFileMagicBytes(Buffer.from('hello world\r\nline 2\t!'), 'text/plain')).toBe(true)

    // Invalid / spoofed cases
    expect(verifyFileMagicBytes(Buffer.from('not a jpeg'), 'image/jpeg')).toBe(false)
    expect(verifyFileMagicBytes(XLSX_ZIP, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(false)
    expect(verifyFileMagicBytes(DOCX_ZIP, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe(false)
    expect(verifyFileMagicBytes(FAKE_DOCX_POLYGLOT, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(false)
    expect(verifyFileMagicBytes(Buffer.alloc(0), 'text/plain')).toBe(false)
    expect(verifyFileMagicBytes(Buffer.from('ok\x00binary'), 'text/plain')).toBe(false)
    expect(verifyFileMagicBytes(Buffer.from('ok\x7fdel'), 'text/plain')).toBe(false)
    expect(verifyFileMagicBytes(Buffer.from('hello\n<script>alert(1)</script>'), 'text/plain')).toBe(false)
    expect(verifyFileMagicBytes(Buffer.from('\uFEFF   <script>alert(1)</script>'), 'text/plain')).toBe(false)
    expect(verifyFileMagicBytes(Buffer.from('  <!DOCTYPE html><html>'), 'text/plain')).toBe(false)
    expect(verifyFileMagicBytes(Buffer.from('<svg onload=alert(1)>'), 'text/plain')).toBe(false)
    expect(verifyFileMagicBytes(Buffer.from('<?xml version="1.0"?>'), 'text/plain')).toBe(false)

    expect(getSafeExtensionForMime('image/png')).toBe('.png')
    expect(getSafeExtensionForMime('text/html')).toBeNull()
    expect(getSafeExtensionForMime('__proto__')).toBeNull()
  })

  it('derives file keys strictly from allowlisted MIME types or extensions', () => {
    const keyFromMime = generateFileKey(FileType.AVATAR, 'evil.html', 'image/png')
    expect(keyFromMime).toMatch(/^uploads\/avatars\/\d+-[a-f0-9]{32}\.png$/)

    expect(() => generateFileKey(FileType.AVATAR, 'evil.html')).toThrow()
    expect(() => generateFileKey(FileType.DOCUMENT, 'avatar.png', 'image/png')).toThrow()
    expect(() => generateFileKey('toString' as FileType, 'avatar.png')).toThrow()
  })

  it('rejects traversal and unsafe schemes in FileUploadService.deleteFile', async () => {
    const spy = jest.spyOn(storageProvider, 'deleteFile').mockResolvedValue(true)

    expect(await deleteFile('')).toBe(false)
    expect(await deleteFile('../../../etc/passwd')).toBe(false)
    expect(await deleteFile('https://evil.example/uploads/avatars/victim.png')).toBe(false)
    expect(await deleteFile('http://localhost:5000\\uploads\\..\\..\\etc\\passwd')).toBe(false)
    expect(await deleteFile('http://localhost:5000/uploads/%252e%252e/secret.png')).toBe(false)
    expect(await deleteFile('uploads/avatars/%2e%2e/secret.png')).toBe(false)
    expect(await deleteFile('http://localhost:5000/uploads/../../etc/passwd')).toBe(false)
    expect(await deleteFile('file:///etc/passwd')).toBe(false)
    expect(await deleteFile('uploads/avatars/bad\x00.png')).toBe(false)
    expect(spy).not.toHaveBeenCalled()

    expect(await deleteFile('http://localhost:5000/uploads/uploads/avatars/safe.png')).toBe(true)
    expect(spy).toHaveBeenCalledWith('uploads/avatars/safe.png')
    spy.mockRestore()
  })

  describe('LocalDiskProvider path traversal and symlink containment', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-local-disk-test-'))
    const outsideDir = path.join(tempRoot, 'outside')
    const originalCwd = process.cwd()

    beforeAll(() => {
      fs.mkdirSync(outsideDir, { recursive: true })
      process.chdir(tempRoot)
    })

    afterAll(() => {
      process.chdir(originalCwd)
      fs.rmSync(tempRoot, { recursive: true, force: true })
    })

    it('blocks traversal keys, symlink directory writes, and symlink deletes', async () => {
      const provider = new LocalDiskProvider()
      const outsideFile = path.join(outsideDir, 'keep.txt')
      fs.writeFileSync(outsideFile, 'must-stay')

      await expect(provider.uploadFile('../evil.txt', Buffer.from('bad'), 'text/plain')).rejects.toThrow()
      await expect(
        provider.uploadFile('avatars/%2e%2e/evil.txt', Buffer.from('bad'), 'text/plain')
      ).rejects.toThrow()
      await expect(
        provider.uploadFile('https://evil.com/evil.txt', Buffer.from('bad'), 'text/plain')
      ).rejects.toThrow()
      await expect(provider.getFileUrl('../../etc/passwd')).rejects.toThrow()

      const uploadsDir = path.join(tempRoot, 'uploads')
      fs.symlinkSync(outsideDir, path.join(uploadsDir, 'escape-dir'))
      await expect(
        provider.uploadFile('escape-dir/nested/pwn.txt', Buffer.from('bad'), 'text/plain')
      ).rejects.toThrow()
      expect(fs.existsSync(path.join(outsideDir, 'nested'))).toBe(false)

      fs.symlinkSync(outsideFile, path.join(uploadsDir, 'escape-file.txt'))
      await expect(
        provider.uploadFile('escape-file.txt', Buffer.from('overwrite'), 'text/plain')
      ).rejects.toThrow()
      expect(fs.readFileSync(outsideFile, 'utf8')).toBe('must-stay')

      expect(await provider.deleteFile('../../etc/passwd')).toBe(false)
      expect(await provider.deleteFile('escape-file.txt')).toBe(false)
      expect(await provider.deleteFile('escape-dir/keep.txt')).toBe(false)
      expect(fs.existsSync(outsideFile)).toBe(true)

      const url = await provider.uploadFile('avatars/ok.txt', Buffer.from('hello'), 'text/plain')
      expect(url).toContain('/uploads/avatars/ok.txt')
      expect(await provider.deleteFile('avatars/ok.txt')).toBe(true)
    })
  })
})
