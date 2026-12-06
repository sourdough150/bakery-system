import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSale, getCreditCustomerStatement, getCreditReminderSettings, listNotifications, listSalesOwners, markAllNotificationsRead, markNotificationRead, updateCreditReminderSettings, updateCreditSale } from '@/lib/user-api'
import type { Sale, SalePayment } from '@/lib/erp'

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response
}

afterEach(() => vi.unstubAllGlobals())

const saleResponse = {
  id: 'SERVER-SALE',
  receiptNumber: 'SAL-2026-000001',
  receiptYear: 2026,
  receiptSequence: 1,
  createdByName: 'Sales Clerk',
  customerId: 'C-100',
  customer: { name: 'Saved customer', phone: '+256700000000' },
  company: { name: 'Example Ltd', email: 'info@example.test' },
  date: '2026-10-23',
  lines: [{
    variantId: '507f1f77bcf86cd799439013',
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
  total: 32000,
  fulfilmentMethod: 'Delivery' as const,
  deliveryFee: 8000,
  deliveryAddress: 'Main Street, Central',
  paidAmount: 32000,
  paymentTerms: 'Paid now' as const,
  payments: [{
    id: 'PAY-1',
    saleId: 'SERVER-SALE',
    amount: 32000,
    date: '2026-10-23',
    method: 'Cash' as const,
    createdAt: '2026-10-23T10:00:00.000Z',
  }],
  createdAt: '2026-10-23T10:00:00.000Z',
}

describe('sales API client', () => {
  it('returns only a server-confirmed receipt and sends the idempotency key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ sale: saleResponse, payments: saleResponse.payments }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const input = {
      customerId: 'C-100',
      lines: [{ variantId: saleResponse.lines[0].variantId, packs: 2 }],
      fulfilmentMethod: 'Delivery' as const,
      deliveryFee: 8000,
      deliveryAddress: 'Main Street, Central',
      paymentTerms: 'Paid now' as const,
      initialPaymentAmount: 32000,
      initialPaymentMethod: 'Cash' as const,
      idempotencyKey: 'SALE-RETRY-1',
    }

    const result = await createSale(input)
    expect(result.sale.receiptNumber).toBe('SAL-2026-000001')
    expect(result.sale.createdByName).toBe('Sales Clerk')
    expect(result.sale.lines).toHaveLength(1)
    expect(result.sale.fulfilmentMethod).toBe('Delivery')
    expect(result.sale.deliveryFee).toBe(8000)
    expect(result.sale.deliveryAddress).toBe('Main Street, Central')
    expect(result.payments[0].amount).toBe(32000)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body)).idempotencyKey).toBe('SALE-RETRY-1')
    expect(JSON.parse(String(init.body))).toMatchObject({
      fulfilmentMethod: 'Delivery',
      deliveryFee: 8000,
      deliveryAddress: 'Main Street, Central',
    })
    expect(JSON.parse(String(init.body)).lines).toEqual([{ variantId: saleResponse.lines[0].variantId, packs: 2 }])

    const missingReceipt = vi.fn().mockResolvedValue(jsonResponse({
      sale: { ...saleResponse, receiptNumber: '', reference: '' },
      payments: saleResponse.payments,
    }, 201))
    vi.stubGlobal('fetch', missingReceipt)
    await expect(createSale(input)).rejects.toMatchObject({ status: 502 })
  })


  it('loads and marks generalized notifications read', async () => {
    const notification = {
      id: 'NOTICE-1',
      type: 'credit_due',
      category: 'sales',
      severity: 'action_required',
      title: 'Credit sale due in 7 days',
      message: 'A credit sale is approaching its due date.',
      resource: { type: 'sale', id: saleResponse.id, reference: saleResponse.receiptNumber },
      occurredAt: '2026-10-23T10:00:00.000Z',
      readAt: null,
      expiresAt: null,
      createdAt: '2026-10-23T10:00:00.000Z',
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ notifications: [notification], unreadCount: 1, nextCursor: null }))
      .mockResolvedValueOnce(jsonResponse({ notification: { ...notification, readAt: '2026-10-23T11:00:00.000Z' }, unreadCount: 0 }))
      .mockResolvedValueOnce(jsonResponse({ updated: 1, unreadCount: 0 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(listNotifications()).resolves.toMatchObject({ unreadCount: 1, notifications: [notification] })
    await expect(markNotificationRead(notification.id)).resolves.toMatchObject({
      notification: { id: notification.id, readAt: '2026-10-23T11:00:00.000Z' },
    })
    expect(fetchMock.mock.calls[1]?.[0]).toContain('/notifications/NOTICE-1/read')
    await expect(markAllNotificationsRead()).resolves.toMatchObject({ updated: 1, unreadCount: 0 })
  })

  it('serializes notification filters and cursors as query parameters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      notifications: [],
      unreadCount: 0,
      nextCursor: null,
    }))
    vi.stubGlobal('fetch', fetchMock)

    await listNotifications({
      limit: 30,
      cursor: '507f1f77bcf86cd799439021',
      unread: true,
      category: 'action_required',
    })

    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      '/notifications?limit=30&cursor=507f1f77bcf86cd799439021&unread=true&category=action_required',
    )
  })

  it('updates credit review details and loads customer statement and owners', async () => {
    const creditSale = {
      ...saleResponse,
      paymentTerms: 'Credit' as const,
      paidAmount: 0,
      payments: [],
      assignedTo: 'OWNER-1',
      dueDate: '2026-11-01',
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ sale: creditSale }))
      .mockResolvedValueOnce(jsonResponse({
        customer: { id: 'C-100', name: 'Saved customer' },
        sales: [{ ...creditSale, balance: 48000 }],
        summary: { totalCredit: 48000, totalPaid: 0, outstanding: 48000, overdue: 0 },
      }))
      .mockResolvedValueOnce(jsonResponse({ users: [{ id: 'OWNER-1', name: 'Sales owner', email: 'owner@example.test', roles: ['Sales Manager'] }] }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(updateCreditSale(creditSale.id, {
      customerId: 'C-100',
      dueDate: '2026-11-01',
      assignedTo: 'OWNER-1',
    })).resolves.toMatchObject({ dueDate: '2026-11-01', assignedTo: 'OWNER-1' })
    await expect(getCreditCustomerStatement('C-100')).resolves.toMatchObject({
      summary: { outstanding: 48000 },
      sales: [{ balance: 48000 }],
    })
    await expect(listSalesOwners()).resolves.toEqual([{ id: 'OWNER-1', name: 'Sales owner', email: 'owner@example.test', roles: ['Sales Manager'] }])
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(expect.arrayContaining([
      expect.stringContaining('/sales/SERVER-SALE/credit'),
      expect.stringContaining('/sales/credit-customers/C-100/statement'),
      expect.stringContaining('/sales/owners'),
    ]))
  })

  it('reads and updates credit reminder threshold settings', async () => {
    const settings = {
      daysBeforeDue: [7, 1, 0],
      daysAfterDue: [1, 3, 7],
      repeatOverdueEveryDays: 7,
      escalateAfterDays: 7,
      timeZone: 'Africa/Kampala' as const,
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ settings }))
      .mockResolvedValueOnce(jsonResponse({ settings }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getCreditReminderSettings()).resolves.toEqual({ settings })
    await expect(updateCreditReminderSettings(settings)).resolves.toEqual({ settings })
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: 'PUT' })
  })
})
