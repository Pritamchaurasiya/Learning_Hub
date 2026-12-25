import type { Request, Response } from 'express'
import { LtiService } from '../../src/services/LtiService'
import { LtiController } from '../../src/controllers/ltiController'

describe('LTI 1.3 security hardening', () => {
  const originalEnv = process.env.NODE_ENV
  const originalAllow = process.env.LTI_ALLOW_UNVERIFIED_LAUNCH

  afterEach(() => {
    LtiService.resetState()
    process.env.NODE_ENV = originalEnv
    if (originalAllow === undefined) delete process.env.LTI_ALLOW_UNVERIFIED_LAUNCH
    else process.env.LTI_ALLOW_UNVERIFIED_LAUNCH = originalAllow
  })

  it('accepts valid signed state + bound nonce once and rejects replay', () => {
    const auth = LtiService.initiateOidcLogin(
      {
        iss: 'https://canvas.stanford.edu',
        login_hint: 'learner_replay',
        target_link_uri: 'https://learninghub.io/lti/launch',
      },
      'https://learninghub.io/api/v1/lti/launch'
    )
    const inst = LtiService.getInstitutionById('inst_stanford_eng')!
    const claims = {
      iss: inst.issuer,
      sub: 'usr-valid-1',
      aud: inst.clientId,
      exp: Math.floor(Date.now() / 1000) + 300,
      iat: Math.floor(Date.now() / 1000),
      nonce: auth.nonce,
      'https://purl.imsglobal.org/spec/lti/claim/message_type': 'LtiResourceLinkRequest' as const,
      'https://purl.imsglobal.org/spec/lti/claim/version': '1.3.0' as const,
      'https://purl.imsglobal.org/spec/lti/claim/deployment_id': inst.deploymentId,
      'https://purl.imsglobal.org/spec/lti/claim/target_link_uri': 'https://learninghub.io/lti/launch',
      'https://purl.imsglobal.org/spec/lti/claim/resource_link': { id: 'r1', title: 'Test' },
      'https://purl.imsglobal.org/spec/lti/claim/roles': [
        'http://purl.imsglobal.org/vocab/lis/v2/membership#Learner',
      ],
    }

    const session = LtiService.handleLtiLaunch(claims, auth.state)
    expect(session.isInstructor).toBe(false)
    expect(() => LtiService.handleLtiLaunch(claims, auth.state)).toThrow(/nonce/i)
  })

  it('signs OIDC state with HMAC-SHA256 and rejects unsigned or tampered state', () => {
    const auth = LtiService.initiateOidcLogin(
      {
        iss: 'https://canvas.stanford.edu',
        login_hint: 'learner_1',
        target_link_uri: 'https://learninghub.io/lti/launch',
      },
      'https://learninghub.io/api/v1/lti/launch'
    )

    expect(auth.state.split('.')).toHaveLength(2)

    const claims = {
      iss: 'https://canvas.stanford.edu',
      sub: 'usr-1',
      aud: 'client_stanford_001',
      exp: Math.floor(Date.now() / 1000) + 300,
      iat: Math.floor(Date.now() / 1000),
      nonce: auth.nonce,
      'https://purl.imsglobal.org/spec/lti/claim/message_type': 'LtiResourceLinkRequest' as const,
      'https://purl.imsglobal.org/spec/lti/claim/version': '1.3.0' as const,
      'https://purl.imsglobal.org/spec/lti/claim/deployment_id': 'dep_1',
      'https://purl.imsglobal.org/spec/lti/claim/target_link_uri': 'https://learninghub.io/lti/launch',
      'https://purl.imsglobal.org/spec/lti/claim/resource_link': { id: 'r1', title: 'Test' },
      'https://purl.imsglobal.org/spec/lti/claim/roles': [
        'http://purl.imsglobal.org/vocab/lis/v2/membership#Learner',
      ],
    }

    // Unsigned payload only
    const unsignedState = auth.state.split('.')[0]
    expect(() => LtiService.handleLtiLaunch(claims, unsignedState)).toThrow(
      /Malformed or unsigned LTI state/
    )

    // Tampered signature
    const tamperedState = `${unsignedState}.invalid_signature`
    expect(() => LtiService.handleLtiLaunch(claims, tamperedState)).toThrow(
      /Invalid LTI state signature/
    )
  })

  it('rejects raw claim objects and unverified JWTs on LtiController.launch', async () => {
    process.env.NODE_ENV = 'production'
    delete process.env.LTI_ALLOW_UNVERIFIED_LAUNCH

    const makeRes = () => {
      const res: Partial<Response> = {}
      res.status = jest.fn().mockReturnValue(res)
      res.json = jest.fn().mockReturnValue(res)
      return res as Response
    }

    const resObj = makeRes()
    await LtiController.launch(
      { body: { id_token: { sub: 'attacker' }, state: 'a.b' } } as Request,
      resObj
    )
    expect(resObj.status).toHaveBeenCalledWith(401)

    const resJwt = makeRes()
    await LtiController.launch(
      { body: { id_token: 'aaa.bbb.ccc', state: 'a.b' } } as Request,
      resJwt
    )
    expect(resJwt.status).toHaveBeenCalledWith(401)
  })

  it('blocks simulateLaunch in production', () => {
    process.env.NODE_ENV = 'production'
    const res: Partial<Response> = {}
    res.status = jest.fn().mockReturnValue(res)
    res.json = jest.fn().mockReturnValue(res)
    LtiController.simulateLaunch({ body: {} } as Request, res as Response)
    expect(res.status).toHaveBeenCalledWith(403)
  })
})
