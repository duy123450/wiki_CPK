const mongoose = require('mongoose')

const CommunityRating = require('../../../modules/wiki/models/community-rating.model')

const ids = () => ({
  productionId: new mongoose.Types.ObjectId(),
  userId: new mongoose.Types.ObjectId(),
})

describe('CommunityRating Model', () => {
  beforeAll(async () => {
    await CommunityRating.init()
  })

  describe('Validations', () => {
    it('accepts every integer rating from 1 through 10', async () => {
      for (let rating = 1; rating <= 10; rating += 1) {
        const document = new CommunityRating({ ...ids(), rating })
        await expect(document.validate()).resolves.toBeUndefined()
      }
    })

    it.each([0, 11, 1.5])(
      'rejects invalid numeric rating %s',
      async (rating) => {
        const document = new CommunityRating({ ...ids(), rating })
        await expect(document.validate()).rejects.toThrow()
      }
    )

    it('requires a rating', async () => {
      const document = new CommunityRating(ids())
      await expect(document.validate()).rejects.toThrow(/rating/i)
    })

    it('references Movie and User and enables timestamps', () => {
      expect(CommunityRating.schema.path('productionId').options.ref).toBe(
        'Movie'
      )
      expect(CommunityRating.schema.path('userId').options.ref).toBe('User')
      expect(CommunityRating.schema.options.timestamps).toBe(true)
    })
  })

  describe('Indexes and uniqueness', () => {
    it('declares a unique compound production and user index', () => {
      const compoundIndex = CommunityRating.schema
        .indexes()
        .find(([fields]) => fields.productionId === 1 && fields.userId === 1)

      expect(compoundIndex).toBeDefined()
      expect(compoundIndex[0]).toEqual({ productionId: 1, userId: 1 })
      expect(compoundIndex[1].unique).toBe(true)
    })

    it('declares a user index for account rating cleanup', () => {
      const userIndex = CommunityRating.schema
        .indexes()
        .find(
          ([fields]) => fields.userId === 1 && Object.keys(fields).length === 1
        )

      expect(userIndex).toBeDefined()
    })

    it('prevents duplicate ratings but allows different users and productions', async () => {
      const productionId = new mongoose.Types.ObjectId()
      const userId = new mongoose.Types.ObjectId()
      const otherUserId = new mongoose.Types.ObjectId()
      const otherProductionId = new mongoose.Types.ObjectId()

      await CommunityRating.create({ productionId, userId, rating: 7 })
      await expect(
        CommunityRating.create({ productionId, userId, rating: 9 })
      ).rejects.toMatchObject({ code: 11000 })

      await expect(
        CommunityRating.create({ productionId, userId: otherUserId, rating: 8 })
      ).resolves.toBeDefined()
      await expect(
        CommunityRating.create({
          productionId: otherProductionId,
          userId,
          rating: 6,
        })
      ).resolves.toBeDefined()
    })
  })

  describe('Timestamps', () => {
    it('sets createdAt and updatedAt', async () => {
      const rating = await CommunityRating.create({ ...ids(), rating: 8 })

      expect(rating.createdAt).toBeInstanceOf(Date)
      expect(rating.updatedAt).toBeInstanceOf(Date)
    })
  })
})
