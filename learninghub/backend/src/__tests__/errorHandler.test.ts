import { Request, Response, NextFunction } from 'express'
import multer from 'multer'
import { errorHandler, ErrorCode } from '../middleware/errorHandler'
import { sentryCaptureException } from '../utils/sentry'

jest.mock('../utils/sentry', () => ({
  sentryCaptureException: jest.fn(),
}))

jest.mock('../utils/logger', () => {
  const mockLogger = {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
    audit: jest.fn(),
  }
  return { ...mockLogger, default: mockLogger }
})

const captureMock = sentryCaptureException as jest.Mock

function invokeErrorHandler(err: Error) {
  const json = jest.fn()
  const status = jest.fn().mockReturnValue({ json })
  const res = { status, json } as unknown as Response
  const req = {
    requestId: 'req-upload-1',
    method: 'POST',
    originalUrl: '/api/v1/media/avatar',
  } as unknown as Request
  errorHandler(err, req, res, jest.fn() as NextFunction)
  return { status, json }
}

describe('errorHandler upload error mappings', () => {
  beforeEach(() => jest.clearAllMocks())

  it('maps MulterError LIMIT_FILE_SIZE to 413 PAYLOAD_TOO_LARGE without calling Sentry', () => {
    const err = new multer.MulterError('LIMIT_FILE_SIZE', 'file')
    const { status, json } = invokeErrorHandler(err)

    expect(status).toHaveBeenCalledWith(413)
    expect(json).toHaveBeenCalledWith({
      status: 'error',
      code: ErrorCode.PAYLOAD_TOO_LARGE,
      message: 'File size exceeds the allowed limit',
      requestId: 'req-upload-1',
    })
    expect(captureMock).not.toHaveBeenCalled()
  })

  it('maps other MulterError codes to 400 VALIDATION_ERROR without calling Sentry', () => {
    const err = new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'other')
    const { status, json } = invokeErrorHandler(err)

    expect(status).toHaveBeenCalledWith(400)
    expect(json).toHaveBeenCalledWith({
      status: 'error',
      code: ErrorCode.VALIDATION_ERROR,
      message: err.message,
      requestId: 'req-upload-1',
    })
    expect(captureMock).not.toHaveBeenCalled()
  })

  it('maps legacy "Invalid file type" errors to 415 UNSUPPORTED_MEDIA_TYPE without calling Sentry', () => {
    const err = new Error('Invalid file type. Allowed types: image/png')
    const { status, json } = invokeErrorHandler(err)

    expect(status).toHaveBeenCalledWith(415)
    expect(json).toHaveBeenCalledWith({
      status: 'error',
      code: ErrorCode.UNSUPPORTED_MEDIA_TYPE,
      message: 'Invalid file type. Allowed types: image/png',
      requestId: 'req-upload-1',
    })
    expect(captureMock).not.toHaveBeenCalled()
  })
})
