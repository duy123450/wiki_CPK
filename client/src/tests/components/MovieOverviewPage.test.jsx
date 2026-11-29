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

  it('displays the backend aggregate to one decimal place and never uses Movie.rating', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Moon Princess' })
    ).toBeInTheDocument()
    expect(screen.getByText('8.6')).toBeInTheDocument()
    expect(screen.getByText('15 ratings')).toBeInTheDocument()
    expect(screen.queryByText('2.3')).toBeNull()
  })

  it('shows the empty community state from the backend aggregate', async () => {
    getMovieInfo.mockResolvedValueOnce({
      ...movie,
      communityRating: { average: null, count: 0 },
    })

    renderPage()

    expect(await screen.findByText('—')).toBeInTheDocument()
    expect(screen.getByText('/10')).toBeInTheDocument()
    expect(screen.getByText('0 ratings')).toBeInTheDocument()
    expect(
      screen.getByText('Be the first to rate this production!')
    ).toBeInTheDocument()
  })

  it('shows guests the aggregate and login link without fetching a personal rating', async () => {
    renderPage()

    expect(await screen.findByText('8.6')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in to rate' })).toHaveAttribute(
      'href',
      '/auth'
    )
    expect(
      screen.queryByLabelText('Your rating from 1 to 10')
    ).not.toBeInTheDocument()
    expect(getMyCommunityRating).not.toHaveBeenCalled()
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

    const selector = await screen.findByLabelText('Your rating from 1 to 10')
    await waitFor(() => expect(selector).toHaveValue('7'))
    expect(getMyCommunityRating).toHaveBeenCalledWith(movie._id)
    expect(screen.getByRole('button', { name: 'Update rating' })).toBeEnabled()
  })

  it('leaves the selector unselected when the user has not rated', async () => {
    renderPage({ user: signedInUser })

    const selector = await screen.findByLabelText('Your rating from 1 to 10')
    expect(selector).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Submit rating' })).toBeDisabled()
  })

  it('submits the selected rating and synchronizes the aggregate from the response', async () => {
    const response = {
      rating: { productionId: movie._id, rating: 9, updatedAt: '2026-01-02' },
      communityRating: { average: 8.7, count: 16 },
    }
    putMyCommunityRating.mockResolvedValueOnce(response)

    const { store } = renderPage({ user: signedInUser })
    const selector = await screen.findByLabelText('Your rating from 1 to 10')
    fireEvent.change(selector, { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit rating' }))

    await waitFor(() => {
      expect(putMyCommunityRating).toHaveBeenCalledWith(movie._id, 9)
      expect(screen.getByText('8.7')).toBeInTheDocument()
      expect(screen.getByText('16 ratings')).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Your rating was saved')
    })
    expect(store.getState().characters.movie.communityRating).toEqual(
      response.communityRating
    )
    expect(selector).toHaveValue('9')
    expect(screen.getByRole('button', { name: 'Update rating' })).toBeInTheDocument()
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
    const selector = await screen.findByLabelText('Your rating from 1 to 10')
    await waitFor(() => expect(selector).toHaveValue('6'))
    fireEvent.change(selector, { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update rating' }))

    expect(await screen.findByText('Your rating was updated.')).toBeInTheDocument()
    expect(screen.getByText('9.0')).toBeInTheDocument()
    expect(screen.getByText('1 rating')).toBeInTheDocument()
    expect(putMyCommunityRating).toHaveBeenCalledWith(movie._id, 10)
  })

  it('disables submission while pending and ignores duplicate form submissions', async () => {
    let resolveSubmission
    putMyCommunityRating.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSubmission = resolve
      })
    )

    renderPage({ user: signedInUser })
    const selector = await screen.findByLabelText('Your rating from 1 to 10')
    fireEvent.change(selector, { target: { value: '8' } })
    const submitButton = screen.getByRole('button', { name: 'Submit rating' })
    const form = submitButton.closest('form')

    fireEvent.submit(form)
    fireEvent.submit(form)

    expect(submitButton).toBeDisabled()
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
    putMyCommunityRating.mockRejectedValueOnce({
      response: {
        status: 429,
        data: { msg: 'Too many rating submissions, please try again later' },
      },
    })

    renderPage({ user: signedInUser })
    const selector = await screen.findByLabelText('Your rating from 1 to 10')
    fireEvent.change(selector, { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit rating' }))

    expect(
      await screen.findByText(
        'Too many rating submissions, please try again later'
      )
    ).toBeInTheDocument()
    expect(selector).toHaveValue('5')
    expect(screen.getByText('8.6')).toBeInTheDocument()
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
    const firstSelector = await screen.findByLabelText(
      'Your rating from 1 to 10'
    )
    await waitFor(() => expect(firstSelector).toHaveValue('7'))

    act(() => {
      store.dispatch(logout())
      store.dispatch(login.fulfilled({ user: secondUser }, 'second-login'))
    })

    await waitFor(() => {
      expect(getMyCommunityRating).toHaveBeenLastCalledWith(movie._id)
    })
    expect(screen.queryByLabelText('Your rating from 1 to 10')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Loading your rating')

    await act(async () => {
      resolveSecondRating({
        rating: { productionId: movie._id, rating: 4, updatedAt: '2026-01-02' },
      })
    })

    expect(await screen.findByLabelText('Your rating from 1 to 10')).toHaveValue(
      '4'
    )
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
