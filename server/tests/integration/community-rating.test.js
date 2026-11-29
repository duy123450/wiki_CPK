process.env.NODE_ENV = 'test'
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-for-jest'
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-for-jest'
process.env.FRONTEND_URL = 'http://localhost:5173'

const { randomUUID } = require('crypto')
const mongoose = require('mongoose')
const request = require('supertest')
const User = require('../../modules/auth/user.model')
const Movie = require('../../modules/wiki/models/movie.model')
const CommunityRating = require('../../modules/wiki/models/community-rating.model')
const { saveUserCommunityRating } = require('../../modules/wiki/wiki.service')

const BASE = '/api/v1/wiki'

let app
let movie
let user
let accessToken

const createUser = async () => {
  const suffix = randomUUID()
  const createdUser = await User.create({
    username: `user_${suffix.slice(0, 8)}`,
    email: `${suffix}@example.test`,
    googleId: suffix,
  })

  return {
    user: createdUser,
    token: createdUser.createAccessToken(),
  }
}

const authenticatedRequest = (method, path, token = accessToken, ip) => {
  const req = request(app)[method](path).set('Authorization', `Bearer ${token}`)
  if (ip) req.set('X-Forwarded-For', ip)
  return req
}

const withCsrf = (req, token = 'community-rating-csrf-token') =>
  req
    .set('Cookie', `XSRF-TOKEN=${token}`)
    .set('x-xsrf-token', token)
    .set('x-enforce-csrf', 'true')

beforeAll(async () => {
  app = require('../../server')
  await CommunityRating.init()
})

beforeEach(async () => {
  movie = await Movie.create({
    title: 'Chou Kaguya Hime',
    synopsis: 'A story of the moon princess.',
    slug: 'chou-kaguya-hime',
    rating: 9.5,
  })
  const session = await createUser()
  user = session.user
  accessToken = session.token
})

describe('Community rating API', () => {
  describe('GET /movie-info', () => {
    it('returns an empty community aggregate to a guest', async () => {
      const response = await request(app).get(`${BASE}/movie-info`)

      expect(response.status).toBe(200)
      expect(response.body.movie.communityRating).toEqual({
        average: null,
        count: 0,
      })
      expect(response.body.movie.rating).toBe(9.5)
    })

    it('calculates the aggregate from community ratings', async () => {
      const secondUser = await createUser()
      await CommunityRating.create([
        { productionId: movie._id, userId: user._id, rating: 6 },
        { productionId: movie._id, userId: secondUser.user._id, rating: 8 },
      ])

      const response = await request(app).get(`${BASE}/movie-info`)

      expect(response.status).toBe(200)
      expect(response.body.movie.communityRating).toEqual({
        average: 7,
        count: 2,
      })
    })
  })

  describe('GET /movies/:productionId/ratings/me', () => {
    const path = () => `${BASE}/movies/${movie._id}/ratings/me`

    it('rejects guests', async () => {
      const response = await request(app).get(path())

      expect(response.status).toBe(401)
    })

    it('returns null when the user has not rated the production', async () => {
      const response = await authenticatedRequest('get', path())

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ rating: null })
    })

    it('returns the authenticated user rating when present', async () => {
      await CommunityRating.create({
        productionId: movie._id,
        userId: user._id,
        rating: 8,
      })

      const response = await authenticatedRequest('get', path())

      expect(response.status).toBe(200)
      expect(response.body.rating).toMatchObject({
        productionId: movie._id.toString(),
        rating: 8,
      })
      expect(response.body.rating.updatedAt).toBeDefined()
    })

    it('rejects invalid IDs and unknown productions', async () => {
      const invalid = await authenticatedRequest(
        'get',
        `${BASE}/movies/not-an-id/ratings/me`
      )
      const unknown = await authenticatedRequest(
        'get',
        `${BASE}/movies/${new mongoose.Types.ObjectId()}/ratings/me`
      )

      expect(invalid.status).toBe(400)
      expect(unknown.status).toBe(404)
    })

    it('rejects tokens for accounts that no longer exist', async () => {
      await User.findByIdAndDelete(user._id)

      const response = await authenticatedRequest('get', path())

      expect(response.status).toBe(401)
    })
  })

  describe('PUT /movies/:productionId/ratings/me', () => {
    const path = () => `${BASE}/movies/${movie._id}/ratings/me`

    it('rejects guests', async () => {
      const response = await request(app).put(path()).send({ rating: 8 })

      expect(response.status).toBe(401)
    })

    it('creates a rating and updates it without increasing the count', async () => {
      const created = await authenticatedRequest('put', path()).send({
        rating: 8,
      })

      expect(created.status).toBe(200)
      expect(created.body.rating).toMatchObject({
        productionId: movie._id.toString(),
        rating: 8,
      })
      expect(created.body.communityRating).toEqual({ average: 8, count: 1 })

      const updated = await authenticatedRequest('put', path()).send({
        rating: 10,
      })

      expect(updated.status).toBe(200)
      expect(updated.body.rating.rating).toBe(10)
      expect(updated.body.communityRating).toEqual({ average: 10, count: 1 })
      expect(
        await CommunityRating.countDocuments({
          productionId: movie._id,
          userId: user._id,
        })
      ).toBe(1)
    })

    it.each([
      ['missing', {}],
      ['decimal', { rating: 7.5 }],
      ['numeric string', { rating: '8' }],
      ['string', { rating: 'high' }],
      ['below range', { rating: 0 }],
      ['above range', { rating: 11 }],
      ['other user ID', { rating: 8, userId: '665000000000000000000002' }],
      ['average', { rating: 8, average: 8 }],
      ['count', { rating: 8, count: 1 }],
    ])('rejects %s input', async (_description, body) => {
      const response = await authenticatedRequest('put', path()).send(body)

      expect(response.status).toBe(400)
      expect(
        await CommunityRating.countDocuments({
          productionId: movie._id,
          userId: user._id,
        })
      ).toBe(0)
    })

    it('rejects invalid IDs and unknown productions', async () => {
      const invalid = await authenticatedRequest(
        'put',
        `${BASE}/movies/not-an-id/ratings/me`
      ).send({ rating: 8 })
      const unknown = await authenticatedRequest(
        'put',
        `${BASE}/movies/${new mongoose.Types.ObjectId()}/ratings/me`
      ).send({ rating: 8 })

      expect(invalid.status).toBe(400)
      expect(unknown.status).toBe(404)
    })

    it('enforces CSRF on the write route and accepts matching tokens', async () => {
      const missing = await authenticatedRequest('put', path())
        .set('x-enforce-csrf', 'true')
        .send({ rating: 8 })
      const mismatch = await authenticatedRequest('put', path())
        .set('Cookie', 'XSRF-TOKEN=expected')
        .set('x-xsrf-token', 'different')
        .set('x-enforce-csrf', 'true')
        .send({ rating: 8 })
      const valid = await withCsrf(authenticatedRequest('put', path())).send({
        rating: 8,
      })

      expect(missing.status).toBe(403)
      expect(mismatch.status).toBe(403)
      expect(valid.status).toBe(200)
    })

    it('handles a duplicate-key race by updating the winning record', async () => {
      const originalFindOneAndUpdate =
        CommunityRating.findOneAndUpdate.bind(CommunityRating)
      const duplicateError = Object.assign(new Error('Duplicate rating'), {
        code: 11000,
        keyPattern: { productionId: 1, userId: 1 },
      })
      const spy = jest
        .spyOn(CommunityRating, 'findOneAndUpdate')
        .mockImplementation(originalFindOneAndUpdate)

      spy.mockImplementationOnce((filter) => ({
        select: () => ({
          lean: async () => {
            await CommunityRating.create({
              ...filter,
              rating: 7,
            })
            throw duplicateError
          },
        }),
      }))

      try {
        const result = await saveUserCommunityRating(
          movie._id.toString(),
          user._id.toString(),
          9
        )

        expect(result.rating.rating).toBe(9)
        expect(result.communityRating).toEqual({ average: 9, count: 1 })
      } finally {
        spy.mockRestore()
      }

      expect(
        await CommunityRating.countDocuments({
          productionId: movie._id,
          userId: user._id,
        })
      ).toBe(1)
    })

    it('allows concurrent submissions without creating duplicate records', async () => {
      const responses = await Promise.all([
        authenticatedRequest('put', path(), accessToken, '198.51.100.31').send({
          rating: 6,
        }),
        authenticatedRequest('put', path(), accessToken, '198.51.100.32').send({
          rating: 9,
        }),
      ])

      expect(responses.map((response) => response.status)).toEqual([200, 200])
      expect(
        await CommunityRating.countDocuments({
          productionId: movie._id,
          userId: user._id,
        })
      ).toBe(1)
    })

    it('rejects a rating write after the account has been deleted', async () => {
      await User.findByIdAndDelete(user._id)

      const response = await authenticatedRequest('put', path()).send({
        rating: 8,
      })

      expect(response.status).toBe(401)
      expect(await CommunityRating.countDocuments()).toBe(0)
    })

    it('limits rating submissions per account', async () => {
      const responses = []
      for (let index = 0; index < 11; index += 1) {
        responses.push(
          await authenticatedRequest(
            'put',
            path(),
            accessToken,
            `198.51.100.${index + 1}`
          ).send({ rating: 8 })
        )
      }

      expect(
        responses.slice(0, 10).every((response) => response.status === 200)
      ).toBe(true)
      expect(responses[10].status).toBe(429)
    })
  })

  it('limits public aggregate requests per IP, including guest requests', async () => {
    const responses = []
    for (let index = 0; index < 61; index += 1) {
      responses.push(
        await request(app)
          .get(`${BASE}/movie-info`)
          .set('X-Forwarded-For', '198.51.100.90')
      )
    }

    expect(
      responses.slice(0, 60).every((response) => response.status === 200)
    ).toBe(true)
    expect(responses[60].status).toBe(429)
  })

  it('cleans up community ratings when the authenticated account is deleted', async () => {
    await CommunityRating.create({
      productionId: movie._id,
      userId: user._id,
      rating: 8,
    })

    const response = await authenticatedRequest('delete', `${BASE}/auth/me`)

    expect(response.status).toBe(200)
    expect(await CommunityRating.countDocuments({ userId: user._id })).toBe(0)
  })

  it('allows the configured frontend origin and XSRF header in CORS preflight', async () => {
    const response = await request(app)
      .options(`${BASE}/movies/${movie._id}/ratings/me`)
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'PUT')
      .set(
        'Access-Control-Request-Headers',
        'authorization,content-type,x-xsrf-token'
      )

    expect(response.status).toBe(200)
    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173'
    )
    expect(response.headers['access-control-allow-credentials']).toBe('true')
    expect(response.headers['access-control-allow-headers']).toContain(
      'x-xsrf-token'
    )
  })
})
