import { afterEach, describe, expect, it, vi } from "vitest";
import {
  confirmOrder,
  createOrder,
  getOrderDetails,
  getOrderAttentionCount,
  listBakeryOrderCatalog,
  listOrders,
  listStorefrontOrderRequestHistory,
  listStorefrontOrderRequests,
} from "@/lib/user-api";

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

afterEach(() => vi.unstubAllGlobals());

const orderResponse = {
  id: "SERVER-ORDER",
  orderNumber: "ORD-2026-000001",
  customerId: "C-100",
  customer: { name: "Saved customer" },
  items: [
    {
      variantId: "507f1f77bcf86cd799439013",
      productName: "Sourdough loaf",
      packs: 2,
      pricePerPack: 12000,
      lineTotal: 24000,
    },
  ],
  total: 48000,
  paidAmount: 0,
  date: "2026-10-23",
  requestedDate: "2026-10-24",
  fulfilmentMethod: "Delivery" as const,
  destination: "",
  paymentTerms: "Credit" as const,
  dueDate: "2026-11-23",
  status: "Pending" as const,
  statusHistory: [],
  priority: "Normal" as const,
  priorityReason: "",
  notes: "",
  reserved: false,
  createdAt: "2026-10-23T10:00:00.000Z",
};

describe("orders API client", () => {
  it("sends the staff-reviewed promised date and capacity note when confirming a preorder", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        order: {
          ...orderResponse,
          status: "Confirmed",
          fulfillmentMode: "preorder",
          promisedDate: "2026-11-20",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await confirmOrder("SERVER-ORDER", "2026-11-20", "Production plan reviewed.");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      promisedDate: "2026-11-20",
      capacityReviewNote: "Production plan reviewed.",
    });
  });

  it("returns an empty list when the server reports no orders", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        orders: [],
        limit: 200,
        nextCursor: null,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listOrders()).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("requests and validates paginated website request history", async () => {
    const request = {
      id: "request-1",
      reference: "WEB-2026-AB12",
      customer: { name: "Guest", email: "guest@example.test", phone: "+256700000000" },
      items: [],
      total: 58000,
      status: "declined",
    };
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ requests: [request], page: 2, limit: 25, total: 26, totalPages: 2 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listStorefrontOrderRequestHistory({
      status: "declined",
      search: "WEB-2026",
      from: "2026-12-01",
      to: "2026-12-15",
      page: 2,
      limit: 25,
    })).resolves.toMatchObject({ requests: [request], page: 2, total: 26, totalPages: 2 });
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      "/storefront/order-requests/history?status=declined&page=2&limit=25&search=WEB-2026&from=2026-12-01&to=2026-12-15",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ requests: [{ ...request, status: "pending" }], page: 1, limit: 25, total: 1, totalPages: 1 }),
      ),
    );
    await expect(listStorefrontOrderRequestHistory()).rejects.toThrow(
      "The website order request history response is invalid.",
    );
  });

  it("requests paginated review items and validates the global queue metadata", async () => {
    const request = {
      id: "request-1",
      reference: "WEB-2026-AB12",
      customer: { name: "Guest", email: "guest@example.test", phone: "+256700000000" },
      items: [],
      total: 58000,
      status: "pending",
    };
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ requests: [request], page: 2, limit: 50, total: 51, totalPages: 2, reviewCount: 51 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listStorefrontOrderRequests(2, 50)).resolves.toMatchObject({
      requests: [request],
      page: 2,
      total: 51,
      reviewCount: 51,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/storefront/order-requests?page=2&limit=50");
  });

  it("loads the bakery SKU catalog and rejects invalid available quantities", async () => {
    const product = {
      id: "507f1f77bcf86cd799439015",
      familyId: "507f1f77bcf86cd799439016",
      familyName: "Sourdough",
      sku: "SD-LOAF",
      name: "Sourdough loaf",
      saleUnit: "loaf",
      unitsPerSaleUnit: 1,
      price: 12000,
      availableQuantity: 4,
      lowStockThreshold: 10,
      stockState: "low_stock",
    };
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ products: [product] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listBakeryOrderCatalog()).resolves.toEqual([product]);
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/orders/bakery-catalog");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ products: [{ ...product, availableQuantity: -1 }] }),
      ),
    );
    await expect(listBakeryOrderCatalog()).rejects.toThrow(
      "The bakery order catalog response is invalid.",
    );
  });

  it("combines pending orders and website requests awaiting review without fetching full lists", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) =>
      url.includes("/order-requests/review-count")
        ? jsonResponse({ count: 3 })
        : jsonResponse({
            orders: [orderResponse],
            total: 14,
            page: 1,
            limit: 1,
          }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getOrderAttentionCount()).resolves.toBe(17);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      "/orders?status=Pending&archived=false&page=1&limit=1",
    );
    expect(fetchMock.mock.calls[1]?.[0]).toContain(
      "/storefront/order-requests/review-count",
    );
  });

  it("rejects invalid pending order count metadata", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          orders: [],
          total: -1,
          page: 1,
          limit: 1,
        }),
      ),
    );

    await expect(getOrderAttentionCount()).rejects.toThrow(
      "The pending order count returned inconsistent pagination metadata.",
    );
  });

  it("rejects invalid website request review counts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) =>
        url.includes("/order-requests/review-count")
          ? jsonResponse({ count: -1 })
          : jsonResponse({
              orders: [],
              total: 0,
              page: 1,
              limit: 1,
            }),
      ),
    );

    await expect(getOrderAttentionCount()).rejects.toThrow(
      "The website request review count is invalid.",
    );
  });

  it("rejects pagination metadata that cannot supply the reported order total", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        orders: [],
        limit: 200,
        nextCursor: "next-page",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listOrders()).rejects.toThrow(
      "The order list returned inconsistent pagination metadata.",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("normalizes server snapshots including credit due dates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          orders: [orderResponse],
          limit: 200,
          nextCursor: null,
        }),
      ),
    );

    const [order] = await listOrders();
    expect(order.reference).toBe("ORD-2026-000001");
    expect(order.dueDate).toBe("2026-11-23");
    expect(order.items[0].variantId).toBe("507f1f77bcf86cd799439013");
  });

  it("uses stable cursors across pages without relying on totals", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          orders: [orderResponse],
          limit: 200,
          nextCursor: "next-page",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ orders: [], limit: 200, nextCursor: null }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listOrders()).resolves.toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("page=1");
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("cursor=next-page");
  });

  it("continues reading legacy page metadata during a staggered deployment", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          orders: [orderResponse],
          total: 2,
          page: 1,
          limit: 200,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          orders: [orderResponse],
          total: 2,
          page: 2,
          limit: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listOrders()).resolves.toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("page=1");
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("page=2");
  });

  it("sends the caller idempotency key when creating a pending order", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ order: orderResponse }, 201));
    vi.stubGlobal("fetch", fetchMock);

    const result = await createOrder({
      customerId: "C-100",
      items: [{ variantId: "507f1f77bcf86cd799439013", packs: 2 }],
      requestedDate: "2026-10-24",
      fulfilmentMethod: "Delivery",
      paymentTerms: "Credit",
      dueDate: "2026-11-23",
      priority: "Normal",
      idempotencyKey: "ORDER-RETRY-1",
    });

    expect(result.dueDate).toBe("2026-11-23");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      idempotencyKey: "ORDER-RETRY-1",
      dueDate: "2026-11-23",
    });
  });

  it("loads a single order with its server payment history", async () => {
    const payment = {
      id: "ORDER-PAY-1",
      orderId: orderResponse.id,
      amount: 12000,
      date: "2026-10-23",
      method: "Cash" as const,
      txnID: "TX-1",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          order: orderResponse,
          payments: [payment],
        }),
      ),
    );

    const result = await getOrderDetails(orderResponse.id);
    expect(result.order.reference).toBe(orderResponse.orderNumber);
    expect(result.payments).toEqual([payment]);
  });
});
