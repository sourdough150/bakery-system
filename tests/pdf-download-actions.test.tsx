import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PdfDownloadActions from '@/components/pdf-download-actions'

describe('PDF download actions', () => {
  afterEach(() => cleanup())

  it('avoids Blob navigation on touch devices and offers native file sharing', async () => {
    const preparedPdf = {
      file: new File(['receipt'], 'receipt.pdf', { type: 'application/pdf' }),
      filename: 'receipt.pdf',
      url: 'blob:receipt',
      canShare: true,
      preferShare: true,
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

    expect(screen.queryByRole('link', { name: /Download PDF/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Share \/ Save PDF/ }))
    expect(onShare).toHaveBeenCalledOnce()
  })

  it('keeps the direct download link when file sharing is unavailable', () => {
    const preparedPdf = {
      file: new File(['receipt'], 'receipt.pdf', { type: 'application/pdf' }),
      filename: 'receipt.pdf',
      url: 'blob:receipt',
      canShare: false,
      preferShare: false,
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
