import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useCharacter } from '@/hooks/useCharacter'
import CharacterPage from '@/pages/CharacterPage'

vi.mock('@/hooks/useCharacter', () => ({
  useCharacter: vi.fn(),
}))

const character = {
  name: 'Kaguya',
  role: 'Protagonist',
  image: [
    { url: '/kaguya-real.png' },
    { url: '/kaguya-tsukuyomi.png' },
  ],
  voiceActor: 'Test Voice Actor',
  description: {
    summary: 'A princess from the moon.',
    personality: 'Curious and kind.',
    appearance: {
      realWorld: 'Human form',
      tsukuyomi: 'Moon form',
    },
  },
  abilities: [
    {
      skillName: 'Crescent Strike',
      type: 'Active',
      effects: ['A bright slash'],
    },
  ],
  relationships: [
    {
      targetId: {
        name: 'Iroha',
        image: [{ url: '/iroha.png' }],
      },
      relationType: 'Friend',
      description: 'Trusted companion',
    },
  ],
}

const renderPage = (characterData = character) => {
  useCharacter.mockReturnValue({
    character: characterData,
    loading: false,
    error: null,
  })
  return render(
    <MemoryRouter initialEntries={['/wiki/characters/kaguya']}>
      <Routes>
        <Route
          path="/wiki/characters/:slug"
          element={<CharacterPage sidebarCollapsed={false} />}
        />
      </Routes>
    </MemoryRouter>
  )
}

afterEach(() => {
  vi.useRealTimers()
})

describe('CharacterPage', () => {
  it('renders character details, abilities, and linked relationships', () => {
    renderPage()

    expect(screen.getByRole('heading', { name: 'Kaguya' })).toBeInTheDocument()
    expect(screen.getByText('A princess from the moon.')).toBeInTheDocument()
    expect(screen.getByText('Crescent Strike')).toBeInTheDocument()
    expect(screen.getByText('A bright slash')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Iroha/ })).toHaveAttribute(
      'href',
      '/wiki/characters/iroha'
    )
  })

  it('renders the four corner ornaments as open L-shaped brackets', () => {
    renderPage()

    const frame = screen.getByAltText('character view 1').parentElement
    const brackets = Array.from(frame.children).filter((child) =>
      child.classList.contains('border-0')
    )
    const corners = [
      ['left-2', 'top-2', 'border-l-[1.5px]', 'border-t-[1.5px]'],
      ['right-2', 'top-2', 'border-r-[1.5px]', 'border-t-[1.5px]'],
      ['bottom-2', 'left-2', 'border-b-[1.5px]', 'border-l-[1.5px]'],
      ['bottom-2', 'right-2', 'border-b-[1.5px]', 'border-r-[1.5px]'],
    ]

    expect(brackets).toHaveLength(4)
    for (const corner of corners) {
      expect(
        brackets.some((bracket) =>
          corner.every((className) => bracket.classList.contains(className))
        )
      ).toBe(true)
    }
  })

  it('keeps information groups separated by top dividers without enclosing borders', () => {
    const { container } = renderPage({
      ...character,
      origin: { location: 'Tokyo', birthday: 'May 11', race: 'Human' },
      metadata: {
        alias: 'IroP',
        occupation: 'Producer',
        family: { mother: 'Momiji' },
      },
    })

    const panel = screen.getByText('Test Voice Actor').closest('aside').children[1]
    const groups = panel.querySelectorAll('dl')

    expect(groups).toHaveLength(2)
    for (const group of groups) {
      expect(group).toHaveClass(
        'm-0',
        'flex',
        'flex-col',
        'gap-2',
        'border-0',
        'border-t',
        'border-solid',
        'pt-2'
      )
      expect(group).not.toHaveClass('border', 'border-l', 'border-r', 'border-b')
    }
    expect(panel).toHaveClass(
      'rounded-xl',
      'border',
      'border-solid',
      'border-[rgba(180,140,255,0.12)]',
      'bg-[rgba(255,255,255,0.03)]',
      'p-5'
    )
    expect(container).toHaveTextContent('Tokyo')
    expect(container).toHaveTextContent('IroP')
  })

  it('preserves image switching and its 260 ms fade behavior', async () => {
    vi.useFakeTimers()
    renderPage()

    expect(screen.getByAltText('character view 1')).toHaveAttribute(
      'src',
      '/kaguya-real.png'
    )
    expect(screen.getByAltText('character view 1').className).toContain(
      'animate-character-image-fade-in'
    )

    fireEvent.click(screen.getByRole('button', { name: 'Tsukuyomi' }))
    expect(screen.getByAltText('character view 1').className).toContain(
      'animate-character-image-fade-out'
    )

    await act(async () => {
      vi.advanceTimersByTime(260)
    })

    expect(screen.getByAltText('character view 2')).toHaveAttribute(
      'src',
      '/kaguya-tsukuyomi.png'
    )
    expect(screen.getByAltText('character view 2').className).toContain(
      'animate-character-image-fade-in'
    )
  })
})
