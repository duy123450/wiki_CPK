const { submitCommunityRatingSchema } = require('../../../schemas/wiki.schemas')

const validParams = { productionId: '665000000000000000000001' }
const parseRating = (body) =>
  submitCommunityRatingSchema.safeParse({ params: validParams, body })

describe('Community rating request schema', () => {
  it('accepts every integer rating from 1 through 10', () => {
    for (let rating = 1; rating <= 10; rating += 1) {
      expect(parseRating({ rating }).success).toBe(true)
    }
  })

  it.each([
    ['below range', { rating: 0 }],
    ['above range', { rating: 11 }],
    ['decimal', { rating: 7.5 }],
    ['numeric string', { rating: '8' }],
    ['string', { rating: 'high' }],
    ['missing rating', {}],
  ])('rejects %s', (_description, body) => {
    expect(parseRating(body).success).toBe(false)
  })

  it.each([
    ['userId', { rating: 8, userId: '665000000000000000000002' }],
    ['average', { rating: 8, average: 8 }],
    ['count', { rating: 8, count: 1 }],
  ])('rejects client-supplied %s', (_field, body) => {
    expect(parseRating(body).success).toBe(false)
  })

  it('rejects an invalid production ID', () => {
    const result = submitCommunityRatingSchema.safeParse({
      params: { productionId: 'not-an-object-id' },
      body: { rating: 8 },
    })

    expect(result.success).toBe(false)
  })
})
