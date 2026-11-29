import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { makeStore } from '@/store'
import {
  login,
  logout,
  restoreSession,
} from '@/store/slices/authSlice'
import {
  getMovieInfo,
  getMyCommunityRating,
  putMyCommunityRating,
} from '@/services/api'
import MovieOverviewPage from '@/pages/MovieOverviewPage'

vi.mock('@/services/api', () => ({
  getMovieInfo: vi.fn(),
  getMyCommunityRating: vi.fn(),
  putMyCommunityRating: vi.fn(),
}))

const movie = {
  _id: 'production-1',
  title: 'Moon Princess',
  tagline: 'A story among the stars.',
  synopsis: 'A princess travels to Earth.',
  rating: 2.3,
  communityRating: { average: 8.64, count: 15 },
  poster: [{}, { url: '/poster.jpg' }, { url: '/backdrop.jpg' }],
  details: {
    releaseDate: '2024-01-15',
    runtime: '120',
    studio: 'Moon Studio',
    director: 'A. Director',
    officialWebsite: 'https://example.com',
    trailerUrl: [
      { label: 'First Trailer', url: 'https://youtu.be/abc12345678' },
      { label: 'Second Trailer', url: 'https://youtu.be/xyz12345678' },
    ],
  },
}

const signedInUser = { id: 'user-1', username: 'MoonFan', role: 'user' }
const secondUser = { id: 'user-2', username: 'StarFan', role: 'user' }

const renderPage = ({ user = null, restoring = false } = {}) => {
  const store = makeStore()
  if (!restoring) {
    store.dispatch(
      restoreSession.fulfilled(user ? { user } : undefined, 'session-check')
    )
  }

  const result = render(
    <Provider store={store}>
      <MemoryRouter>
        <MovieOverviewPage sidebarCollapsed={false} />
      </MemoryRouter>
    </Provider>
  )

  return { ...result, store }
}

beforeEach(() => {
  getMovieInfo.mockResolvedValue(movie)
  getMyCommunityRating.mockResolvedValue({ rating: null })
  putMyCommunityRating.mockResolvedValue({
    rating: { productionId: movie._id, rating: 8, updatedAt: '2026-01-01' },
    communityRating: { average: 8.2, count: 16 },
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('MovieOverviewPage', () => {
  it('preserves the loading state', () => {
    getMovieInfo.mockReturnValueOnce(new Promise(() => {}))

    renderPage()

    expect(screen.getByText('Fan Wiki · Movie Overview')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Moon Princess' })).toBeNull()
  })

  it('preserves error and missing-poster fallback states', async () => {
    getMovieInfo.mockRejectedValueOnce(new Error('Request failed'))

    renderPage()

    expect(await screen.findByText('Could not load movie data.')).toBeInTheDocument()
    expect(screen.getByText('超かぐや姫')).toBeInTheDocument()
    expect(screen.getByText('No synopsis available.')).toBeInTheDocument()
  })

  it('displays the backend aggregate on a five-star scale and never uses Movie.rating', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Moon Princess' })
    ).toBeInTheDocument()
    expect(screen.getByText('4.3')).toBeInTheDocument()
    expect(screen.getByText('/5')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '4.3 out of 5 stars' })).toBeInTheDocument()
    expect(screen.getByText('15 ratings')).toBeInTheDocument()
    expect(screen.queryByText('2.3')).toBeNull()
  })

  it('renders half-star community average precision', async () => {
    getMovieInfo.mockResolvedValueOnce({
      ...movie,
      communityRating: { average: 9, count: 2 },
    })

    renderPage()

    expect(await screen.findByText('4.5')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '4.5 out of 5 stars' })).toBeInTheDocument()
    expect(screen.getByTestId('community-star-5-fill')).toHaveStyle({
      width: '50%',
    })
  })

  it('shows the empty community state from the backend aggregate', async () => {
    getMovieInfo.mockResolvedValueOnce({
      ...movie,
      communityRating: { average: null, count: 0 },
    })

    renderPage()

    expect(await screen.findByText('—')).toBeInTheDocument()
    expect(screen.getByText('/5')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'No community ratings yet' })).toBeInTheDocument()
    expect(screen.getByText('0 ratings')).toBeInTheDocument()
    expect(
      screen.getByText('Be the first to rate this production!')
    ).toBeInTheDocument()
  })

  it('shows guests the aggregate and login link without fetching a personal rating', async () => {
    renderPage()

    expect(await screen.findByText('4.3')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in to rate' })).toHaveAttribute(
      'href',
      '/auth'
    )
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(getMyCommunityRating).not.toHaveBeenCalled()
    expect(putMyCommunityRating).not.toHaveBeenCalled()
  })

  it('waits for session restoration before showing guest state or fetching a personal rating', async () => {
    const { store } = renderPage({ restoring: true })

    expect(
      await screen.findByRole('heading', { name: 'Moon Princess' })
    ).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking sign-in status'
    )
    expect(screen.queryByRole('link', { name: 'Log in to rate' })).toBeNull()
    expect(getMyCommunityRating).not.toHaveBeenCalled()

    act(() => {
      store.dispatch(
        restoreSession.fulfilled({ user: signedInUser }, 'session-restored')
      )
    })

    await waitFor(() => {
      expect(getMyCommunityRating).toHaveBeenCalledWith(movie._id)
    })
  })

  it('fetches and prefills an existing rating after session restoration', async () => {
    getMyCommunityRating.mockResolvedValueOnce({
      rating: { productionId: movie._id, rating: 7, updatedAt: '2026-01-01' },
    })

    renderPage({ user: signedInUser })

    const selectedStar = await screen.findByRole('radio', { name: '4 stars' })
    await waitFor(() => expect(selectedStar).toBeChecked())
    expect(getMyCommunityRating).toHaveBeenCalledWith(movie._id)
    expect(
      screen.queryByRole('button', { name: /submit|update rating/i })
    ).not.toBeInTheDocument()
  })

  it('leaves the stars unselected when the user has not rated', async () => {
    renderPage({ user: signedInUser })

    const firstStar = await screen.findByRole('radio', { name: '1 star' })
    expect(firstStar).not.toBeChecked()
    expect(
      screen.queryByRole('button', { name: /submit|update rating/i })
    ).not.toBeInTheDocument()
  })

  it.each([
    [1, 2],
    [2, 4],
    [3, 6],
    [4, 8],
    [5, 10],
  ])('maps %i selected stars to backend score %i', async (stars, score) => {
    putMyCommunityRating.mockResolvedValueOnce({
      rating: { productionId: movie._id, rating: score, updatedAt: '2026-01-02' },
      communityRating: { average: score, count: 1 },
    })

    renderPage({ user: signedInUser })
    const selectedStar = await screen.findByRole('radio', {
      name: `${stars} ${stars === 1 ? 'star' : 'stars'}`,
    })
    fireEvent.click(selectedStar)

    await waitFor(() => {
      expect(putMyCommunityRating).toHaveBeenCalledWith(movie._id, score)
    })
    expect(
      screen.queryByRole('button', { name: /submit|update rating/i })
    ).not.toBeInTheDocument()
  })

  it('submits the mapped score and synchronizes the aggregate from the response', async () => {
    const response = {
      rating: { productionId: movie._id, rating: 8, updatedAt: '2026-01-02' },
      communityRating: { average: 8.8, count: 16 },
    }
    putMyCommunityRating.mockResolvedValueOnce(response)

    const { store } = renderPage({ user: signedInUser })
    const selector = await screen.findByRole('radio', { name: '4 stars' })
    fireEvent.click(selector)

    await waitFor(() => {
      expect(putMyCommunityRating).toHaveBeenCalledWith(movie._id, 8)
      expect(screen.getByText('4.4')).toBeInTheDocument()
      expect(screen.getByText('16 ratings')).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Your rating was saved')
    })
    expect(store.getState().characters.movie.communityRating).toEqual(
      response.communityRating
    )
    expect(selector).toBeChecked()
    expect(
      screen.queryByRole('button', { name: /submit|update rating/i })
    ).not.toBeInTheDocument()
  })

  it('updates an existing rating using the same response aggregate contract', async () => {
    getMyCommunityRating.mockResolvedValueOnce({
      rating: { productionId: movie._id, rating: 6, updatedAt: '2026-01-01' },
    })
    putMyCommunityRating.mockResolvedValueOnce({
      rating: { productionId: movie._id, rating: 10, updatedAt: '2026-01-02' },
      communityRating: { average: 9, count: 1 },
    })

    renderPage({ user: signedInUser })
    const existingStars = await screen.findByRole('radio', { name: '3 stars' })
    await waitFor(() => expect(existingStars).toBeChecked())
    const selectedStars = screen.getByRole('radio', { name: '5 stars' })
    fireEvent.click(selectedStars)

    expect(await screen.findByText('Your rating was updated.')).toBeInTheDocument()
    expect(screen.getByText('4.5')).toBeInTheDocument()
    expect(screen.getByText('1 rating')).toBeInTheDocument()
    expect(screen.getByTestId('community-star-5-fill')).toHaveStyle({
      width: '50%',
    })
    expect(putMyCommunityRating).toHaveBeenCalledWith(movie._id, 10)
  })

  it('shows the selected stars immediately, disables interaction while pending, and prevents duplicates', async () => {
    let resolveSubmission
    putMyCommunityRating.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSubmission = resolve
      })
    )

    renderPage({ user: signedInUser })
    const selector = await screen.findByRole('radio', { name: '4 stars' })
    fireEvent.click(selector)
    expect(selector).toBeChecked()
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saving your rating'
    )
    expect(
      screen.getAllByRole('radio').every((radio) => radio.matches(':disabled'))
    ).toBe(true)
    fireEvent.click(selector)
    expect(putMyCommunityRating).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveSubmission({
        rating: { productionId: movie._id, rating: 8, updatedAt: '2026-01-02' },
        communityRating: { average: 8.2, count: 16 },
      })
    })
    expect(await screen.findByText('Your rating was saved.')).toBeInTheDocument()
  })

  it('preserves the selected rating and displays rate-limit failures', async () => {
    getMyCommunityRating.mockResolvedValueOnce({
      rating: { productionId: movie._id, rating: 6, updatedAt: '2026-01-01' },
    })
    putMyCommunityRating
      .mockRejectedValueOnce({
        response: {
          status: 429,
          data: { msg: 'Too many rating submissions, please try again later' },
        },
      })
      .mockResolvedValueOnce({
        rating: { productionId: movie._id, rating: 10, updatedAt: '2026-01-02' },
        communityRating: { average: 9, count: 16 },
      })

    renderPage({ user: signedInUser })
    const selector = await screen.findByRole('radio', { name: '5 stars' })
    fireEvent.click(selector)

    expect(
      await screen.findByText(
        'Too many rating submissions, please try again later'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '3 stars' })).toBeChecked()
    expect(screen.getByText('4.3')).toBeInTheDocument()

    fireEvent.click(selector)
    await waitFor(() => {
      expect(putMyCommunityRating).toHaveBeenCalledTimes(2)
      expect(screen.getByText('4.5')).toBeInTheDocument()
    })
    expect(selector).toBeChecked()
  })

  it('does not expose a previous user rating after the authenticated user changes', async () => {
    let resolveSecondRating
    getMyCommunityRating
      .mockResolvedValueOnce({
        rating: { productionId: movie._id, rating: 7, updatedAt: '2026-01-01' },
      })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecondRating = resolve
        })
      )

    const { store } = renderPage({ user: signedInUser })
    const firstSelector = await screen.findByRole('radio', { name: '4 stars' })
    await waitFor(() => expect(firstSelector).toBeChecked())

    act(() => {
      store.dispatch(logout())
      store.dispatch(login.fulfilled({ user: secondUser }, 'second-login'))
    })

    await waitFor(() => {
      expect(getMyCommunityRating).toHaveBeenLastCalledWith(movie._id)
    })
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Loading your rating')

    await act(async () => {
      resolveSecondRating({
        rating: { productionId: movie._id, rating: 4, updatedAt: '2026-01-02' },
      })
    })

    expect(await screen.findByRole('radio', { name: '2 stars' })).toBeChecked()
  })

  it('preserves movie details and selectable trailer behavior', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Moon Princess' })).toBeInTheDocument()
    expect(screen.getByText('A princess travels to Earth.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Official Site ↗' })).toHaveAttribute(
      'href',
      'https://example.com'
    )
    expect(screen.getByRole('link', { name: 'Official Site ↗' })).toHaveAttribute(
      'rel',
      'noopener noreferrer'
    )
    expect(screen.getByRole('link', { name: 'Meet the Cast' })).toHaveAttribute(
      'href',
      '/wiki/characters'
    )
    expect(screen.getByTitle('First Trailer')).toHaveAttribute(
      'src',
      'https://www.youtube.com/embed/abc12345678'
    )

    fireEvent.click(screen.getByRole('button', { name: 'Second Trailer' }))

    expect(screen.getByTitle('Second Trailer')).toHaveAttribute(
      'src',
      'https://www.youtube.com/embed/xyz12345678'
    )
  })
})
