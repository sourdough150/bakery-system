import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SalesManagement from '@/components/sales-management'
import { cloneSeed, money, type Order, type Sale } from '@/lib/erp'
import type { UserAccount } from '@/lib/user-api'

const salesApi = vi.hoisted(() => ({
  listOrders: vi.fn(),
  listBakeryOrderCatalog: vi.fn(),
  listSalesOwners: vi.fn(),
  createSale: vi.fn(),
}))

vi.mock('@/lib/user-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/user-api')>()
  return {
    ...actual,
    listOrders: salesApi.listOrders,
    listBakeryOrderCatalog: salesApi.listBakeryOrderCatalog,
    listSalesOwners: salesApi.listSalesOwners,
    createSale: salesApi.createSale,
  }
})

const manager: UserAccount = {
  id: 'sales-manager-1',
  name: 'Sales Manager',
  email: 'sales@example.test',
  roles: ['Sales Manager'],
  status: 'Active',
  createdAt: '2026-10-01T00:00:00.000Z',
  mustChangePassword: false,
}

const product = {
  id: 'product-1',
  familyId: 'family-1',
  familyName: 'Sourdough',
  sku: 'SD-LOAF',
  name: 'Sourdough loaf',
  saleUnit: 'loaf',
  unitsPerSaleUnit: 1,
  price: 24000,
  availableQuantity: 0,
  lowStockThreshold: 10,
  stockState: 'out_of_stock' as const,
}

function renderSales(mode: 'sales' | 'credit' = 'sales', state = cloneSeed()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  render(
    <QueryClientProvider client={queryClient}>
      <SalesManagement
        mode={mode}
        state={state}
        currentUser={manager}
        salesLoading={false}
        salesError=""
        onRetrySales={vi.fn()}
        onSaleUpdated={vi.fn()}
        companyName="ANLI"
        companyLogoUrl=""
        customersAvailable
        onRetryCustomers={vi.fn()}
      />
    </QueryClientProvider>,
  )
}

function pendingOrder(id: string, createdAt: string, priority: Order['priority'] = 'Normal'): Order {
  return {
    id,
    reference: `ORD-${id}`,
    date: '2026-10-28',
    createdAt,
    customer: `Customer ${id}`,
    customerId: `CUSTOMER-${id}`,
    items: [],
    total: 24000,
    requestedDate: '2026-10-30',
    fulfilmentMethod: 'Pickup',
    destination: '',
    paymentTerms: 'Same-day',
    status: 'Pending',
    statusHistory: [],
    priority,
    priorityReason: priority === 'High' ? 'Urgent' : '',
    notes: '',
    paidAmount: 0,
    reserved: false,
  }
}

function creditSale(): Sale {
  return {
    id: 'credit-sale-1',
    date: '2026-10-28',
    customer: 'Saved customer',
    customerId: 'customer-1',
    product: 'Mango juice',
    quantity: 1,
    total: 24000,
    status: 'Pending',
    method: 'Cash',
    paymentTerms: 'Credit',
    reference: 'SAL-2026-000001',
    receiptNumber: 'SAL-2026-000001',
    dueDate: '',
    creditNeedsReview: true,
    lines: [],
  }
}

function currentKampalaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kampala',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  return `${parts.find(({ type }) => type === 'year')?.value}-${parts.find(({ type }) => type === 'month')?.value}-${parts.find(({ type }) => type === 'day')?.value}`
}

function bakerySale(lines: Array<{ variantId: string; packs: number }>): Sale {
  return {
    id: 'sale-this-week',
    date: currentKampalaDate(),
    customer: 'Bakery customer',
    product: lines.map(({ variantId }) => variantId).join(', '),
    quantity: lines.reduce((total, line) => total + line.packs, 0),
    total: 24000,
    status: 'Paid',
    method: 'Cash',
    reference: 'SAL-THIS-WEEK',
    lines: lines.map(({ variantId, packs }) => ({
      variantId,
      productCode: variantId,
      productName: variantId,
      packs,
      quantityPieces: packs,
      catalogPricePerPack: 1000,
      pricePerPack: 1000,
      lineTotal: packs * 1000,
    })),
  }
}

describe('sales stock guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    salesApi.listOrders.mockResolvedValue([])
    salesApi.listSalesOwners.mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('shows a no-stock warning and disables sale completion when no product is available', async () => {
    salesApi.listBakeryOrderCatalog.mockResolvedValue([product])
    renderSales()

    fireEvent.click(screen.getByRole('button', { name: /add sale/i }))
    const dialog = await screen.findByRole('dialog', { name: 'Record sale' })

    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Customer' }))
    const alerts = await screen.findAllByRole('alert')
    expect(alerts.some((alert) => /no sellable stock available/i.test(alert.textContent ?? ''))).toBe(true)
    expect((screen.getByRole('button', { name: 'Complete sale' }) as HTMLButtonElement).disabled).toBe(true)
    expect(dialog).toBeTruthy()
  })

  it('blocks quantities above available stock and enables a valid quantity', async () => {
    salesApi.listBakeryOrderCatalog.mockResolvedValue([
      { ...product, availableQuantity: 2 },
      { ...product, id: 'product-2', sku: 'RYE-LOAF', name: 'Rye loaf', availableQuantity: 4 },
    ])
    renderSales()
    fireEvent.click(screen.getByRole('button', { name: /add sale/i }))
    const dialog = await screen.findByRole('dialog', { name: 'Record sale' })
    const productPicker = screen.getByRole('combobox', { name: 'Bakery product' })
    fireEvent.focus(productPicker)
    fireEvent.change(productPicker, { target: { value: 'SD-LOAF' } })
    expect(await screen.findByRole('option', { name: /Sourdough loaf · SD-LOAF/ })).toBeTruthy()
    expect(screen.queryByRole('option', { name: /Rye loaf/ })).toBeNull()
    fireEvent.click(screen.getByRole('option', { name: /Sourdough loaf · SD-LOAF/ }))
    expect(dialog.textContent).toContain('SKU SD-LOAF · Available: 2 loaf')
    expect(dialog.textContent).not.toContain('Sales bonus')
    expect(screen.getByLabelText('Quantity (loaf)')).toBeTruthy()
    const quantity = dialog.querySelector('input[type="number"]')
    expect(quantity).not.toBeNull()
    const submit = screen.getByRole('button', { name: 'Complete sale' })

    fireEvent.change(quantity!, { target: { value: '3' } })
    await waitFor(() => expect(
      screen.getAllByRole('alert').some((alert) => /exceeds available stock/i.test(alert.textContent ?? '')),
    ).toBe(true))
    expect((submit as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(quantity!, { target: { value: '2' } })
    await waitFor(() => expect((submit as HTMLButtonElement).disabled).toBe(false))
  })

  it('adds a new product entry above existing sale lines', async () => {
    salesApi.listBakeryOrderCatalog.mockResolvedValue([{ ...product, availableQuantity: 5 }])
    renderSales()
    fireEvent.click(screen.getByRole('button', { name: /add sale/i }))
    await screen.findByRole('dialog', { name: 'Record sale' })

    const firstPicker = screen.getByRole('combobox', { name: 'Bakery product' })
    fireEvent.focus(firstPicker)
    fireEvent.change(firstPicker, { target: { value: 'SD-LOAF' } })
    fireEvent.click(await screen.findByRole('option', { name: /Sourdough loaf · SD-LOAF/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }))

    const productPickers = screen.getAllByRole('combobox', { name: 'Bakery product' }) as HTMLInputElement[]
    expect(productPickers).toHaveLength(2)
    expect(productPickers[0].value).toBe('')
    expect(productPickers[1].value).toContain('Sourdough loaf · SD-LOAF')
  })

  it('defaults to Pickup and submits an editable delivery fee and address in the total', async () => {
    salesApi.listBakeryOrderCatalog.mockResolvedValue([{ ...product, availableQuantity: 5 }])
    salesApi.createSale.mockResolvedValue({
      sale: {
        id: 'SALE-1',
        date: '2026-10-28',
        customer: 'Walk-in customer',
        product: 'Sourdough loaf',
        quantity: 1,
        total: 29000,
        status: 'Paid',
        method: 'Cash',
        paymentTerms: 'Paid now',
        reference: 'SAL-2026-000001',
        receiptNumber: 'SAL-2026-000001',
        fulfilmentMethod: 'Delivery',
        deliveryFee: 5000,
        deliveryAddress: 'Main Street, Central',
      },
      payments: [],
      replayed: false,
    })
    renderSales()
    fireEvent.click(screen.getByRole('button', { name: /add sale/i }))
    await screen.findByRole('dialog', { name: 'Record sale' })

    const pickup = screen.getByRole('radio', { name: /Pickup/ }) as HTMLInputElement
    expect(pickup.checked).toBe(true)
    expect(screen.queryByLabelText(/Delivery fee \(UGX\)/)).toBeNull()

    const productPicker = screen.getByRole('combobox', { name: 'Bakery product' })
    fireEvent.focus(productPicker)
    fireEvent.change(productPicker, { target: { value: 'SD-LOAF' } })
    fireEvent.click(await screen.findByRole('option', { name: /Sourdough loaf · SD-LOAF/ }))
    fireEvent.click(screen.getByRole('radio', { name: /Delivery/ }))

    const fee = screen.getByLabelText(/Delivery fee \(UGX\)/) as HTMLInputElement
    expect(fee.value).toBe('8000')
    expect((screen.getByLabelText('Initial payment (UGX)') as HTMLInputElement).value).toBe('32000')
    fireEvent.change(fee, { target: { value: '5000' } })
    fireEvent.change(screen.getByLabelText(/Delivery address \/ location/), { target: { value: 'Main Street, Central' } })
    expect((screen.getByLabelText('Initial payment (UGX)') as HTMLInputElement).value).toBe('29000')

    fireEvent.click(screen.getByRole('button', { name: 'Complete sale' }))
    await waitFor(() => expect(salesApi.createSale).toHaveBeenCalledWith(expect.objectContaining({
      fulfilmentMethod: 'Delivery',
      deliveryFee: 5000,
      deliveryAddress: 'Main Street, Central',
      initialPaymentAmount: 29000,
    })))
    expect((await screen.findAllByText('Delivery fee')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Main Street, Central')).toHaveLength(2)
  })

  it('lets a credit sale initial payment be cleared and manually re-entered', async () => {
    salesApi.listBakeryOrderCatalog.mockResolvedValue([{ ...product, availableQuantity: 5 }])
    salesApi.createSale.mockResolvedValue({
      sale: {
        id: 'SALE-CREDIT-1',
        date: currentKampalaDate(),
        customer: 'Saved customer',
        product: 'Sourdough loaf',
        quantity: 1,
        total: 24000,
        status: 'Pending',
        method: 'Cash',
        paymentTerms: 'Credit',
        reference: 'SAL-CREDIT-000001',
        receiptNumber: 'SAL-CREDIT-000001',
      },
      payments: [],
      replayed: false,
    })
    const state = cloneSeed()
    state.customers = [{
      id: 'customer-1',
      name: 'Saved customer',
      type: 'Business',
      phone: '',
      email: '',
      status: 'Active',
      purchases: 0,
    }]
    renderSales('sales', state)
    fireEvent.click(screen.getByRole('button', { name: /add sale/i }))
    await screen.findByRole('dialog', { name: 'Record sale' })
    expect((screen.getByLabelText('Initial payment (UGX)') as HTMLInputElement).value).toBe('0')

    const customer = screen.getByRole('combobox', { name: 'Customer' })
    fireEvent.focus(customer)
    fireEvent.click(await screen.findByRole('option', { name: 'Saved customer' }))

    const productPicker = screen.getByRole('combobox', { name: 'Bakery product' })
    fireEvent.focus(productPicker)
    fireEvent.change(productPicker, { target: { value: 'SD-LOAF' } })
    fireEvent.click(await screen.findByRole('option', { name: /Sourdough loaf · SD-LOAF/ }))
    fireEvent.change(screen.getByLabelText('Payment terms'), { target: { value: 'Credit' } })
    fireEvent.change(screen.getByLabelText('Credit due date'), { target: { value: currentKampalaDate() } })

    const initialPayment = screen.getByLabelText('Initial payment (UGX)') as HTMLInputElement
    expect(initialPayment.type).toBe('text')
    fireEvent.change(initialPayment, { target: { value: '' } })
    expect(initialPayment.value).toBe('')
    fireEvent.change(initialPayment, { target: { value: '12000' } })

    fireEvent.click(screen.getByRole('button', { name: 'Complete sale' }))
    await waitFor(() => expect(salesApi.createSale).toHaveBeenCalledWith(expect.objectContaining({
      paymentTerms: 'Credit',
      initialPaymentAmount: 12000,
    })))
  })

  it('shows only one pending order and prioritizes a high-priority order', async () => {
    salesApi.listBakeryOrderCatalog.mockResolvedValue([])
    salesApi.listOrders.mockResolvedValue([
      pendingOrder('oldest', '2026-10-20T08:00:00.000Z'),
      pendingOrder('normal', '2026-10-28T08:00:00.000Z'),
      pendingOrder('urgent', '2026-10-29T08:00:00.000Z', 'High'),
    ])
    renderSales()

    const orders = await screen.findByRole('list', { name: 'Pending order requiring attention' })
    await waitFor(() => expect(screen.getByText('3')).toBeTruthy())
    expect(orders.querySelectorAll('li')).toHaveLength(1)
    expect(orders.textContent).toContain('ORD-urgent')
    expect(orders.textContent).toContain('High priority')
    expect(orders.textContent).not.toContain('ORD-oldest')
  })

  it('previews the two top-selling SKUs and shows all active stock states in the dialog', async () => {
    const stocked = {
      ...product,
      id: 'stocked-variant',
      sku: 'STOCKED',
      name: 'Stocked loaf',
      availableQuantity: 15,
      lowStockThreshold: 10,
      stockState: 'stocked' as const,
    }
    const low = {
      ...product,
      id: 'low-variant',
      sku: 'LOW',
      name: 'Low loaf',
      availableQuantity: 5,
      lowStockThreshold: 10,
      stockState: 'low_stock' as const,
    }
    const out = {
      ...product,
      id: 'out-variant',
      sku: 'OUT',
      name: 'Out loaf',
      availableQuantity: 0,
      stockState: 'out_of_stock' as const,
    }
    salesApi.listBakeryOrderCatalog.mockResolvedValue([low, out, stocked])
    const state = {
      ...cloneSeed(),
      sales: [bakerySale([
        { variantId: low.id, packs: 5 },
        { variantId: out.id, packs: 20 },
        { variantId: stocked.id, packs: 8 },
      ])],
    }
    renderSales('sales', state)

    const topSellers = await screen.findByRole('list', { name: 'Top-selling bakery products this week' })
    await waitFor(() => expect(topSellers.querySelectorAll('li')).toHaveLength(2))
    expect(topSellers.textContent).toContain('Out loaf')
    expect(topSellers.textContent).toContain('Stocked loaf')
    expect(topSellers.textContent).not.toContain('Low loaf')

    fireEvent.click(screen.getByRole('button', { name: 'See all' }))
    const dialog = await screen.findByRole('dialog', { name: 'Bakery stock availability' })
    expect(dialog.textContent).toContain('Stocked loaf')
    expect(dialog.textContent).toContain('Low stock at 10 loaf')
    fireEvent.click(screen.getByRole('tab', { name: /Low stock/ }))
    expect(dialog.textContent).toContain('Low loaf')
    expect(dialog.textContent).not.toContain('Out loaf')
    fireEvent.click(screen.getByRole('tab', { name: /Out of stock/ }))
    expect(dialog.textContent).toContain('Out loaf')
    expect(dialog.textContent).not.toContain('Low loaf')
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Bakery stock availability' })).toBeNull())
  })

  it('shows the oldest pending order when none has high priority', async () => {
    salesApi.listBakeryOrderCatalog.mockResolvedValue([])
    salesApi.listOrders.mockResolvedValue([
      pendingOrder('newer', '2026-10-28T08:00:00.000Z'),
      pendingOrder('oldest', '2026-10-20T08:00:00.000Z'),
    ])
    renderSales()

    const orders = await screen.findByRole('list', { name: 'Pending order requiring attention' })
    await waitFor(() => expect(screen.getByText('2')).toBeTruthy())
    expect(orders.querySelectorAll('li')).toHaveLength(1)
    expect(orders.textContent).toContain('ORD-oldest')
    expect(orders.textContent).not.toContain('ORD-newer')
  })

  it('groups credit sale history actions in a three-dot menu that closes outside', async () => {
    const sale = creditSale()
    const state = { ...cloneSeed(), sales: [sale] }
    renderSales('credit', state)

    fireEvent.click(await screen.findByRole('button', { name: `Actions for credit sale ${sale.reference}` }))

    const menu = screen.getByRole('menu', { name: `Actions for credit sale ${sale.reference}` })
    expect(menu).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'View invoice' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Review credit details' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Record payment' })).toBeTruthy()

    fireEvent.pointerDown(document.body)
    await waitFor(() => expect(screen.queryByRole('menu', { name: `Actions for credit sale ${sale.reference}` })).toBeNull())
  })

  it('titles a credit sale receipt as an invoice', async () => {
    const sale = creditSale()
    const seed = cloneSeed()
    const state = {
      ...seed,
      companyProfile: {
        ...seed.companyProfile,
        mobileMoneyPayments: {
          mtnMomo: { paymentNumber: '+256 700 000 000', merchantCode: 'MTN-123', active: true },
          airtelMoney: { paymentNumber: '+256 750 000 000', merchantCode: '', active: true },
        },
      },
      sales: [sale],
    }
    renderSales('credit', state)

    fireEvent.click(await screen.findByRole('button', { name: `Actions for credit sale ${sale.reference}` }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'View invoice' }))

    expect(await screen.findByRole('heading', { name: 'Invoice' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Mobile Money payment options' })).toBeTruthy()
    const printReceipt = document.querySelector('.sale-receipt-print')
    expect(printReceipt?.textContent).toContain('+256 700 000 000')
    expect(printReceipt?.textContent).toContain('After making payment, please call to confirm it was received and approved.')
  })

  it('shows an invoice action for an unpaid sale', async () => {
    const sale = creditSale()
    const state = { ...cloneSeed(), sales: [sale] }

    renderSales('sales', state)
    expect(await screen.findByRole('button', { name: `View invoice ${sale.reference}` })).toBeTruthy()
    expect(screen.queryByRole('button', { name: `View receipt ${sale.reference}` })).toBeNull()
  })

  it('shows a receipt action for a fully paid sale', async () => {
    const sale = creditSale()
    const seed = cloneSeed()
    const state = {
      ...seed,
      companyProfile: {
        ...seed.companyProfile,
        mobileMoneyPayments: {
          mtnMomo: { paymentNumber: '+256 700 000 000', merchantCode: 'MTN-123', active: true },
          airtelMoney: { paymentNumber: '', merchantCode: '', active: false },
        },
      },
      sales: [sale],
      payments: [{
        id: 'payment-credit-sale-2',
        saleId: sale.id,
        amount: sale.total,
        date: sale.date,
        method: 'Cash' as const,
        recordedAt: sale.date,
      }],
    }

    renderSales('sales', state)
    fireEvent.click(await screen.findByRole('button', { name: `View receipt ${sale.reference}` }))
    expect(screen.queryByRole('button', { name: `View invoice ${sale.reference}` })).toBeNull()
    expect(await screen.findByRole('region', { name: 'Mobile Money payment options' })).toBeTruthy()
  })

  it('shows the receipt action for a fully paid credit sale', async () => {
    const sale = creditSale()
    const state = {
      ...cloneSeed(),
      sales: [sale],
      payments: [{
        id: 'payment-credit-sale-1',
        saleId: sale.id,
        amount: sale.total,
        date: sale.date,
        method: 'Cash' as const,
        recordedAt: sale.date,
      }],
    }

    renderSales('credit', state)
    fireEvent.click(screen.getByRole('button', { name: /Settled/ }))
    fireEvent.click(await screen.findByRole('button', { name: `Actions for credit sale ${sale.reference}` }))

    expect(screen.getByRole('menuitem', { name: 'View receipt' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'View invoice' })).toBeNull()
  })

  it('animates monetary KPIs on the Sales and Credit Sales pages', () => {
    const frames = new Map<number, FrameRequestCallback>()
    let nextFrame = 0
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      const frame = ++nextFrame
      frames.set(frame, callback)
      return frame
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((frame) => {
      frames.delete(frame)
    })
    const advanceFrame = (timestamp: number) => {
      act(() => {
        const callbacks = [...frames.values()]
        frames.clear()
        callbacks.forEach((callback) => callback(timestamp))
      })
    }

    const sale = { ...creditSale(), date: currentKampalaDate() }
    const state = { ...cloneSeed(), sales: [sale] }
    renderSales('sales', state)

    const salesToday = () =>
      screen.getByText('Sales today').parentElement?.parentElement?.textContent?.replace(/\s/g, '') ?? ''
    const outstandingBalance = () =>
      screen.getByText('Outstanding balance').parentElement?.textContent?.replace(/\s/g, '') ?? ''
    expect(salesToday()).toContain(money(0).replace(/\s/g, ''))
    expect(outstandingBalance()).toContain(money(0).replace(/\s/g, ''))
    advanceFrame(0)
    advanceFrame(900)
    expect(salesToday()).toContain(money(sale.total).replace(/\s/g, ''))
    expect(outstandingBalance()).toContain(money(sale.total).replace(/\s/g, ''))

    cleanup()
    renderSales('credit', state)
    const outstandingCredit = () =>
      screen.getByText('Outstanding credit').parentElement?.textContent?.replace(/\s/g, '') ?? ''
    expect(outstandingCredit()).toContain(money(0).replace(/\s/g, ''))
    advanceFrame(0)
    advanceFrame(900)
    expect(outstandingCredit()).toContain(money(sale.total).replace(/\s/g, ''))
  })
})
