import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerDetails } from "@/features/customers/legacy-screens";
import { cloneSeed, type Customer, type Sale, type SalePayment } from "@/lib/erp";
import { recordSalePayment } from "@/lib/user-api";

vi.mock("@/lib/user-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/user-api")>();
  return { ...actual, recordSalePayment: vi.fn() };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const customer: Customer = {
  id: "CUSTOMER-1",
  name: "Fresh Bakery",
  type: "Small dealer",
  phone: "+256700000000",
  email: "",
  status: "Active",
  purchases: 1,
};

const creditSale: Sale = {
  id: "SALE-1",
  date: "2026-12-01",
  customer: customer.name,
  customerId: customer.id,
  product: "Sourdough loaf",
  quantity: 2,
  total: 24000,
  status: "Pending",
  method: "Credit terms",
  paymentTerms: "Credit",
  reference: "SAL-2026-000001",
  paidAmount: 0,
};

function renderCustomer(sale: Sale = creditSale) {
  const state = cloneSeed();
  state.customers = [customer];
  state.sales = [sale];
  const onSaleUpdated = vi.fn();
  render(
    <CustomerDetails
      customer={customer}
      state={state}
      onBack={vi.fn()}
      onSaleUpdated={onSaleUpdated}
      salesDataAvailable
    />,
  );
  fireEvent.click(screen.getByRole("tab", { name: /Payment history/ }));
  return { state, onSaleUpdated };
}

describe("customer payment history", () => {
  it("records a payment against an outstanding credit sale and updates the customer history", async () => {
    const payment: SalePayment = {
      id: "PAY-1",
      saleId: creditSale.id,
      amount: 24000,
      date: "2026-12-16",
      method: "Cash",
      recordedAt: "2026-12-16T10:00:00.000Z",
    };
    vi.mocked(recordSalePayment).mockResolvedValue({
      payment,
      payments: [payment],
      replayed: false,
    });
    const { onSaleUpdated } = renderCustomer();

    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    fireEvent.change(screen.getByLabelText("Amount (UGX)"), {
      target: { value: "24000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save payment" }));

    await waitFor(() =>
      expect(recordSalePayment).toHaveBeenCalledWith(
        creditSale.id,
        expect.objectContaining({
          amount: 24000,
          method: "Cash",
          idempotencyKey: expect.any(String),
        }),
      ),
    );
    expect(onSaleUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ id: creditSale.id, paidAmount: 24000, status: "Paid" }),
      [payment],
    );
    expect(await screen.findByText("Payment recorded successfully.")).toBeTruthy();
  });

  it("does not offer payment recording when there is no outstanding credit", () => {
    renderCustomer({ ...creditSale, paymentTerms: "Paid now" });

    expect(screen.queryByRole("button", { name: "Record payment" })).toBeNull();
  });

  it("prevents entering an amount above the selected sale balance", () => {
    renderCustomer();

    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    const amount = screen.getByLabelText("Amount (UGX)") as HTMLInputElement;
    fireEvent.change(amount, {
      target: { value: "24001" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save payment" }));

    expect(amount.validity.rangeOverflow).toBe(true);
    expect(recordSalePayment).not.toHaveBeenCalled();
  });
});
