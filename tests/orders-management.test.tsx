import { act, cleanup, render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OrdersManagement from '@/components/orders-management'
import { cloneSeed, money, type Order } from '@/lib/erp'
import type { OrderPaymentRecord, StorefrontOrderRequest, UserAccount } from '@/lib/user-api'

const ordersApi = vi.hoisted(() => ({
  listOrders: vi.fn(),
  getOrderDetails: vi.fn(),
  listBakeryOrderCatalog: vi.fn(),
  listBakeryPreorderDemand: vi.fn(),
  listStorefrontOrderRequests: vi.fn(),
  listStorefrontOrderRequestHistory: vi.fn(),
  decideStorefrontOrderRequest: vi.fn(),
  retryStorefrontOrderRequestAcknowledgement: vi.fn(),
  retryStorefrontOrderRequestDeclineEmail: vi.fn(),
  confirmOrder: vi.fn(),
  createOrder: vi.fn(),
  allocateBakeryOrderStock: vi.fn(),
  updateOrder: vi.fn(),
}))

vi.mock('@/lib/user-api', () => ({
  archiveOrder: vi.fn(),
  allocateBakeryOrderStock: ordersApi.allocateBakeryOrderStock,
  changeOrderStatus: vi.fn(),
  confirmOrder: ordersApi.confirmOrder,
  createOrder: ordersApi.createOrder,
  fulfillOrder: vi.fn(),
  getOrderDetails: ordersApi.getOrderDetails,
  importLegacyOrders: vi.fn(),
  listOrders: ordersApi.listOrders,
  listBakeryOrderCatalog: ordersApi.listBakeryOrderCatalog,
  listBakeryPreorderDemand: ordersApi.listBakeryPreorderDemand,
  listStorefrontOrderRequestHistory: ordersApi.listStorefrontOrderRequestHistory,
  listStorefrontOrderRequests: ordersApi.listStorefrontOrderRequests,
  decideStorefrontOrderRequest: ordersApi.decideStorefrontOrderRequest,
  retryStorefrontOrderRequestAcknowledgement: ordersApi.retryStorefrontOrderRequestAcknowledgement,
  retryStorefrontOrderRequestDeclineEmail: ordersApi.retryStorefrontOrderRequestDeclineEmail,
  recordOrderPayment: vi.fn(),
  restoreOrder: vi.fn(),
  updateOrder: ordersApi.updateOrder,
}))

const manager: UserAccount = {
  id: 'sales-manager-1',
  name: 'Sales Manager',
  email: 'sales@example.test',
  roles: ['Sales Manager'],
  status: 'Active',
  createdAt: '2026-10-01T00:00:00.000Z',
  mustChangePassword: false,
}

function createOrderRecord(id: string, status: Order['status'], total: number, overrides: Partial<Order> = {}): Order {
  return {
    id,
    reference: `ORD-${id}`,
    date: '2026-10-23',
    createdAt: '2026-10-23T10:00:00.000Z',
    customer: 'Saved Customer',
    customerId: 'C-100',
    items: [{ id: `${id}-line`, product: 'Sourdough loaf', variantId: 'variant-1', quantity: 2, unitPrice: total / 2, lineTotal: total, saleUnit: 'loaf', unitsPerSaleUnit: 1 }],
    total,
    requestedDate: '2026-10-24',
    fulfilmentMethod: 'Delivery',
    destination: 'Kampala',
    paymentTerms: 'Same-day',
    status,
    statusHistory: [{ status, type: status.toLowerCase(), at: '2026-10-23T10:00:00.000Z' }],
    priority: 'Normal',
    notes: '',
    paidAmount: 0,
    reserved: ['Confirmed', 'In progress', 'Ready'].includes(status),
    ...overrides,
  }
}

function renderOrders() {
  const state = { ...cloneSeed(), orders: [] }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OrdersManagement
        state={state}
        currentUser={manager}
        customersLoaded
        customersApiLoaded
        customerLoadError=""
        onRetryCustomers={vi.fn()}
        onStateChange={vi.fn()}
      />
    </QueryClientProvider>,
  )
}

function renderOrdersForUser(currentUser: UserAccount) {
  const state = { ...cloneSeed(), orders: [] }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OrdersManagement
        state={state}
        currentUser={currentUser}
        customersLoaded
        customersApiLoaded
        customerLoadError=""
        onRetryCustomers={vi.fn()}
        onStateChange={vi.fn()}
      />
    </QueryClientProvider>,
  )
}

describe('orders-management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ordersApi.listBakeryOrderCatalog.mockResolvedValue([])
    ordersApi.listBakeryPreorderDemand.mockResolvedValue([])
    ordersApi.listStorefrontOrderRequests.mockResolvedValue(websiteQueue([]))
    ordersApi.listStorefrontOrderRequestHistory.mockResolvedValue({ requests: [], page: 1, limit: 25, total: 0, totalPages: 0 })
    ordersApi.retryStorefrontOrderRequestAcknowledgement.mockResolvedValue({ emailStatus: 'sent' })
    ordersApi.retryStorefrontOrderRequestDeclineEmail.mockResolvedValue({ emailStatus: 'sent' })
    ordersApi.decideStorefrontOrderRequest.mockImplementation(async (_id: string, decision: { action: string }) => ({
      request: { ...websiteRequest, status: decision.action === 'accept' ? 'accepted' : decision.action === 'decline' ? 'declined' : 'clarification_requested', orderId: 'website-order-1', orderNumber: 'ORD-WEB-000001' },
      orderId: 'website-order-1',
      orderNumber: 'ORD-WEB-000001',
      declineEmailStatus: decision.action === 'decline' ? 'sent' : undefined,
      replayed: false,
    }))
    ordersApi.confirmOrder.mockImplementation(async (id: string, promisedDate?: string) => ({
      ...orderRecords.find((order) => order.id === id)!,
      status: 'Confirmed',
      promisedDate,
    }))
    ordersApi.getOrderDetails.mockImplementation(async (id: string) => ({
      order: orderRecords.find((order) => order.id === id)!,
      payments: [{
        id: 'PAY-1',
        orderId: id,
        amount: 12000,
        date: '2026-10-23',
        method: 'Cash',
        txnID: 'TX-1',
      } satisfies OrderPaymentRecord],
    }))
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  const orderRecords = [
    createOrderRecord('PENDING-1', 'Pending', 50000, { paidAmount: 10000 }),
    createOrderRecord('PROGRESS-1', 'In progress', 70000),
    createOrderRecord('READY-1', 'Ready', 80000),
    createOrderRecord('COMPLETE-1', 'Completed', 100000),
    createOrderRecord('CANCELLED-1', 'Cancelled', 20000),
  ]
  const websiteRequest: StorefrontOrderRequest = {
    id: 'website-request-1',
    reference: 'WEB-2026-AB12',
    customer: { name: 'Guest Customer', email: 'guest@example.test', phone: '+256 700 123456' },
    items: [{ variantId: 'variant-1', sku: 'BREAD-01', productName: 'Sourdough loaf', variantName: 'Large', saleUnit: 'loaf', quantity: 2, unitPrice: 25000, lineTotal: 50000 }],
    fulfilmentMethod: 'Delivery',
    destination: '12 Bakery Lane, Kampala',
    requestedDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    requestedTime: '9:00 – 11:00',
    subtotal: 50000,
    deliveryFee: 8000,
    minimumDeliveryFee: 8000,
    total: 58000,
    status: 'pending',
    history: [{ type: 'submitted', at: new Date().toISOString() }],
    emailStatus: 'sent',
    emailAttempts: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  const websiteQueue = (requests: StorefrontOrderRequest[], total = requests.length, reviewCount = requests.filter((request) => request.status === 'pending' || request.status === 'clarification_requested').length, page = 1) => ({
    requests,
    page,
    limit: 50,
    total,
    totalPages: Math.ceil(total / 50),
    reviewCount,
  })

  it('summarizes KPI cards from the orders loaded through the server API', async () => {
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
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    renderOrders()

    await waitFor(() => expect(screen.getByText('Order history')).toBeTruthy())
    const summary = screen.getByLabelText('Order summary from backend')
    await waitFor(() => expect(within(summary).getByText(/Based on 5 orders loaded from the server/)).toBeTruthy())
    expect(within(summary).getByText('Total orders')).toBeTruthy()
    expect(within(summary).getByText('Pending confirmation')).toBeTruthy()
    expect(within(summary).getByText('In progress')).toBeTruthy()
    expect(within(summary).getByText('Ready for fulfilment')).toBeTruthy()
    expect(within(summary).getByText('Completed order value')).toBeTruthy()
    expect(within(summary).getByText('Open order balance')).toBeTruthy()
    const pendingCard = within(summary).getByText('Pending confirmation').closest('article')
    expect(pendingCard && within(pendingCard).getByText('1')).toBeTruthy()
    expect(summary.textContent?.replace(/\s/g, '')).toContain(money(0).replace(/\s/g, ''))

    act(() => {
      const callbacks = [...frames.values()]
      frames.clear()
      callbacks.forEach((callback) => callback(0))
    })
    act(() => {
      const callbacks = [...frames.values()]
      frames.clear()
      callbacks.forEach((callback) => callback(900))
    })

    const summaryText = summary.textContent?.replace(/\s/g, '')
    expect(summaryText).toContain(money(100000).replace(/\s/g, ''))
    expect(summaryText).toContain(money(190000).replace(/\s/g, ''))
  })

  it('reviews a separate website request and requires explicit availability confirmation before conversion', async () => {
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    ordersApi.listStorefrontOrderRequests.mockResolvedValue(websiteQueue([websiteRequest]))
    renderOrders()

    const requestsTab = await screen.findByRole('button', { name: 'Website requests (1)' })
    fireEvent.click(requestsTab)
    expect(await screen.findByText('WEB-2026-AB12')).toBeTruthy()
    expect(screen.getByText(/Estimated total from minimum fee:/).textContent).toContain(money(58000))
    fireEvent.click(screen.getByRole('button', { name: 'Review availability and accept' }))
    const deliveryFee = screen.getByLabelText(/Confirmed delivery fee \(UGX\)/i) as HTMLInputElement
    expect(deliveryFee.value).toBe('8000')
    fireEvent.change(deliveryFee, { target: { value: '12000' } })
    expect((screen.getByLabelText(/Confirmed total \(UGX\)/i) as HTMLInputElement).value).toBe('62000')
    const accept = screen.getByRole('button', { name: 'Accept and create order' }) as HTMLButtonElement
    expect(accept.disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /confirmed product availability/i }))
    fireEvent.click(accept)

    await waitFor(() => expect(ordersApi.decideStorefrontOrderRequest).toHaveBeenCalledWith(
      'website-request-1',
      expect.objectContaining({ action: 'accept', fulfilmentMethod: 'Delivery', deliveryFee: 12000, confirmedTotal: 62000, availabilityConfirmed: true }),
    ))
    expect(await screen.findByText(/Accepted and converted to ORD-WEB-000001/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open ORD-WEB-000001' })).toBeTruthy()
  })

  it('paginates the oldest-first review queue and reports the global review count', async () => {
    const nextRequest = { ...websiteRequest, id: 'website-request-next', reference: 'WEB-2026-NEXT' }
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    ordersApi.listStorefrontOrderRequests.mockImplementation(async (page = 1) =>
      page === 1
        ? websiteQueue([websiteRequest], 60, 60)
        : websiteQueue([nextRequest], 60, 60, 2),
    )
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Website requests (60)' }))
    expect(await screen.findByText('WEB-2026-AB12')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('WEB-2026-NEXT')).toBeTruthy()
    expect(ordersApi.listStorefrontOrderRequests).toHaveBeenLastCalledWith(2, 50)
  })

  it('shows accepted and declined requests in searchable website history', async () => {
    const acceptedRequest: StorefrontOrderRequest = {
      ...websiteRequest,
      status: 'accepted',
      orderId: 'website-order-1',
      orderNumber: 'ORD-WEB-000001',
      history: [...websiteRequest.history, { type: 'accepted', at: '2026-12-14T10:00:00.000Z', note: 'Availability confirmed.' }],
    }
    const declinedRequest: StorefrontOrderRequest = {
      ...websiteRequest,
      id: 'website-request-2',
      reference: 'WEB-2026-CD34',
      status: 'declined',
      declineEmailStatus: 'sent',
      history: [...websiteRequest.history, { type: 'declined', at: '2026-12-13T10:00:00.000Z', note: 'No capacity.' }],
    }
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    ordersApi.listStorefrontOrderRequestHistory.mockResolvedValue({
      requests: [acceptedRequest, declinedRequest],
      page: 1,
      limit: 25,
      total: 2,
      totalPages: 1,
    })
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Website requests' }))
    fireEvent.click(screen.getByRole('button', { name: 'History' }))
    expect(await screen.findByText('WEB-2026-AB12')).toBeTruthy()
    expect(screen.getByText('WEB-2026-CD34')).toBeTruthy()
    expect(screen.getByText('accepted')).toBeTruthy()
    expect(screen.getByText('declined')).toBeTruthy()
    expect(screen.getAllByText('Acknowledgement: sent')).toHaveLength(2)
    expect(screen.getByText('Rejection: sent')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open ORD-WEB-000001' })).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'View' })[0])
    expect(await screen.findByText(/Availability confirmed\./)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Decision'), { target: { value: 'declined' } })
    fireEvent.change(screen.getByLabelText('Search reference, customer or order'), { target: { value: 'WEB-2026' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(ordersApi.listStorefrontOrderRequestHistory).toHaveBeenLastCalledWith({
      status: 'declined',
      search: 'WEB-2026',
      from: '',
      to: '',
      page: 1,
      limit: 25,
    }))
  })

  it.each(['pending', 'failed'] as const)('allows staff to retry a %s acknowledgement', async (emailStatus) => {
    const request = { ...websiteRequest, emailStatus, emailAttempts: emailStatus === 'failed' ? 1 : 0 }
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    ordersApi.listStorefrontOrderRequests.mockResolvedValue(websiteQueue([request]))
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Website requests (1)' }))
    expect(await screen.findByText('WEB-2026-AB12')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retry acknowledgement' })).toBeTruthy()
    if (emailStatus === 'pending') {
      expect(screen.getByText(/pending delivery/)).toBeTruthy()
    } else {
      expect(screen.getByText(/email failed after 1 attempt/)).toBeTruthy()
    }

    fireEvent.click(screen.getByRole('button', { name: 'Retry acknowledgement' }))
    await waitFor(() => expect(ordersApi.retryStorefrontOrderRequestAcknowledgement).toHaveBeenCalledWith('website-request-1'))
  })

  it('emails the customer when a website request is declined', async () => {
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    ordersApi.listStorefrontOrderRequests.mockResolvedValue(websiteQueue([websiteRequest]))
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Website requests (1)' }))
    fireEvent.change(await screen.findByLabelText(/sent to customer when declining/i), {
      target: { value: 'We are fully booked for that date.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Decline request' }))

    await waitFor(() => expect(ordersApi.decideStorefrontOrderRequest).toHaveBeenCalledWith(
      'website-request-1',
      { action: 'decline', note: 'We are fully booked for that date.' },
    ))
    expect(await screen.findByText('Request declined and customer notified by email.')).toBeTruthy()
  })

  it('allows staff to retry a failed rejection email', async () => {
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    ordersApi.listStorefrontOrderRequests.mockResolvedValue(websiteQueue([{
      ...websiteRequest,
      status: 'declined',
      declineEmailStatus: 'failed',
      declineEmailAttempts: 1,
      history: [...websiteRequest.history, { type: 'declined', at: new Date().toISOString(), note: 'No capacity' }],
    }]))
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Website requests' }))
    expect(await screen.findByRole('button', { name: 'Retry rejection email' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry rejection email' }))

    await waitFor(() => expect(ordersApi.retryStorefrontOrderRequestDeclineEmail).toHaveBeenCalledWith('website-request-1'))
  })

  it('does not expose the website request queue to roles without request-review access', async () => {
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    renderOrdersForUser({
      ...manager,
      id: 'inventory-user',
      roles: ['Inventory Manager'],
    })

    await waitFor(() => expect(screen.getByText('Order history')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /Website requests/ })).toBeNull()
    expect(ordersApi.listStorefrontOrderRequests).not.toHaveBeenCalled()
  })

  it('shows detailed payment and status history for an order', async () => {
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for ORD-PENDING-1' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'View details' }))

    const dialog = await screen.findByRole('dialog', { name: 'ORD-PENDING-1' })
    expect(await within(dialog).findByText('Payment history')).toBeTruthy()
    expect(within(dialog).getByText('TX-1')).toBeTruthy()
    expect(within(dialog).getByText('pending')).toBeTruthy()
    expect(ordersApi.getOrderDetails).toHaveBeenCalledWith('PENDING-1')
  })

  it('opens order actions from the three-dot menu and closes it on outside click', async () => {
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for ORD-PENDING-1' }))

    expect(screen.getByRole('menu', { name: 'Actions for ORD-PENDING-1' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Edit order' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Confirm' })).toBeTruthy()

    fireEvent.pointerDown(document.body)
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Actions for ORD-PENDING-1' })).toBeNull())
  })

  it('prefills and includes an edited delivery fee in the estimated order total', async () => {
    const editableOrder = createOrderRecord('PENDING-1', 'Pending', 58000, {
      deliveryFee: 8000,
      items: [{ id: 'PENDING-1-line', product: 'Sourdough loaf', variantId: 'variant-1', quantity: 2, unitPrice: 25000, lineTotal: 50000, saleUnit: 'loaf', unitsPerSaleUnit: 1 }],
    })
    ordersApi.listOrders.mockResolvedValue([editableOrder])
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for ORD-PENDING-1' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit order' }))

    const dialog = await screen.findByRole('dialog', { name: 'Edit ORD-PENDING-1' })
    const deliveryFee = within(dialog).getByLabelText(/Delivery fee \(UGX\)/i) as HTMLInputElement
    expect(deliveryFee.value).toBe('8000')
    expect(within(dialog).getByText(/Estimated total:/).textContent).toContain(money(58000))

    fireEvent.change(deliveryFee, { target: { value: '12000' } })
    expect(within(dialog).getByText(/Estimated total:/).textContent).toContain(money(62000))
  })

  it('keeps the delivery-fee field visible and zeroed for pickup orders', async () => {
    const pickupOrder = createOrderRecord('PENDING-1', 'Pending', 50000, {
      fulfilmentMethod: 'Pickup',
      deliveryFee: 0,
    })
    ordersApi.listOrders.mockResolvedValue([pickupOrder])
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for ORD-PENDING-1' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit order' }))

    const dialog = await screen.findByRole('dialog', { name: 'Edit ORD-PENDING-1' })
    const deliveryFee = within(dialog).getByLabelText(/Delivery fee \(UGX\)/i) as HTMLInputElement
    expect(deliveryFee.value).toBe('0')
    expect(deliveryFee.disabled).toBe(true)
    expect(within(dialog).getByText('Pickup orders do not have a delivery fee.')).toBeTruthy()
  })

  it('keeps the mobile order action sheet open while a menu button is tapped', async () => {
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Process ORD-PENDING-1 on mobile' }))

    const menu = screen.getByRole('menu', { name: 'Process ORD-PENDING-1' })
    const editButton = within(menu).getByRole('button', { name: 'Edit order' })
    fireEvent.pointerDown(editButton)

    expect(menu.isConnected).toBe(true)
    fireEvent.click(editButton)
    expect(await screen.findByRole('dialog', { name: 'Edit ORD-PENDING-1' })).toBeTruthy()
  })

  it('lets users clear and type a whole-number quantity in the order form', async () => {
    ordersApi.listOrders.mockResolvedValue(orderRecords)
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Create order' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create order' })
    const quantity = dialog.querySelector('input[type="number"]')
    expect(quantity).not.toBeNull()

    fireEvent.change(quantity!, { target: { value: '' } })
    expect((quantity as HTMLInputElement).value).toBe('')
    fireEvent.change(quantity!, { target: { value: '12' } })
    expect((quantity as HTMLInputElement).value).toBe('12')
  })

  it('defaults future-fulfilment orders to editable credit terms with that date as the due date', async () => {
    ordersApi.listOrders.mockResolvedValue([])
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Create order' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create order' })
    const paymentTerms = within(dialog).getByLabelText('Payment terms') as HTMLSelectElement
    const fulfilmentDate = within(dialog).getByLabelText('Requested fulfilment date') as HTMLInputElement

    expect(paymentTerms.value).toBe('Same-day')

    fireEvent.change(fulfilmentDate, { target: { value: '2099-12-30' } })

    expect(paymentTerms.value).toBe('Credit')
    expect((within(dialog).getByLabelText('Credit due date') as HTMLInputElement).value).toBe('2099-12-30')

    fireEvent.change(paymentTerms, { target: { value: 'Same-day' } })
    fireEvent.change(fulfilmentDate, { target: { value: '2099-12-31' } })

    expect(paymentTerms.value).toBe('Same-day')
    expect(within(dialog).queryByLabelText('Credit due date')).toBeNull()
  })

  it('offers bakery SKU preorder lines without showing legacy beverage products', async () => {
    ordersApi.listOrders.mockResolvedValue([])
    ordersApi.listBakeryOrderCatalog.mockResolvedValue([{
      id: 'VARIANT-1',
      familyId: 'FAMILY-1',
      familyName: 'Sourdough',
      sku: 'SD-LOAF',
      name: 'Sourdough loaf',
      saleUnit: 'loaf',
      unitsPerSaleUnit: 1,
      price: 12000,
      availableQuantity: 0,
      lowStockThreshold: 10,
      stockState: 'out_of_stock',
    }])
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Create order' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create order' })
    fireEvent.change(within(dialog).getByLabelText('Fulfillment type'), { target: { value: 'preorder' } })
    const product = within(dialog).getByLabelText('Product')
    await waitFor(() => expect(product.textContent).toContain('SD-LOAF'))
    fireEvent.change(product, { target: { value: 'VARIANT-1' } })

    expect(await within(dialog).findByText(/Production capacity and the promised date are reviewed before confirmation/)).toBeTruthy()
    expect(within(dialog).getByLabelText('Quantity (loaf)')).toBeTruthy()
  })

  it('lets marketing managers create orders but hides processing actions', async () => {
    ordersApi.listOrders.mockResolvedValue([createOrderRecord('PENDING-1', 'Pending', 50000)])
    renderOrdersForUser({ ...manager, name: 'Marketing Manager', roles: ['Marketing Manager'] })

    expect(await screen.findByRole('button', { name: 'Create order' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for ORD-PENDING-1' }))
    expect(screen.queryByRole('menuitem', { name: 'Confirm' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Edit order' })).toBeNull()
  })

  it('shows processing actions to sales managers', async () => {
    ordersApi.listOrders.mockResolvedValue([createOrderRecord('PENDING-1', 'Pending', 50000)])
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for ORD-PENDING-1' }))
    expect(screen.getByRole('menuitem', { name: 'Confirm' })).toBeTruthy()
  })

  it('lets staff allocate available stock to an existing preorder and reports partial allocation', async () => {
    const preorder = createOrderRecord('PREORDER-ALLOC-1', 'In progress', 50000, {
      fulfillmentMode: 'preorder',
      reserved: false,
    })
    ordersApi.listOrders.mockResolvedValue([preorder])
    ordersApi.allocateBakeryOrderStock.mockResolvedValue({
      order: preorder,
      allocation: {
        orderId: preorder.id,
        orderNumber: preorder.reference,
        fulfillmentMode: 'preorder',
        status: 'In progress',
        allocatedQuantity: 1,
        fullyReserved: false,
        newlyAllocatedQuantity: 1,
      },
    })
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for ORD-PREORDER-ALLOC-1' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Allocate available stock' }))

    await waitFor(() => expect(ordersApi.allocateBakeryOrderStock).toHaveBeenCalledWith(preorder.id))
    expect((await screen.findByRole('status')).textContent).toContain(
      'Some available stock was allocated to ORD-PREORDER-ALLOC-1; additional eligible stock is still needed.',
    )
  })

  it('requires staff to review and set a promised date before confirming a preorder', async () => {
    const promisedDate = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
    const preorder = createOrderRecord('PREORDER-1', 'Pending', 32000, {
      fulfillmentMode: 'preorder',
      requestedDate: promisedDate,
    })
    ordersApi.listOrders.mockResolvedValue([preorder])
    renderOrders()

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for ORD-PREORDER-1' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Review and confirm date' }))
    const dialog = await screen.findByRole('heading', { name: 'Review preorder date' })
    expect(dialog).toBeTruthy()
    const dateInput = screen.getByLabelText('Promised fulfilment date')
    fireEvent.change(dateInput, { target: { value: promisedDate } })
    fireEvent.click(screen.getByRole('button', { name: 'Accept preorder' }))

    fireEvent.change(screen.getByLabelText('Capacity review note'), { target: { value: 'Reviewed the production plan and confirmed a feasible slot.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Accept preorder' }))

    await waitFor(() => expect(ordersApi.confirmOrder).toHaveBeenCalledWith('PREORDER-1', promisedDate, 'Reviewed the production plan and confirmed a feasible slot.'))
  })
})
