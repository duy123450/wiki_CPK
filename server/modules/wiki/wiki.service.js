const Category = require('./models/category.model')
const Movie = require('./models/movie.model')
const CommunityRating = require('./models/community-rating.model')
const WikiPage = require('./models/wiki-page.model')
const Soundtrack = require('../soundtrack/sound-track.model')
const User = require('../auth/user.model')
const {
  WikiError,
  ValidationError,
  NotFoundError,
  UnauthenticatedError,
} = require('../../errors')
const asyncWrapper = require('../../middleware/async')

const fetchCommunityRatingAggregate = async (productionId) => {
  const [aggregate] = await CommunityRating.aggregate([
    { $match: { productionId } },
    {
      $group: {
        _id: null,
        average: { $avg: '$rating' },
        count: { $sum: 1 },
      },
    },
  ])

  return {
    average: aggregate?.average ?? null,
    count: aggregate?.count ?? 0,
  }
}

const requireExistingUser = async (userId) => {
  const user = await User.exists({ _id: userId })
  if (!user) {
    throw new UnauthenticatedError('Authentication invalid')
  }
}

const requireExistingMovie = async (productionId) => {
  const movie = await Movie.findById(productionId).select('_id')
  if (!movie) {
    throw new NotFoundError('Movie not found')
  }
  return movie._id
}

const selectRatingResponse = (rating) => {
  if (!rating) return null

  return {
    productionId: rating.productionId,
    rating: rating.rating,
    updatedAt: rating.updatedAt,
  }
}

const isDuplicateRatingError = (error) => {
  if (error?.code !== 11000) return false

  const fields = Object.keys(error.keyPattern || error.keyValue || {}).sort()
  return fields.length === 2 && fields[0] === 'productionId' && fields[1] === 'userId'
}

/**
 * Logic for the Hero section: Fetches the primary movie information.
 */
const fetchMovieData = async (title = 'Chou Kaguya Hime') => {
  const movie = await Movie.findOne({ title })
  if (!movie) {
    throw new WikiError('Movie information not found', 404)
  }
  return {
    ...movie.toObject({ virtuals: true }),
    communityRating: await fetchCommunityRatingAggregate(movie._id),
  }
}

const fetchUserCommunityRating = async (productionId, userId) => {
  await requireExistingUser(userId)
  const movieId = await requireExistingMovie(productionId)

  const rating = await CommunityRating.findOne({ productionId: movieId, userId })
    .select('productionId rating updatedAt -_id')
    .lean()

  return selectRatingResponse(rating)
}

const saveUserCommunityRating = async (productionId, userId, rating) => {
  await requireExistingUser(userId)
  const movieId = await requireExistingMovie(productionId)

  const filter = { productionId: movieId, userId }
  const update = { $set: { rating } }
  const options = { returnDocument: 'after', upsert: true, runValidators: true }
  let savedRating

  try {
    savedRating = await CommunityRating.findOneAndUpdate(filter, update, options)
      .select('productionId rating updatedAt -_id')
      .lean()
  } catch (error) {
    if (!isDuplicateRatingError(error)) throw error

    savedRating = await CommunityRating.findOneAndUpdate(filter, update, {
      ...options,
      upsert: false,
    })
      .select('productionId rating updatedAt -_id')
      .lean()

    if (!savedRating) throw error
  }

  return {
    rating: selectRatingResponse(savedRating),
    communityRating: await fetchCommunityRatingAggregate(movieId),
  }
}

/**
 * Aggregates all categories and their associated pages for the sidebar.
 * For the 'soundtrack' category, real track documents are used as pages.
 */
const fetchSidebarData = async () => {
  const categories = await Category.find({}).sort('order')

  const categoriesWithPages = await Promise.all(
    categories.map(async (category) => {
      let pages

      if (category.slug === 'soundtrack') {
        // Return actual tracks as sidebar entries, excluding tracks 16 to 27
        const tracks = await Soundtrack.find({
          $or: [{ trackNumber: { $lt: 16 } }, { trackNumber: { $gt: 27 } }]
        })
          .select('title slug trackNumber')
          .sort({ trackNumber: 1 })

        pages = tracks.map((t) => ({
          title: t.title,
          slug: t.slug,
        }))
      } else {
        const wikiPages = await WikiPage.find({ category: category._id })
          .select('title slug order')
          .sort({ order: 1 })

        pages = wikiPages.map((p) => ({
          title: p.title,
          slug: p.slug,
        }))
      }

      return {
        _id: category._id,
        name: category.name,
        icon: category.icon,
        slug: category.slug,
        pages,
      }
    })
  )

  return categoriesWithPages
}

/**
 * Retrieves a specific wiki page by its slug and populates its category details.
 */
const fetchPageBySlug = async (slug) => {
  if (!slug) {
    throw new ValidationError('Slug is required to fetch a page', 400)
  }

  const page = await WikiPage.findOne({ slug }).populate('category')

  if (!page) {
    throw new WikiError(`Wiki page not found: ${slug}`, 404)
  }

  return page
}

module.exports = {
  fetchMovieData,
  fetchUserCommunityRating,
  saveUserCommunityRating,
  fetchSidebarData,
  fetchPageBySlug,
}
