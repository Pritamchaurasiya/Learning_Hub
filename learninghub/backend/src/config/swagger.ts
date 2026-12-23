import swaggerJSDoc from 'swagger-jsdoc'
import { config } from '../utils/env'

// Load the comprehensive manual OpenAPI spec
import * as fs from 'fs'
import * as path from 'path'

const specCandidates = [
  path.resolve(__dirname, '../../../docs/OPENAPI_SPEC.json'), // ts-node / src/config
  path.resolve(__dirname, '../../../../docs/OPENAPI_SPEC.json'), // compiled dist/src/config
  path.resolve(__dirname, '../../docs/OPENAPI_SPEC.json'), // flat packaged build
]
const manualSpecPath = specCandidates.find(candidate => fs.existsSync(candidate))
let manualSpec: any = {}
try {
  if (manualSpecPath) {
    manualSpec = JSON.parse(fs.readFileSync(manualSpecPath, 'utf-8'))
  }
} catch (e) {
  console.warn('[Swagger] Could not load manual spec, using defaults:', e)
}

const autoOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'LearningHub Core Engine API',
      version: '1.0.0',
      description: 'API documentation for the LearningHub backend engine.',
      contact: {
        name: 'LearningHub Support',
        url: 'https://learninghub-385.pages.dev',
        email: 'support@learninghub.app',
      },
    },
    servers: [
      {
        url: `http://localhost:${config.port}/api/v1`,
        description: 'Local development server',
      },
      {
        url: 'https://learninghub-express-production.onrender.com/api/v1',
        description: 'Production server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [
      {
        bearerAuth: [],
      },
    ],
  },
  apis: ['./src/routes/v1/*.ts', './src/controllers/*.ts'],
}

// Generate auto spec from JSDoc (will be empty without annotations)
const autoSpec = swaggerJSDoc(autoOptions) as any

// Merge manual spec over auto spec (manual takes precedence)
const mergedSpec: any = {
  ...autoSpec,
  ...manualSpec,
  paths: { ...(autoSpec.paths || {}), ...(manualSpec.paths || {}) },
  components: {
    ...(autoSpec.components || {}),
    ...(manualSpec.components || {}),
    schemas: { ...(autoSpec.components?.schemas || {}), ...(manualSpec.components?.schemas || {}) },
    securitySchemes: {
      ...(autoSpec.components?.securitySchemes || {}),
      ...(manualSpec.components?.securitySchemes || {}),
    },
  },
  tags: [...(autoSpec.tags || []), ...(manualSpec.tags || [])].filter(
    (t: any, i: number, arr: any[]) => arr.findIndex(x => x.name === t.name) === i
  ),
}

export const swaggerSpec = mergedSpec
