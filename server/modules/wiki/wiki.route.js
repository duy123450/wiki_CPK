const express = require('express')
const router = express.Router()
const {
  getSidebar,
  getMovieInfo,
  getPageBySlug,
  getUserCommunityRating,
  submitCommunityRating,
} = require('./wiki.controller')
const { leakyBucketLimiter } = require('../../middleware/leakyBucket')
const authenticateUser = require('../../middleware/authentication')
const validateRequest = require('../../middleware/validateRequest')
const {
  communityRatingParamsSchema,
  submitCommunityRatingSchema,
} = require('../../schemas/wiki.schemas')
const {
  ratingIpLimiter,
  ratingAccountLimiter,
} = require('../../middleware/rating-rate-limiters')
const redisClient = require('../../config/redis')

const wikiSearchLimiter = leakyBucketLimiter(redisClient, { capacity: 50, leakRate: 10 })

router.get('/sidebar', getSidebar)
router.get('/movie-info', ratingIpLimiter, wikiSearchLimiter, getMovieInfo)
router.get('/page/:slug', wikiSearchLimiter, getPageBySlug)
router.get(
  '/movies/:productionId/ratings/me',
  ratingIpLimiter,
  authenticateUser,
  validateRequest(communityRatingParamsSchema),
  getUserCommunityRating
)
router.put(
  '/movies/:productionId/ratings/me',
  ratingIpLimiter,
  authenticateUser,
  ratingAccountLimiter,
  validateRequest(submitCommunityRatingSchema),
  submitCommunityRating
)

module.exports = router
