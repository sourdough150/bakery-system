import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PdfDownloadActions from '@/components/pdf-download-actions'

describe('PDF download actions', () => {
  afterEach(() => cleanup())

  it('offers a direct file link and the native share sheet when supported', async () => {
    const preparedPdf = {
      file: new File(['receipt'], 'receipt.pdf', { type: 'application/pdf' }),
      filename: 'receipt.pdf',
      url: 'blob:receipt',
      canShare: true,
    }
    const onShare = vi.fn()
    const onDismiss = vi.fn()
    render(
      <PdfDownloadActions
        preparedPdf={preparedPdf}
        onShare={onShare}
        onDismiss={onDismiss}
      />,
    )

    const downloadLink = screen.getByRole('link', { name: /Download PDF/ })
    expect(downloadLink.getAttribute('href')).toBe('blob:receipt')
    expect(downloadLink.getAttribute('download')).toBe('receipt.pdf')
    expect(downloadLink.hasAttribute('target')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: /Share \/ Save PDF/ }))
    expect(onShare).toHaveBeenCalledOnce()
  })

  it('keeps the direct download link when file sharing is unavailable', () => {
    const preparedPdf = {
      file: new File(['receipt'], 'receipt.pdf', { type: 'application/pdf' }),
      filename: 'receipt.pdf',
      url: 'blob:receipt',
      canShare: false,
    }

    render(
      <PdfDownloadActions
        preparedPdf={preparedPdf}
        onShare={vi.fn()}
        onDismiss={vi.fn()}
      />,
    )

    expect(screen.getByRole('link', { name: /Download PDF/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Share \/ Save PDF/ })).toBeNull()
  })
})
