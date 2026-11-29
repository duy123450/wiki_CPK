const {
  fetchSidebarData,
  fetchMovieData,
  fetchPageBySlug,
  fetchUserCommunityRating,
  saveUserCommunityRating,
} = require('./wiki.service')
const asyncWrapper = require('../../middleware/async')

const getSidebar = asyncWrapper(async (req, res) => {
  const categories = await fetchSidebarData()
  res.status(200).json({ categories })
})

const getMovieInfo = asyncWrapper(async (req, res) => {
  const movie = await fetchMovieData('Chou Kaguya Hime')
  res.status(200).json({ movie })
})

const getPageBySlug = asyncWrapper(async (req, res) => {
  const page = await fetchPageBySlug(req.params.slug)
  res.status(200).json(page)
})

const getUserCommunityRating = asyncWrapper(async (req, res) => {
  const rating = await fetchUserCommunityRating(
    req.params.productionId,
    req.user.userId
  )
  res.status(200).json({ rating })
})

const submitCommunityRating = asyncWrapper(async (req, res) => {
  const result = await saveUserCommunityRating(
    req.params.productionId,
    req.user.userId,
    req.body.rating
  )
  res.status(200).json(result)
})

module.exports = {
  getSidebar,
  getMovieInfo,
  getPageBySlug,
  getUserCommunityRating,
  submitCommunityRating,
}
