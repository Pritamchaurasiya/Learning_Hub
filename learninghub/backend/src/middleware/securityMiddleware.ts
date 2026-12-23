import helmet from 'helmet'
import cors from 'cors'
import hpp from 'hpp'
import { Application, NextFunction, Request, Response } from 'express'
import { corsOptions, helmetConfig, PERMISSIONS_POLICY_HEADER } from '../config'

const permissionsPolicyMiddleware = (_req: Request, res: Response, next: NextFunction): void => {
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY_HEADER)
  next()
}

export const configureSecurity = (app: Application) => {
  app.use(helmet(helmetConfig))
  app.use(permissionsPolicyMiddleware)
  app.use(cors(corsOptions))
  app.use(hpp())
  app.disable('x-powered-by')
}
