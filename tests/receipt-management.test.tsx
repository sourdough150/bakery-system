import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ReceiptManagementPage from '@/components/receipt-management'
import type { ManagedReceipt } from '@/lib/erp'
import type { MobileMoneyPaymentSettings } from '@/lib/erp'

const receiptApi = vi.hoisted(() => ({
  listManagedReceipts: vi.fn(),
  listAllManagedReceipts: vi.fn(),
  recordReceiptBulkExport: vi.fn(),
  setManagedReceiptArchived: vi.fn(),
  setManagedReceiptFavorite: vi.fn(),
}))

const pdfApi = vi.hoisted(() => ({
  output: vi.fn(),
  save: vi.fn(),
}))

const pdfDownloadApi = vi.hoisted(() => ({
  preparePdfDownload: vi.fn(),
  sharePdfFile: vi.fn(),
}))

vi.mock('jspdf', () => ({
  jsPDF: class {
    setFont() {}
    setFontSize() {}
    text() {}
    line() {}
    addPage() {}
    addImage() {}
    splitTextToSize(value: string) { return [value] }
    output(...args: unknown[]) { return pdfApi.output(...args) }
    save(...args: unknown[]) { return pdfApi.save(...args) }
  },
}))

vi.mock('@/lib/pdf-download', () => ({
  preparePdfDownload: pdfDownloadApi.preparePdfDownload,
  sharePdfFile: pdfDownloadApi.sharePdfFile,
}))

vi.mock('@/lib/user-api', () => ({
  ApiError: class ApiError extends Error {},
  listManagedReceipts: receiptApi.listManagedReceipts,
  listAllManagedReceipts: receiptApi.listAllManagedReceipts,
  recordReceiptBulkExport: receiptApi.recordReceiptBulkExport,
  setManagedReceiptArchived: receiptApi.setManagedReceiptArchived,
  setManagedReceiptFavorite: receiptApi.setManagedReceiptFavorite,
}))

const saleReceipt: ManagedReceipt = {
  id: 'SALE-1',
  kind: 'sale',
  receiptNumber: 'SAL-2026-000001',
  date: '2026-10-23',
  amount: 48000,
  paymentTerms: 'Credit',
  customer: { name: 'Saved customer', phone: '+256700000000' },
  company: { name: 'Example Ltd' },
  lines: [{
    variantId: 'VARIANT-1',
    productCode: 'SD-LOAF',
    sku: 'SD-LOAF',
    productName: 'Sourdough loaf',
    saleUnit: 'loaf',
    unitsPerSaleUnit: 1,
    packs: 2,
    quantityPieces: 2,
    catalogPricePerPack: 12000,
    pricePerPack: 12000,
    lineTotal: 24000,
  }],
  saleId: 'SALE-1',
  total: 48000,
  paidAmount: 12000,
  balance: 36000,
  fulfilmentMethod: 'Delivery',
  deliveryFee: 24000,
  deliveryAddress: 'Riverside, Kampala',
  isFavorite: false,
  isArchived: false,
}

const activeMobileMoneyPayments: MobileMoneyPaymentSettings = {
  mtnMomo: { paymentNumber: '+256 700 000 000', merchantCode: 'MTN-123', active: true },
  airtelMoney: { paymentNumber: '+256 750 000 000', merchantCode: '', active: true },
}

function renderPage(mobileMoneyPayments = activeMobileMoneyPayments) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <ReceiptManagementPage companyName="Example Ltd" companyLogoUrl="" mobileMoneyPayments={mobileMoneyPayments} />
    </QueryClientProvider>,
  )
}

describe('receipt management page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    receiptApi.listManagedReceipts.mockResolvedValue({
      receipts: [saleReceipt],
      nextCursor: null,
      stats: { count: 1, totalAmount: 48000, totalPaid: 12000, outstanding: 36000 },
    })
    receiptApi.setManagedReceiptFavorite.mockResolvedValue({ enabled: true })
    pdfApi.output.mockReturnValue(new Blob(['receipt'], { type: 'application/pdf' }))
    pdfDownloadApi.preparePdfDownload.mockImplementation((_blob: Blob, filename: string) => ({
      file: new File([_blob], filename, { type: 'application/pdf' }),
      filename,
      url: 'blob:receipt',
      canShare: false,
      preferShare: false,
    }))
    receiptApi.setManagedReceiptArchived.mockResolvedValue({ enabled: true, archivedAt: '2026-10-23T10:00:00.000Z' })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('prepares a tap-to-download PDF without opening a blank window', async () => {
    const openPopup = vi.spyOn(window, 'open').mockReturnValue(null)
    renderPage()

    await screen.findByText('SAL-2026-000001', {}, { timeout: 5000 })
    fireEvent.click(screen.getByRole('button', { name: 'Download SAL-2026-000001' }))
    const downloadLink = await screen.findByRole('link', { name: /Download PDF/ })

    expect(downloadLink.getAttribute('href')).toBe('blob:receipt')
    expect(downloadLink.getAttribute('download')).toBe('SAL-2026-000001.pdf')
    expect(pdfApi.output).toHaveBeenCalledWith('blob')
    expect(pdfApi.save).not.toHaveBeenCalled()
    expect(openPopup).not.toHaveBeenCalled()
  })

  it('shows backend receipts and full-match totals, then applies favorite changes', async () => {
    renderPage()
    expect(await screen.findByText('SAL-2026-000001')).toBeTruthy()
    expect(screen.getByText('Saved customer')).toBeTruthy()
    expect(screen.getAllByText(/48,000/).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'View SAL-2026-000001' }))
    expect(await screen.findByRole('heading', { name: 'Invoice' })).toBeTruthy()
    expect(await screen.findByText('Delivery fee')).toBeTruthy()
    expect(screen.getByText('Riverside, Kampala')).toBeTruthy()
    expect(screen.getByText('Delivery')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Mobile Money payment options' })).toBeTruthy()
    expect(screen.getByText(/MTN MoMo/)).toBeTruthy()
    expect(screen.getByText(/Airtel Money/)).toBeTruthy()
    expect(screen.getByText('After making payment, please call to confirm it was received and approved.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Favorite SAL-2026-000001' }))
    await waitFor(() => expect(receiptApi.setManagedReceiptFavorite).toHaveBeenCalledWith('sales', 'SALE-1', true))
  })

  it('switches to credit payment receipts and supports archive restore actions', async () => {
    const paymentReceipt: ManagedReceipt = {
      ...saleReceipt,
      id: 'PAYMENT-1',
      kind: 'credit-payment',
      receiptNumber: 'CPR-2026-000001',
      amount: 12000,
      saleReceiptNumber: saleReceipt.receiptNumber,
      payment: { amount: 12000, method: 'Cash' },
    }
    receiptApi.listManagedReceipts.mockImplementation(async (kind: string) => ({
      receipts: [kind === 'sales' ? saleReceipt : paymentReceipt],
      nextCursor: null,
      stats: { count: 1, totalAmount: 12000, totalPaid: 12000, outstanding: 0 },
    }))
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Credit payment receipts' }))
    expect(await screen.findByText('CPR-2026-000001')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'View CPR-2026-000001' }))
    expect(await screen.findByRole('heading', { name: 'Credit payment receipt' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Archive CPR-2026-000001' }))
    await waitFor(() => expect(receiptApi.setManagedReceiptArchived).toHaveBeenCalledWith('credit-payments', 'PAYMENT-1', true))
  })

  it('keeps non-credit sale receipts titled as sales receipts', async () => {
    receiptApi.listManagedReceipts.mockResolvedValue({
      receipts: [{ ...saleReceipt, paymentTerms: 'Paid now' }],
      nextCursor: null,
      stats: { count: 1, totalAmount: 48000, totalPaid: 48000, outstanding: 0 },
    })
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'View SAL-2026-000001' }))
    expect(await screen.findByRole('heading', { name: 'Sales receipt' })).toBeTruthy()
  })

  it('shows only active payment methods on invoices', async () => {
    renderPage({
      mtnMomo: { paymentNumber: '+256 700 000 000', merchantCode: '', active: false },
      airtelMoney: { paymentNumber: '+256 750 000 000', merchantCode: '', active: true },
    })

    fireEvent.click(await screen.findByRole('button', { name: 'View SAL-2026-000001' }))
    expect(await screen.findByText(/Airtel Money/)).toBeTruthy()
    expect(screen.queryByText(/MTN MoMo/)).toBeNull()
  })

  it('includes current active payment instructions in printed invoices', async () => {
    receiptApi.listManagedReceipts.mockResolvedValue({
      receipts: [{
        ...saleReceipt,
        paidAmount: 48000,
        balance: 0,
        payments: [{
          receiptNumber: 'CPR-2026-000009',
          date: '2026-10-24',
          amount: 48000,
          method: 'Cash',
        }],
      }],
      nextCursor: null,
      stats: { count: 1, totalAmount: 48000, totalPaid: 48000, outstanding: 0 },
    })
    const popup = {
      document: {
        open: vi.fn(),
        write: vi.fn(),
        close: vi.fn(),
        images: [],
      },
      focus: vi.fn(),
      print: vi.fn(),
    } as unknown as Window
    const openPopup = vi.spyOn(window, 'open').mockReturnValue(popup)
    renderPage({
      mtnMomo: { paymentNumber: '+256 700 000 000', merchantCode: '', active: false },
      airtelMoney: { paymentNumber: '+256 750 000 000', merchantCode: 'AIR-456', active: true },
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Print SAL-2026-000001' }))
    await waitFor(() => expect(popup.document.write).toHaveBeenCalled())

    const printedHtml = vi.mocked(popup.document.write).mock.calls[0][0]
    expect(printedHtml).toContain('Airtel Money')
    expect(printedHtml).toContain('AIR-456')
    expect(printedHtml).not.toContain('MTN MoMo')
    expect(printedHtml).toContain('After making payment, please call to confirm it was received and approved.')
    openPopup.mockRestore()
  })

  it('shows active payment instructions on fully paid sales regardless of payment method', async () => {
    receiptApi.listManagedReceipts.mockResolvedValue({
      receipts: [{
        ...saleReceipt,
        paidAmount: 48000,
        balance: 0,
        payments: [{
          receiptNumber: 'CPR-2026-000009',
          date: '2026-10-24',
          amount: 48000,
          method: 'Cash',
        }],
      }],
      nextCursor: null,
      stats: { count: 1, totalAmount: 48000, totalPaid: 48000, outstanding: 0 },
    })
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'View SAL-2026-000001' }))
    expect(await screen.findByRole('heading', { name: 'Invoice' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Mobile Money payment options' })).toBeTruthy()
  })

  it('opens the export options in a compact menu and dismisses it on outside click', async () => {
    renderPage()
    const exportButton = await screen.findByRole('button', { name: 'Export' })
    fireEvent.click(exportButton)
    expect(screen.getByRole('menu', { name: 'Export receipts' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Print all receipts' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Download all receipts' })).toBeTruthy()

    fireEvent.pointerDown(document.body)
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Export receipts' })).toBeNull())
  })
})
