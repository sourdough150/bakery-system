import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomerFormDialog } from '@/features/customers/legacy-screens'

afterEach(cleanup)

describe('CustomerFormDialog', () => {
  it('prefills the contact person from the customer name', () => {
    render(
      <CustomerFormDialog
        customer={null}
        isSaving={false}
        saveError=""
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('Customer or business name'), {
      target: { value: 'Fresh Bakery Ltd' },
    })

    expect((screen.getByLabelText('Primary contact person') as HTMLInputElement).value).toBe('Fresh Bakery Ltd')
  })

  it('allows the contact person to be edited independently', () => {
    render(
      <CustomerFormDialog
        customer={null}
        isSaving={false}
        saveError=""
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    )

    const name = screen.getByLabelText('Customer or business name')
    const contact = screen.getByLabelText('Primary contact person')

    fireEvent.change(name, { target: { value: 'Fresh Bakery Ltd' } })
    fireEvent.change(contact, { target: { value: 'Amina N.' } })
    fireEvent.change(name, { target: { value: 'Fresh Bakery Stores' } })

    expect((contact as HTMLInputElement).value).toBe('Amina N.')
  })

  it('prefills referred by with None and allows editing', () => {
    render(
      <CustomerFormDialog
        customer={null}
        isSaving={false}
        saveError=""
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    )

    const referredBy = screen.getByLabelText('Referred by') as HTMLInputElement
    expect(referredBy.value).toBe('None')

    fireEvent.change(referredBy, { target: { value: 'Sarah K.' } })
    expect(referredBy.value).toBe('Sarah K.')
  })
})
