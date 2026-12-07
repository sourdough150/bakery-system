import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import CompanyProfileManagement from '@/components/company-profile-management'
import { emptyCompanyProfile } from '@/lib/erp'

const profileApi = vi.hoisted(() => ({
  updateCompanyProfile: vi.fn(),
  removeCompanyLogo: vi.fn(),
  uploadCompanyLogo: vi.fn(),
}))

vi.mock('@/lib/user-api', () => ({
  ApiError: class ApiError extends Error {},
  updateCompanyProfile: profileApi.updateCompanyProfile,
  removeCompanyLogo: profileApi.removeCompanyLogo,
  uploadCompanyLogo: profileApi.uploadCompanyLogo,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('company profile Mobile Money settings', () => {
  it('saves provider numbers, optional merchant codes, and activation state', async () => {
    const profile = {
      ...emptyCompanyProfile,
      legalName: 'Example Bakery',
      mobileMoneyPayments: {
        mtnMomo: { paymentNumber: '', merchantCode: '', active: false },
        airtelMoney: {
          paymentNumber: '+256 750 000 000',
          merchantCode: 'AIR-456',
          active: true,
        },
      },
    }
    profileApi.updateCompanyProfile.mockResolvedValue({ profile })
    const onSave = vi.fn()
    render(
      <CompanyProfileManagement profile={profile} canEdit onSave={onSave} />,
    )

    const mtn = screen.getByRole('group', { name: 'MTN MoMo' })
    fireEvent.change(within(mtn).getByLabelText('Payment number'), {
      target: { value: '+256 700 000 000' },
    })
    fireEvent.change(within(mtn).getByLabelText(/Merchant code/), {
      target: { value: 'MTN-123' },
    })
    fireEvent.click(
      within(mtn).getByRole('switch', { name: 'Activate MTN MoMo payment option' }),
    )

    const airtel = screen.getByRole('group', { name: 'Airtel Money' })
    fireEvent.click(
      within(airtel).getByRole('switch', { name: 'Activate Airtel Money payment option' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(profileApi.updateCompanyProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        mobileMoneyPayments: {
          mtnMomo: {
            paymentNumber: '+256 700 000 000',
            merchantCode: 'MTN-123',
            active: true,
          },
          airtelMoney: {
            paymentNumber: '+256 750 000 000',
            merchantCode: 'AIR-456',
            active: false,
          },
        },
      }),
    ))
  })
})
