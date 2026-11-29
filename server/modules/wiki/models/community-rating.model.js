const mongoose = require('mongoose')

const CommunityRatingSchema = new mongoose.Schema(
  {
    productionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Movie',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
      validate: {
        validator: Number.isInteger,
        message: 'Rating must be an integer',
      },
    },
  },
  { timestamps: true }
)

CommunityRatingSchema.index({ productionId: 1, userId: 1 }, { unique: true })
CommunityRatingSchema.index({ userId: 1 })

module.exports = mongoose.model('CommunityRating', CommunityRatingSchema)
