'use client'

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Download, Ellipsis, Eye, Plus, Printer, Search, X } from 'lucide-react'
import AnimatedMoney from '@/components/animated-money'
import PdfDownloadActions from '@/components/pdf-download-actions'
import { activeMobileMoneyPaymentOptions, createId, exportCsv, formatDate, MOBILE_MONEY_CONFIRMATION_NOTE, money, paidAmountForSale, paymentStateForSale, sum, type ErpState, type MobileMoneyPaymentSettings, type Sale, type SalePayment } from '@/lib/erp'
import { ApiError, confirmOrder, createSale, getCreditCustomerStatement, getCreditReminderSettings, listBakeryOrderCatalog, listOrders, listSalesOwners, recordSalePayment, updateCreditReminderSettings, updateCreditSale, type UserAccount } from '@/lib/user-api'
import { preparePdfDownload, sharePdfFile, type PreparedPdf } from '@/lib/pdf-download'

type Props = {
  mode: 'sales' | 'credit'
  state: ErpState
  currentUser: UserAccount
  salesLoading: boolean
  salesError: string
  onRetrySales: () => void
  onSaleUpdated: (sale: Sale, payments: SalePayment[]) => void
  companyName: string
  companyLogoUrl: string
  customersAvailable: boolean
  onRetryCustomers: () => void
}

type DraftLine = { key: string; variantId: string; quantity: string; price: string; reason: string }
type BakerySaleProduct = Awaited<ReturnType<typeof listBakeryOrderCatalog>>[number]
type SalePaymentDraft = { amount: number; date: string; method: SalePayment['method']; txnID: string; note: string }
type SalesPeriod = 'today' | 'week' | 'month'
type BakeryStockTab = 'stocked' | 'low_stock' | 'out_of_stock'

const paymentMethods: SalePayment['method'][] = ['Cash', 'Mobile Money', 'Bank Transfer', 'Check', 'Card']
const salesPeriodLabels: Record<SalesPeriod, string> = {
  today: 'Today',
  week: 'This week',
  month: 'This month',
}
const bakeryStockTabLabels: Record<BakeryStockTab, string> = {
  stocked: 'Stocked',
  low_stock: 'Low stock',
  out_of_stock: 'Out of stock',
}
const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Kampala',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
const salesPeriodStart = (period: SalesPeriod, currentDate: string) => {
  if (period === 'month') return `${currentDate.slice(0, 7)}-01`
  if (period === 'today') return currentDate

  const date = new Date(`${currentDate}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  return date.toISOString().slice(0, 10)
}
const productQueryKey = ['bakery-sales-catalog']

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

function SaleReceipt({
  sale,
  companyName,
  companyLogoUrl,
  mobileMoneyPayments,
  onClose,
}: {
  sale: Sale
  companyName: string
  companyLogoUrl: string
  mobileMoneyPayments: MobileMoneyPaymentSettings
  onClose: () => void
}) {
  const [downloadError, setDownloadError] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [preparedPdf, setPreparedPdf] = useState<PreparedPdf | null>(null)
  const company = sale.companySnapshot ?? {
    name: companyName,
    logoUrl: companyLogoUrl,
  }
  const buyer = sale.customerSnapshot ?? { name: sale.customer }
  const payments = sale.payments ?? []
  const deliveryFee = sale.deliveryFee ?? 0
  const subtotal = sale.lines?.length
    ? sum(sale.lines.map((line) => line.lineTotal))
    : Math.max(0, sale.total - deliveryFee)
  const lines = sale.lines?.length ? sale.lines : [{
    productCode: '',
    productName: sale.product,
    saleUnit: 'unit',
    packs: sale.quantity,
    quantityPieces: sale.quantity,
    catalogPricePerPack: subtotal / Math.max(1, sale.quantity),
    pricePerPack: subtotal / Math.max(1, sale.quantity),
    lineTotal: subtotal,
  }]
  const showDeliveryFee = sale.fulfilmentMethod === 'Delivery' || deliveryFee > 0
  const fulfilmentLabel = sale.fulfilmentMethod || 'Not recorded'
  const receiptTitle = sale.paymentTerms === 'Credit' ? 'Invoice' : 'Sales receipt'
  const paidAmount = sale.paidAmount ?? sum(payments.map((payment) => payment.amount))
  const balance = Math.max(0, sale.total - paidAmount)
  const mobileMoneyOptions = activeMobileMoneyPaymentOptions(mobileMoneyPayments)
  const showMobileMoneyInstructions = mobileMoneyOptions.length > 0

  const downloadPdf = async () => {
    setDownloading(true)
    setDownloadError('')
    setPreparedPdf(null)
    try {
      const { jsPDF } = await import('jspdf')
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
      let y = 18
      let brandX = 14
      if (company.logoUrl) {
        const response = await fetch(company.logoUrl)
        if (!response.ok) throw new Error('The company logo could not be loaded for the PDF.')
        const logoBlob = await response.blob()
        const imageFormat = logoBlob.type === 'image/jpeg' ? 'JPEG' : logoBlob.type === 'image/png' ? 'PNG' : ''
        if (!imageFormat) throw new Error('The company logo must be a PNG or JPEG image to include it in the PDF.')
        const logoData = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onerror = () => reject(new Error('The company logo could not be read for the PDF.'))
          reader.onload = () => typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('The company logo could not be converted for the PDF.'))
          reader.readAsDataURL(logoBlob)
        })
        pdf.addImage(logoData, imageFormat, 14, 12, 28, 18)
        brandX = 48
      }
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(15)
      const companyLines = pdf.splitTextToSize(company.name || companyName, 132) as string[]
      pdf.text(companyLines, brandX, y)
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(9)
      y += Math.max(6, companyLines.length * 6)
      for (const detail of [company.address, company.phone, company.email].filter(Boolean)) {
        const detailLines = pdf.splitTextToSize(String(detail), 132) as string[]
        pdf.text(detailLines, brandX, y)
        y += Math.max(4.5, detailLines.length * 4.5)
      }
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(11)
      pdf.text(`Sale / Receipt No. ${sale.receiptNumber || sale.reference}`, 196, 18, { align: 'right' })
      pdf.setFontSize(18)
      pdf.text(receiptTitle.toUpperCase(), 14, y + 7)
      y += 14
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(10)
      pdf.text(`Date: ${formatDate(sale.date)}`, 14, y)
      pdf.text(`Customer: ${buyer.name}`, 14, y + 6)
      if (buyer.phone) pdf.text(`Phone: ${buyer.phone}`, 14, y + 12)
      y += buyer.phone ? 22 : 16
      pdf.setFont('helvetica', 'bold')
      pdf.text('Product', 14, y)
      pdf.text('Quantity', 120, y, { align: 'right' })
      pdf.text('Price / unit', 158, y, { align: 'right' })
      pdf.text('Amount', 196, y, { align: 'right' })
      y += 3
      pdf.line(14, y, 196, y)
      y += 7
      pdf.setFont('helvetica', 'normal')
      for (const line of lines) {
        const label = `${line.productName} (${line.sku || line.productCode} · ${line.saleUnit || 'unit'})`
        const wrapped = pdf.splitTextToSize(label, 95) as string[]
        if (y + Math.max(6, wrapped.length * 4.5) + 2 > 275) {
          pdf.addPage()
          y = 18
          pdf.setFont('helvetica', 'bold')
          pdf.text(`Receipt ${sale.receiptNumber || sale.reference} (continued)`, 14, y)
          y += 9
          pdf.setFont('helvetica', 'normal')
        }
        pdf.text(wrapped, 14, y)
        pdf.text(String(line.packs), 120, y, { align: 'right' })
        pdf.text(money(line.pricePerPack), 158, y, { align: 'right' })
        pdf.text(money(line.lineTotal), 196, y, { align: 'right' })
        y += Math.max(6, wrapped.length * 4.5) + 2
      }
      pdf.line(14, y, 196, y)
      y += 8
      const instructionLines = mobileMoneyOptions.map((option) =>
        `${option.provider}: ${option.paymentNumber}${option.merchantCode ? ` · Merchant code: ${option.merchantCode}` : ''}`,
      )
      const instructionNoteLines = pdf.splitTextToSize(MOBILE_MONEY_CONFIRMATION_NOTE, 180) as string[]
      const instructionHeight = showMobileMoneyInstructions
        ? 12 + instructionLines.reduce((height, line) =>
          height + Math.max(5, (pdf.splitTextToSize(line, 180) as string[]).length * 4.5), 0)
          + instructionNoteLines.length * 4.5
        : 0
      const summaryHeight = 36 + (sale.deliveryAddress ? Math.ceil(sale.deliveryAddress.length / 90) * 5 : 0) + payments.length * 5 + instructionHeight
      if (y + summaryHeight > 275) {
        pdf.addPage()
        y = 18
        pdf.setFont('helvetica', 'bold')
        pdf.text(`Receipt ${sale.receiptNumber || sale.reference} (continued)`, 14, y)
        y += 9
      }
      pdf.setFont('helvetica', 'normal')
      pdf.text(`Fulfilment: ${fulfilmentLabel}`, 14, y)
      y += 6
      if (sale.deliveryAddress) {
        const addressLines = pdf.splitTextToSize(`Delivery address: ${sale.deliveryAddress}`, 180) as string[]
        pdf.text(addressLines, 14, y)
        y += Math.max(6, addressLines.length * 5)
      }
      pdf.text(`Subtotal: ${money(subtotal)}`, 14, y)
      y += 6
      if (showDeliveryFee) {
        pdf.text(`Delivery fee: ${money(deliveryFee)}`, 14, y)
        y += 6
      }
      pdf.setFont('helvetica', 'bold')
      pdf.text('Total', 158, y, { align: 'right' })
      pdf.text(money(sale.total), 196, y, { align: 'right' })
      y += 7
      pdf.setFont('helvetica', 'normal')
      pdf.text(`Payment terms: ${sale.paymentTerms || 'Same-day'}`, 14, y)
      y += 6
      pdf.text(`Paid: ${money(paidAmount)}`, 14, y)
      y += 6
      pdf.text(`Balance: ${money(balance)}`, 14, y)
      y += 9
      for (const payment of payments) {
        pdf.text(`${formatDate(payment.date)} · ${payment.method}${payment.txnID ? ` · ${payment.txnID}` : ''}: ${money(payment.amount)}`, 14, y)
        y += 5
      }
      if (showMobileMoneyInstructions) {
        y += 2
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(9)
        pdf.text('Mobile Money payment options', 14, y)
        y += 5
        pdf.setFont('helvetica', 'normal')
        for (const line of instructionLines) {
          const wrapped = pdf.splitTextToSize(line, 180) as string[]
          pdf.text(wrapped, 14, y)
          y += Math.max(5, wrapped.length * 4.5)
        }
        const noteLines = pdf.splitTextToSize(MOBILE_MONEY_CONFIRMATION_NOTE, 180) as string[]
        pdf.text(noteLines, 14, y)
        y += Math.max(5, noteLines.length * 4.5)
      }
      y += 10
      if (y + 24 > 282) {
        pdf.addPage()
        y = 250
      } else {
        y = Math.max(y, 250)
      }
      pdf.setDrawColor(203, 213, 225)
      pdf.line(14, y - 5, 196, y - 5)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(9)
      pdf.text(`Sale made by: ${sale.createdByName || 'Name not recorded'}`, 14, y)
      pdf.setFont('helvetica', 'normal')
      pdf.text('Signature:', 128, y)
      pdf.line(148, y + 1, 196, y + 1)
      y += 10
      const filename = `${(sale.receiptNumber || sale.reference).replace(/[^A-Za-z0-9_-]/g, '-')}.pdf`
      setPreparedPdf(preparePdfDownload(pdf.output('blob'), filename))
    } catch (error) {
      setDownloadError(errorMessage(error))
    } finally {
      setDownloading(false)
    }
  }

  const sharePreparedPdf = async () => {
    if (!preparedPdf) return
    try {
      await sharePdfFile(preparedPdf.file)
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      setDownloadError(errorMessage(error))
    }
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="sale-receipt-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-2xl">
        <header className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 id="sale-receipt-title" className="text-base font-bold">{receiptTitle}</h2>
            <p className="mt-1 text-xs text-slate-500">{sale.receiptNumber || sale.reference}</p>
          </div>
          <button type="button" aria-label="Close receipt" onClick={onClose} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><X className="size-4" /></button>
        </header>
        <div className="p-5">
          <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-start gap-3">
              {company.logoUrl && <img src={company.logoUrl} alt="" className="max-h-14 max-w-24 object-contain" />}
              <div>
                <h3 className="font-bold">{company.name || companyName}</h3>
                {company.address && <p className="mt-1 text-xs text-slate-500">{company.address}</p>}
                <p className="mt-1 text-xs text-slate-500">{[company.phone, company.email].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Sale / Receipt No.</div>
              <div className="mt-1 text-sm font-bold">{sale.receiptNumber || sale.reference}</div>
              <div className="mt-1 text-xs text-slate-500">{formatDate(sale.date)}</div>
            </div>
          </div>
          <div className="mb-5 grid gap-3 sm:grid-cols-2">
            <div><div className="text-[10px] uppercase text-slate-400">Customer</div><div className="mt-1 text-sm font-semibold">{buyer.name}</div></div>
            {buyer.phone && <div><div className="text-[10px] uppercase text-slate-400">Phone</div><div className="mt-1 text-sm">{buyer.phone}</div></div>}
            <div><div className="text-[10px] uppercase text-slate-400">Fulfilment</div><div className="mt-1 text-sm">{fulfilmentLabel}</div></div>
            {sale.deliveryAddress && <div className="sm:col-span-2"><div className="text-[10px] uppercase text-slate-400">Delivery address</div><div className="mt-1 text-sm">{sale.deliveryAddress}</div></div>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[500px] text-left text-xs">
              <thead><tr className="border-b border-slate-200 text-[10px] uppercase text-slate-400"><th className="py-2">Product</th><th className="py-2 text-right">Quantity</th><th className="py-2 text-right">Price / unit</th><th className="py-2 text-right">Amount</th></tr></thead>
              <tbody>{lines.map((line, index) => <tr key={`${line.variantId || line.productCode}-${index}`} className="border-b border-slate-100"><td className="py-2.5 font-medium">{line.productName}<span className="block text-[10px] text-slate-400">{line.sku || line.productCode} · {line.saleUnit || 'unit'}</span></td><td className="py-2.5 text-right">{line.packs}</td><td className="py-2.5 text-right">{money(line.pricePerPack)}</td><td className="py-2.5 text-right font-semibold">{money(line.lineTotal)}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="mt-4 ml-auto max-w-xs space-y-2 text-xs">
            <div className="flex justify-between"><span>Subtotal</span><span>{money(subtotal)}</span></div>
            {showDeliveryFee && <div className="flex justify-between"><span>Delivery fee</span><span>{money(deliveryFee)}</span></div>}
            <div className="flex justify-between border-t border-slate-200 pt-3 font-bold"><span>Total</span><span>{money(sale.total)}</span></div>
            <div className="flex justify-between"><span>Paid</span><span>{money(sale.paidAmount ?? sum(payments.map((payment) => payment.amount)))}</span></div>
            <div className="flex justify-between font-semibold"><span>Balance</span><span>{money(Math.max(0, sale.total - (sale.paidAmount ?? sum(payments.map((payment) => payment.amount)))))}</span></div>
          </div>
          <div className="mt-4 text-xs text-slate-500">Terms: {sale.paymentTerms || 'Same-day'}</div>
          {payments.length > 0 && <div className="mt-3"><h3 className="text-[10px] font-bold uppercase text-slate-400">Payments</h3>{payments.map((payment) => <div key={payment.id} className="mt-1 flex justify-between gap-3 text-xs"><span>{formatDate(payment.date)} · {payment.method}{payment.txnID ? ` · ${payment.txnID}` : ''}</span><span>{money(payment.amount)}</span></div>)}</div>}
          {showMobileMoneyInstructions && <section aria-label="Mobile Money payment options" className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs">
            <h3 className="font-bold text-slate-800">Mobile Money payment options</h3>
            <div className="mt-2 space-y-2">{mobileMoneyOptions.map((option) => <div key={option.provider}>
              <p><strong>{option.provider}</strong> · {option.paymentNumber}</p>
              {option.merchantCode && <p className="text-slate-600">Merchant code: {option.merchantCode}</p>}
            </div>)}</div>
            <p className="mt-3 text-slate-600">{MOBILE_MONEY_CONFIRMATION_NOTE}</p>
          </section>}
          {downloadError && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{downloadError}</p>}
          {preparedPdf && <div className="mt-4"><PdfDownloadActions
            preparedPdf={preparedPdf}
            onShare={() => void sharePreparedPdf()}
            onDismiss={() => setPreparedPdf(null)}
          /></div>}
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">Close</button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"><Printer className="size-4" /> Print</button>
          <button type="button" onClick={() => void downloadPdf()} disabled={downloading} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"><Download className="size-4" />{downloading ? 'Preparing PDF…' : 'Download PDF'}</button>
        </footer>
        <div className="sale-receipt-print" aria-hidden="true">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {company.logoUrl && <img src={company.logoUrl} alt="" className="max-h-14 max-w-24 object-contain" />}
              <div><div className="receipt-brand">{company.name || companyName}</div>{company.address && <div className="mt-1 text-xs">{company.address}</div>}<div className="mt-1 text-xs">{[company.phone, company.email].filter(Boolean).join(' · ')}</div></div>
            </div>
            <div className="receipt-reference text-right"><strong>Sale / Receipt No.</strong><div>{sale.receiptNumber || sale.reference}</div></div>
          </div>
          <h1>{receiptTitle}</h1>
          <div className="receipt-line"><span>Date</span><strong>{formatDate(sale.date)}</strong></div>
          <div className="receipt-line"><span>Customer</span><strong>{buyer.name}</strong></div>
          {buyer.phone && <div className="receipt-line"><span>Phone</span><strong>{buyer.phone}</strong></div>}
          <div className="receipt-line"><span>Fulfilment</span><strong>{fulfilmentLabel}</strong></div>
          {sale.deliveryAddress && <div className="receipt-line"><span>Delivery address</span><strong>{sale.deliveryAddress}</strong></div>}
          <div className="receipt-divider" />
          {lines.map((line, index) => <div key={`${line.variantId || line.productCode}-${index}`} className="receipt-line"><span>{line.productName} · {line.packs} {line.saleUnit || 'unit'} × {money(line.pricePerPack)}</span><strong>{money(line.lineTotal)}</strong></div>)}
          <div className="receipt-divider" />
          <div className="receipt-line"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
          {showDeliveryFee && <div className="receipt-line"><span>Delivery fee</span><strong>{money(deliveryFee)}</strong></div>}
          <div className="receipt-total"><span>Total</span><strong>{money(sale.total)}</strong></div>
          <div className="receipt-line"><span>Paid</span><strong>{money(paidAmount)}</strong></div>
          <div className="receipt-line"><span>Balance</span><strong>{money(balance)}</strong></div>
          {payments.map((payment) => <div key={payment.id} className="receipt-line"><span>{formatDate(payment.date)} · {payment.method}</span><strong>{money(payment.amount)}</strong></div>)}
          {showMobileMoneyInstructions && <div className="mt-4 rounded border border-slate-300 p-3 text-xs">
            <strong>Mobile Money payment options</strong>
            {mobileMoneyOptions.map((option) => <div key={option.provider} className="mt-2">
              <div>{option.provider} · {option.paymentNumber}</div>
              {option.merchantCode && <div>Merchant code: {option.merchantCode}</div>}
            </div>)}
            <p className="mt-3">{MOBILE_MONEY_CONFIRMATION_NOTE}</p>
          </div>}
          <p className="receipt-thanks">Thank you for your business.</p>
          <div className="receipt-signoff">
            <div><div className="receipt-signoff-label">Sale made by</div><strong>{sale.createdByName || 'Name not recorded'}</strong></div>
            <div className="receipt-signature"><span>Signature</span><span className="receipt-signature-line" /></div>
          </div>
        </div>
      </section>
    </div>
  )
}

function ProductPicker({
  products,
  selectedProduct,
  disabled,
  onSelect,
}: {
  products: BakerySaleProduct[]
  selectedProduct?: BakerySaleProduct
  disabled: boolean
  onSelect: (productId: string) => void
}) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [activeProductId, setActiveProductId] = useState('')
  const pickerRef = useRef<HTMLDivElement>(null)
  const pickerId = useId()
  const filteredProducts = products.filter((product) =>
    `${product.name} ${product.sku} ${product.familyName}`.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const selectableProducts = filteredProducts.filter((product) => product.availableQuantity > 0)

  useEffect(() => {
    if (!open) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) {
        setOpen(false)
        setSearch('')
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [open])

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const activeIndex = selectableProducts.findIndex((product) => product.id === activeProductId)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActiveProductId(selectableProducts[Math.min(activeIndex + 1, selectableProducts.length - 1)]?.id ?? '')
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActiveProductId(selectableProducts[Math.max(activeIndex - 1, 0)]?.id ?? '')
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      const product = selectableProducts.find((item) => item.id === activeProductId)
      if (product) {
        onSelect(product.id)
        setSearch('')
        setOpen(false)
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
      setSearch('')
    }
  }

  return (
    <div ref={pickerRef} className="relative mt-1.5">
      <input
        type="text"
        role="combobox"
        aria-label="Bakery product"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? `${pickerId}-options` : undefined}
        aria-activedescendant={open && activeProductId ? `${pickerId}-option-${activeProductId}` : undefined}
        autoComplete="off"
        required
        disabled={disabled}
        placeholder="Search by product name or SKU"
        value={open ? search : selectedProduct ? `${selectedProduct.name} · ${selectedProduct.sku}` : ''}
        onFocus={() => {
          setSearch('')
          setOpen(true)
          setActiveProductId(products.find((product) => product.availableQuantity > 0)?.id ?? '')
        }}
        onBlur={() => {
          setOpen(false)
          setSearch('')
        }}
        onChange={(event) => {
          const value = event.target.value
          const matchingProducts = products.filter((product) =>
            `${product.name} ${product.sku} ${product.familyName}`.toLowerCase().includes(value.trim().toLowerCase()),
          )
          setSearch(value)
          setOpen(true)
          setActiveProductId(matchingProducts.find((product) => product.availableQuantity > 0)?.id ?? '')
        }}
        onKeyDown={handleKeyDown}
        className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
      />
      {open && <div id={`${pickerId}-options`} role="listbox" aria-label="Bakery product options" className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
        {filteredProducts.map((product) => {
          const available = product.availableQuantity > 0
          return <div
            key={product.id}
            id={`${pickerId}-option-${product.id}`}
            role="option"
            aria-selected={activeProductId === product.id}
            aria-disabled={!available}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => { if (available) setActiveProductId(product.id) }}
            onClick={() => {
              if (!available) return
              onSelect(product.id)
              setSearch('')
              setOpen(false)
            }}
            className={`rounded-md px-3 py-2.5 text-xs font-medium ${available ? 'cursor-pointer' : 'cursor-not-allowed text-slate-400'} ${activeProductId === product.id ? 'bg-slate-100 text-slate-900' : available ? 'text-slate-600 hover:bg-slate-50' : ''}`}
          >{product.name} · {product.sku} · {money(product.price)}/{product.saleUnit} · {available ? `${product.availableQuantity} ${product.saleUnit} available` : 'Out of stock'}</div>
        })}
        {filteredProducts.length === 0 && <p role="status" className="px-3 py-2.5 text-xs font-normal text-slate-400">No matching bakery products.</p>}
      </div>}
    </div>
  )
}

function SaleForm({
  customers,
  customersAvailable,
  onRetryCustomers,
  user,
  onCancel,
  onSubmit,
}: {
  customers: ErpState['customers']
  customersAvailable: boolean
  onRetryCustomers: () => void
  user: UserAccount
  onCancel: () => void
  onSubmit: (input: Parameters<typeof createSale>[0]) => Promise<Sale>
}) {
  const [customerId, setCustomerId] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false)
  const [activeCustomerOption, setActiveCustomerOption] = useState(0)
  const [guestName, setGuestName] = useState('Walk-in customer')
  const [guestPhone, setGuestPhone] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [fulfilmentMethod, setFulfilmentMethod] = useState<'Delivery' | 'Pickup'>('Pickup')
  const [deliveryFee, setDeliveryFee] = useState('8000')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [terms, setTerms] = useState<'Paid now' | 'Same-day' | 'Credit'>('Same-day')
  const [dueDate, setDueDate] = useState('')
  const [method, setMethod] = useState<SalePayment['method']>('Cash')
  const [paymentAmount, setPaymentAmount] = useState('0')
  const [lines, setLines] = useState<DraftLine[]>([{ key: createId('LINE'), variantId: '', quantity: '1', price: '', reason: '' }])
  const [error, setError] = useState('')
  const [salePending, setSalePending] = useState(false)
  const idempotencyKey = useRef(createId('SALE'))
  const customerPickerRef = useRef<HTMLDivElement>(null)
  const productsQuery = useQuery({ queryKey: productQueryKey, queryFn: listBakeryOrderCatalog })
  const activeProducts = (productsQuery.data ?? []).filter((product) =>
    product.id && product.sku && product.name && product.saleUnit &&
    Number.isSafeInteger(product.unitsPerSaleUnit) && product.unitsPerSaleUnit > 0 &&
    Number.isSafeInteger(product.price) && product.price > 0 &&
    Number.isSafeInteger(product.availableQuantity) && product.availableQuantity >= 0,
  )
  const availableQuantityFor = (variantId: string) => {
    const product = activeProducts.find((item) => item.id === variantId)
    return product ? Math.max(0, product.availableQuantity) : 0
  }
  const requestedQuantityByVariant = lines.reduce((totals, line) => {
    if (line.variantId) totals.set(line.variantId, (totals.get(line.variantId) ?? 0) + (Number(line.quantity) || 0))
    return totals
  }, new Map<string, number>())
  const hasInsufficientStock = [...requestedQuantityByVariant].some(([variantId, quantity]) =>
    quantity > availableQuantityFor(variantId),
  )
  const hasSellableStock = activeProducts.some((product) => availableQuantityFor(product.id) > 0)
  const stockUnavailable = productsQuery.isLoading || productsQuery.isError || !hasSellableStock
  const guest = !customerId
  const selectedCustomer = customers.find((customer) => customer.id === customerId)
  const customerOptions = customers.filter((customer) =>
    customersAvailable &&
    customer.status === 'Active' &&
    !customer.archivedAt &&
    customer.name.toLowerCase().includes(customerSearch.trim().toLowerCase()),
  )
  const canOverridePrice = user.roles.some((role) => ['Sales Manager', 'General Manager', 'Super Admin'].includes(role))
  const subtotal = lines.reduce((sumLines, line) => sumLines + (Number(line.quantity) || 0) * Number(line.price || 0), 0)
  const appliedDeliveryFee = fulfilmentMethod === 'Delivery' ? Number(deliveryFee) || 0 : 0
  const total = subtotal + appliedDeliveryFee
  const todayValue = today()

  useEffect(() => {
    if (!customerMenuOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !customerPickerRef.current?.contains(event.target)) {
        setCustomerMenuOpen(false)
        setCustomerSearch('')
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCustomerMenuOpen(false)
        setCustomerSearch('')
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [customerMenuOpen])

  const selectCustomer = (id: string) => {
    setCustomerId(id)
    const customer = customers.find((item) => item.id === id)
    setDeliveryAddress(customer
      ? [customer.district, customer.region, customer.country].filter(Boolean).join(', ')
      : '')
    setCustomerSearch('')
    setCustomerMenuOpen(false)
    setActiveCustomerOption(0)
    if (!id) {
      setTerms('Paid now')
      setPaymentAmount(String(total))
    }
  }
  const handleCustomerKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setCustomerMenuOpen(true)
      setActiveCustomerOption((current) => Math.min(current + 1, customerOptions.length))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setCustomerMenuOpen(true)
      setActiveCustomerOption((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter' && customerMenuOpen) {
      event.preventDefault()
      selectCustomer(activeCustomerOption === 0 ? '' : customerOptions[activeCustomerOption - 1]?.id ?? '')
    } else if (event.key === 'Escape' && customerMenuOpen) {
      event.preventDefault()
      setCustomerMenuOpen(false)
      setCustomerSearch('')
    }
  }

  const setTerm = (value: 'Paid now' | 'Same-day' | 'Credit') => {
    setTerms(value)
    if (value === 'Paid now') setPaymentAmount(String(total))
  }
  const changeProduct = (key: string, variantId: string) => {
    const product = activeProducts.find((item) => item.id === variantId)
    setLines((current) => current.map((line) =>
      line.key === key ? { ...line, variantId, price: product?.price ? String(product.price) : '', reason: '' } : line,
    ))
  }
  const changeTermTotal = (nextLines: DraftLine[]) => {
    setLines(nextLines)
    if (terms === 'Paid now' || guest) {
      const nextSubtotal = nextLines.reduce((value, line) => value + (Number(line.quantity) || 0) * Number(line.price || 0), 0)
      setPaymentAmount(String(nextSubtotal + appliedDeliveryFee))
    }
  }
  const changeFulfilmentMethod = (value: 'Delivery' | 'Pickup') => {
    setFulfilmentMethod(value)
    if (terms === 'Paid now' || guest) {
      setPaymentAmount(String(subtotal + (value === 'Delivery' ? Number(deliveryFee) || 0 : 0)))
    }
  }
  const changeDeliveryFee = (value: string) => {
    setDeliveryFee(value)
    if (terms === 'Paid now' || guest) {
      setPaymentAmount(String(subtotal + (fulfilmentMethod === 'Delivery' ? Number(value) || 0 : 0)))
    }
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    try {
      const savedCustomer = customers.find((customer) => customer.id === customerId)
      if (productsQuery.isLoading || productsQuery.isError) {
        throw new Error('Product stock is unavailable. Reload stock before completing a sale.')
      }
      if (!hasSellableStock) throw new Error('There is no sellable stock available for this sale.')
      if (hasInsufficientStock) throw new Error('The requested quantity exceeds available stock. Reduce the quantity or choose another product.')
      const saleLines = lines.map((line) => {
        const packs = Number(line.quantity)
        if (!Number.isSafeInteger(packs) || packs < 1) throw new Error('Enter a positive whole-number quantity for every bakery product.')
        const product = activeProducts.find((item) => item.id === line.variantId)
        if (!product) throw new Error('Choose an active bakery product with a valid sale unit and price for every line.')
        const catalogPrice = product.price ?? 0
        const selectedPrice = Number(line.price)
        if (!Number.isInteger(selectedPrice) || selectedPrice <= 0) throw new Error('Enter a positive whole-UGX price per sale unit.')
        if (selectedPrice !== catalogPrice && !line.reason.trim()) throw new Error(`Provide a reason for the ${product.name} price override.`)
        return {
          variantId: product.id,
          packs,
          ...(selectedPrice !== catalogPrice ? { pricePerPack: selectedPrice, overrideReason: line.reason.trim() } : {}),
        }
      })
      const deliveryFeeToSubmit = fulfilmentMethod === 'Delivery' ? Number(deliveryFee) : 0
      if (!Number.isSafeInteger(deliveryFeeToSubmit) || deliveryFeeToSubmit < 0) {
        throw new Error('Enter a non-negative whole-UGX delivery fee.')
      }
      const totalToSubmit = subtotal + deliveryFeeToSubmit
      const termsToSubmit = guest ? 'Paid now' : terms
      const manualPayment = !guest && termsToSubmit !== 'Paid now'
      const amountToSubmit = manualPayment ? Number(paymentAmount) : totalToSubmit
      if (manualPayment && (!/^\d+$/.test(paymentAmount) || !Number.isSafeInteger(amountToSubmit))) {
        throw new Error('Enter a non-negative whole-UGX initial payment.')
      }
      if (termsToSubmit === 'Credit' && !dueDate) throw new Error('Select a due date for a credit sale.')
      if (amountToSubmit > totalToSubmit) throw new Error('Initial payment cannot exceed the sale total.')
      if (amountToSubmit < totalToSubmit && !savedCustomer) throw new Error('One-time customer sales must be paid in full at the time of sale.')
      setSalePending(true)
      return await onSubmit({
        customerId: savedCustomer?.id,
        guest: savedCustomer ? undefined : { name: guestName.trim() || 'Walk-in customer', phone: guestPhone.trim(), email: guestEmail.trim() },
        lines: saleLines,
        fulfilmentMethod,
        deliveryFee: deliveryFeeToSubmit,
        deliveryAddress: fulfilmentMethod === 'Delivery' ? deliveryAddress.trim() || undefined : undefined,
        paymentTerms: termsToSubmit,
        dueDate: termsToSubmit === 'Credit' ? dueDate : undefined,
        initialPaymentAmount: amountToSubmit,
        initialPaymentMethod: amountToSubmit ? method : undefined,
        idempotencyKey: idempotencyKey.current,
      })
    } catch (caught) {
      setError(errorMessage(caught))
      return undefined
    } finally {
      setSalePending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/40 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="sale-form-title" className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-2xl">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
          <div><h2 id="sale-form-title" className="font-bold">Record sale</h2><p className="mt-1 text-xs text-slate-500">Product prices and totals are verified by the server.</p></div>
          <button type="button" aria-label="Close sale form" disabled={salePending} onClick={onCancel} className="rounded-md p-1.5 text-slate-400"><X className="size-4" /></button>
        </header>
        <form onSubmit={(event) => { void submit(event) }} className="space-y-5 p-5">
          <section className="grid gap-3 sm:grid-cols-2">
            <div className="text-xs font-semibold text-slate-600">
              <label htmlFor="sale-customer">Customer</label>
              <div ref={customerPickerRef} className="relative mt-1.5">
                <input
                  id="sale-customer"
                  type="text"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={customerMenuOpen}
                  aria-controls={customerMenuOpen ? 'sale-customer-options' : undefined}
                  aria-activedescendant={customerMenuOpen ? `sale-customer-option-${activeCustomerOption}` : undefined}
                  autoComplete="off"
                  autoFocus
                  disabled={salePending}
                  value={customerMenuOpen ? customerSearch : customerId ? selectedCustomer?.name ?? '' : 'Walk-in / one-time customer'}
                  onFocus={() => { setCustomerSearch(''); setCustomerMenuOpen(true); setActiveCustomerOption(0) }}
                  onChange={(event) => { setCustomerSearch(event.target.value); setCustomerMenuOpen(true); setActiveCustomerOption(0) }}
                  onKeyDown={handleCustomerKeyDown}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
                {customerMenuOpen && <div id="sale-customer-options" role="listbox" aria-label="Customer options" className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                  <div
                    id="sale-customer-option-0"
                    role="option"
                    aria-selected={activeCustomerOption === 0}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveCustomerOption(0)}
                    onClick={() => selectCustomer('')}
                    className={`cursor-pointer rounded-md px-3 py-2.5 text-xs font-medium ${activeCustomerOption === 0 ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50'}`}
                  >Walk-in / one-time customer</div>
                  {customerOptions.map((customer, index) => {
                    const optionIndex = index + 1
                    return <div
                      key={customer.id}
                      id={`sale-customer-option-${optionIndex}`}
                      role="option"
                      aria-selected={activeCustomerOption === optionIndex}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveCustomerOption(optionIndex)}
                      onClick={() => selectCustomer(customer.id)}
                      className={`cursor-pointer rounded-md px-3 py-2.5 text-xs font-medium ${activeCustomerOption === optionIndex ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50'}`}
                    >{customer.name}</div>
                  })}
                  {customerOptions.length === 0 && customerSearch.trim() && <p role="status" className="px-3 py-2.5 text-xs font-normal text-slate-400">No matching saved customers. Choose walk-in or try another search.</p>}
                </div>}
              </div>
            </div>
            {guest && <label className="text-xs font-semibold text-slate-600">Receipt name <span className="font-normal text-slate-400">Optional</span><input value={guestName} onChange={(event) => setGuestName(event.target.value)} maxLength={180} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label>}
            {guest && <label className="text-xs font-semibold text-slate-600">Phone <span className="font-normal text-slate-400">Optional</span><input type="tel" value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} maxLength={40} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label>}
            {guest && <label className="text-xs font-semibold text-slate-600">Email <span className="font-normal text-slate-400">Optional</span><input type="email" value={guestEmail} onChange={(event) => setGuestEmail(event.target.value)} maxLength={254} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label>}
          </section>
          {!customersAvailable && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Saved customer profiles are unavailable. You can proceed with a fully paid walk-in sale. <button type="button" onClick={onRetryCustomers} className="font-semibold underline">Retry customer loading</button></p>}

          <section>
            <div className="mb-3 flex items-center justify-between"><h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">Bakery products</h3><button type="button" disabled={salePending} onClick={() => changeTermTotal([{ key: createId('LINE'), variantId: '', quantity: '1', price: '', reason: '' }, ...lines])} className="inline-flex items-center gap-1 text-xs font-semibold text-primary"><Plus className="size-3.5" /> Add product</button></div>
            {productsQuery.isLoading && <p role="status" className="text-xs text-slate-500">Loading bakery products and stock…</p>}
            {productsQuery.isError && <p role="alert" className="text-xs text-rose-700">{errorMessage(productsQuery.error)} <button type="button" onClick={() => void productsQuery.refetch()} className="font-semibold underline">Retry</button></p>}
            {!productsQuery.isLoading && !productsQuery.isError && activeProducts.length === 0 && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">No active bakery products have a valid sale unit and catalog price. Configure bakery products and variants in Production Management before recording sales.</p>}
            {!productsQuery.isLoading && !productsQuery.isError && activeProducts.length > 0 && !hasSellableStock && <p role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">There is no sellable stock available. Restock a product before recording a sale.</p>}
            <div className="space-y-3">{lines.map((line, index) => {
              const product = activeProducts.find((item) => item.id === line.variantId)
              const availableQuantity = product ? availableQuantityFor(product.id) : 0
              const otherRequestedQuantity = lines.reduce((totalQuantity, item) =>
                item.variantId === line.variantId && item.key !== line.key ? totalQuantity + (Number(item.quantity) || 0) : totalQuantity,
              0)
              const lineStockExceeded = Boolean(product && (requestedQuantityByVariant.get(product.id) ?? 0) > availableQuantity)
              const catalogPrice = product?.price ?? 0
              const overridden = Boolean(product && Number(line.price) !== catalogPrice)
              return <div key={line.key} className="grid items-end gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_90px_145px_36px]">
                <label className="text-xs font-semibold text-slate-600">Bakery product
                  <ProductPicker
                    products={activeProducts}
                    selectedProduct={product}
                    disabled={salePending}
                    onSelect={(variantId) => changeProduct(line.key, variantId)}
                  />
                  {product && <span className="mt-1 block text-[10px] font-normal text-slate-400">SKU {product.sku} · Available: {availableQuantity.toLocaleString()} {product.saleUnit}</span>}
                </label>
                <label className="text-xs font-semibold text-slate-600">Quantity ({product?.saleUnit || 'unit'})<input required type="number" min="1" max={Math.max(1, availableQuantity - otherRequestedQuantity)} step="1" value={line.quantity} disabled={salePending || !product || availableQuantity === 0} onChange={(event) => changeTermTotal(lines.map((item) => item.key === line.key ? { ...item, quantity: event.target.value } : item))} className="mt-1.5 w-full rounded-lg border border-slate-200 px-2 py-2.5 text-sm disabled:bg-slate-50" /></label>
                <label className="text-xs font-semibold text-slate-600">Price / {product?.saleUnit || 'unit'} (UGX)<input required type="number" min="1" step="1" value={line.price} disabled={salePending || !canOverridePrice} onChange={(event) => setLines((current) => current.map((item) => item.key === line.key ? { ...item, price: event.target.value } : item))} className="mt-1.5 w-full rounded-lg border border-slate-200 px-2 py-2.5 text-sm disabled:bg-slate-50" /></label>
                <button type="button" aria-label={`Remove product ${index + 1}`} disabled={salePending || lines.length === 1} onClick={() => changeTermTotal(lines.filter((item) => item.key !== line.key))} className="grid size-9 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30"><X className="size-4" /></button>
                {overridden && <label className="text-xs font-semibold text-amber-800 sm:col-span-4">Reason for price override<input required value={line.reason} disabled={salePending} onChange={(event) => setLines((current) => current.map((item) => item.key === line.key ? { ...item, reason: event.target.value } : item))} maxLength={500} className="mt-1.5 w-full rounded-lg border border-amber-200 px-3 py-2 text-sm" /></label>}
                {lineStockExceeded && <p role="alert" className="text-xs font-medium text-rose-700 sm:col-span-4">Requested quantity exceeds available stock ({availableQuantity} {product?.saleUnit} available).</p>}
                <div className="text-right text-xs text-slate-500 sm:col-span-4">Line total: <strong className="text-slate-800">{money((Number(line.quantity) || 0) * Number(line.price || 0))}</strong></div>
              </div>
            })}</div>
            <div className="mt-3 ml-auto max-w-xs space-y-1 border-t border-slate-100 pt-3 text-right text-xs">
              <div className="flex justify-between text-slate-500"><span>Products subtotal</span><span>{money(subtotal)}</span></div>
              {fulfilmentMethod === 'Delivery' && <div className="flex justify-between text-slate-500"><span>Delivery fee</span><span>{money(appliedDeliveryFee)}</span></div>}
              <div className="flex justify-between pt-1 text-sm font-bold"><span>Total</span><span className="text-primary">{money(total)}</span></div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 p-4">
            <div className="mb-3"><h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">Fulfilment</h3><p className="mt-1 text-xs text-slate-500">Choose how the customer will receive this sale.</p></div>
            <div role="group" aria-label="Fulfilment method" className="grid gap-2 sm:grid-cols-2">
              {(['Pickup', 'Delivery'] as const).map((value) => (
                <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${fulfilmentMethod === value ? 'border-primary bg-primary/5' : 'border-slate-200'}`}>
                  <input type="radio" name="sale-fulfilment-method" value={value} checked={fulfilmentMethod === value} disabled={salePending} onChange={() => changeFulfilmentMethod(value)} className="mt-0.5 accent-primary" />
                  <span><span className="block font-semibold text-slate-800">{value}</span><span className="mt-0.5 block text-xs font-normal text-slate-500">{value === 'Pickup' ? 'Customer collects; no delivery fee.' : 'Add a delivery fee and optional destination.'}</span></span>
                </label>
              ))}
            </div>
            {fulfilmentMethod === 'Delivery' && <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">Delivery fee (UGX)<input required type="number" min="0" step="1" value={deliveryFee} disabled={salePending} onChange={(event) => changeDeliveryFee(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /><span className="mt-1 block text-[10px] font-normal text-slate-400">Default UGX 8,000; enter 0 if waived.</span></label>
              <label className="text-xs font-semibold text-slate-600">Delivery address / location <span className="font-normal text-slate-400">Optional</span><textarea value={deliveryAddress} disabled={salePending} maxLength={500} rows={2} placeholder="Street, area, district, or landmark" onChange={(event) => setDeliveryAddress(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /><span className="mt-1 block text-[10px] font-normal text-slate-400">Prefilled with the saved customer's district/region when available; edit for this delivery.</span></label>
            </div>}
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">Payment terms
              <select value={guest ? 'Paid now' : terms} disabled={guest || salePending} onChange={(event) => setTerm(event.target.value as typeof terms)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm">
                <option value="Paid now">Paid now</option><option value="Same-day">Same-day</option><option value="Credit">Credit</option>
              </select>
              {guest && <span className="mt-1 block text-[10px] font-normal text-slate-400">One-time customers must pay in full at sale.</span>}
            </label>
            {terms === 'Credit' && !guest && <label className="text-xs font-semibold text-slate-600">Credit due date<input required type="date" min={todayValue} value={dueDate} disabled={salePending} onChange={(event) => setDueDate(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label>}
            <label className="text-xs font-semibold text-slate-600">Initial payment (UGX)<input type="text" inputMode="numeric" value={paymentAmount} disabled={guest || terms === 'Paid now' || salePending} onChange={(event) => setPaymentAmount(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm disabled:bg-slate-50" /></label>
            {(guest || terms === 'Paid now' || Number(paymentAmount) > 0) && <label className="text-xs font-semibold text-slate-600">Payment method<select value={method} disabled={salePending} onChange={(event) => setMethod(event.target.value as SalePayment['method'])} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm">{paymentMethods.map((item) => <option key={item}>{item}</option>)}</select></label>}
          </section>
          {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
          <footer className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" disabled={salePending} onClick={onCancel} className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold">Cancel</button><button type="submit" disabled={salePending || stockUnavailable || !activeProducts.length || hasInsufficientStock} className="rounded-lg bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">{salePending ? 'Saving sale…' : 'Complete sale'}</button></footer>
        </form>
      </section>
    </div>
  )
}

export default function SalesManagementPage({
  mode,
  state,
  currentUser,
  salesLoading,
  salesError,
  onRetrySales,
  onSaleUpdated,
  companyName,
  companyLogoUrl,
  customersAvailable,
  onRetryCustomers,
}: Props) {
  const [search, setSearch] = useState('')
  const [salesPeriod, setSalesPeriod] = useState<SalesPeriod>('today')
  const [salesPeriodMenuOpen, setSalesPeriodMenuOpen] = useState(false)
  const [stockAvailabilityOpen, setStockAvailabilityOpen] = useState(false)
  const [stockAvailabilityTab, setStockAvailabilityTab] = useState<BakeryStockTab>('stocked')
  const [creditActionMenuFor, setCreditActionMenuFor] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null)
  const [paymentSale, setPaymentSale] = useState<Sale | null>(null)
  const [paymentError, setPaymentError] = useState('')
  const [paymentSaving, setPaymentSaving] = useState(false)
  const [creditView, setCreditView] = useState<'outstanding' | 'due-soon' | 'overdue' | 'settled' | 'review'>('outstanding')
  const [reviewSale, setReviewSale] = useState<Sale | null>(null)
  const [reviewDueDate, setReviewDueDate] = useState('')
  const [reviewOwner, setReviewOwner] = useState('')
  const [reviewCustomerId, setReviewCustomerId] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)
  const [statementCustomerId, setStatementCustomerId] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsDraft, setSettingsDraft] = useState({ daysBeforeDue: '7, 1, 0', daysAfterDue: '1, 3, 7', repeatOverdueEveryDays: '7', escalateAfterDays: '7' })
  const [settingsError, setSettingsError] = useState('')
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [pendingOrderMessage, setPendingOrderMessage] = useState('')
  const queryClient = useQueryClient()
  const salesPeriodMenuRef = useRef<HTMLDivElement>(null)
  const creditActionMenuRef = useRef<HTMLDivElement>(null)
  const [paymentDraft, setPaymentDraft] = useState<SalePaymentDraft>({ amount: 0, date: today(), method: 'Cash', txnID: '', note: '' })
  const paymentKey = useRef({ saleId: '', value: createId('PAY') })
  useEffect(() => {
    if (!salesPeriodMenuOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !salesPeriodMenuRef.current?.contains(event.target)) setSalesPeriodMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSalesPeriodMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [salesPeriodMenuOpen])
  useEffect(() => {
    if (!stockAvailabilityOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStockAvailabilityOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [stockAvailabilityOpen])
  useEffect(() => {
    if (!creditActionMenuFor) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !creditActionMenuRef.current?.contains(event.target)) {
        setCreditActionMenuFor(null)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCreditActionMenuFor(null)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [creditActionMenuFor])
  const canCreate = currentUser.roles.some((role) => ['Sales Manager', 'General Manager', 'Super Admin'].includes(role))
  const pendingOrdersQuery = useQuery({
    queryKey: ['sales-pending-orders'],
    queryFn: listOrders,
    enabled: mode === 'sales',
  })
  const pendingOrders = (pendingOrdersQuery.data ?? [])
    .filter((order) => order.status === 'Pending' && !order.archivedAt)
    .sort((left, right) => {
      if (left.priority !== right.priority) return left.priority === 'High' ? -1 : 1
      return left.createdAt.localeCompare(right.createdAt)
    })
  const confirmOrderMutation = useMutation({
    mutationFn: (orderId: string) => confirmOrder(orderId),
    onSuccess: async (order) => {
      setPendingOrderMessage(`${order.reference} confirmed and stock reserved.`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-pending-orders'] }),
        queryClient.invalidateQueries({ queryKey: productQueryKey }),
      ])
    },
    onError: (error: Error) => setPendingOrderMessage(errorMessage(error)),
  })
  const stockProductsQuery = useQuery({
    queryKey: productQueryKey,
    queryFn: listBakeryOrderCatalog,
    enabled: mode === 'sales',
  })
  const stockProducts = stockProductsQuery.data ?? []
  const productsWithAvailableStock = stockProducts.filter((product) => product.availableQuantity > 0).length
  const visibleSales = useMemo(() => state.sales.filter((sale) => {
    const searchable = `${sale.reference} ${sale.customer} ${sale.product} ${sale.lines?.map((line) => line.productName).join(' ') ?? ''}`.toLowerCase()
    if (!searchable.includes(search.toLowerCase())) return false
    if (mode === 'credit') return sale.paymentTerms === 'Credit'
    return true
  }).sort((left, right) => right.date.localeCompare(left.date)), [state, search, mode])
  const outstandingSales = visibleSales.filter((sale) => paidAmountForSale(sale.id, state.payments) < sale.total)
  const overdueSales = outstandingSales.filter((sale) => Boolean(sale.dueDate && sale.dueDate < today()))
  const paidSales = visibleSales.filter((sale) => paidAmountForSale(sale.id, state.payments) >= sale.total)
  const salesOwners = useQuery({
    queryKey: ['sales-owners'],
    queryFn: listSalesOwners,
    enabled: mode === 'credit',
  })
  const reminderSettings = useQuery({
    queryKey: ['credit-reminder-settings'],
    queryFn: getCreditReminderSettings,
    enabled: mode === 'credit' && currentUser.roles.some((role) => ['General Manager', 'Super Admin'].includes(role)),
  })
  const customerStatement = useQuery({
    queryKey: ['credit-statement', statementCustomerId],
    queryFn: () => getCreditCustomerStatement(statementCustomerId),
    enabled: Boolean(statementCustomerId),
  })
  const todayDate = today()
  const salesWeekStart = salesPeriodStart('week', todayDate)
  const soldQuantityByVariant = new Map<string, number>()
  for (const sale of state.sales) {
    const saleDate = sale.date.slice(0, 10)
    if (saleDate < salesWeekStart || saleDate > todayDate) continue
    for (const line of sale.lines ?? []) {
      if (!line.variantId || !Number.isSafeInteger(line.packs) || line.packs < 1) continue
      soldQuantityByVariant.set(
        line.variantId,
        (soldQuantityByVariant.get(line.variantId) ?? 0) + line.packs,
      )
    }
  }
  const topSellingStockProducts = stockProducts
    .map((product) => ({
      ...product,
      soldQuantity: soldQuantityByVariant.get(product.id) ?? 0,
    }))
    .filter((product) => product.soldQuantity > 0)
    .sort((left, right) =>
      right.soldQuantity - left.soldQuantity ||
      left.sku.localeCompare(right.sku) ||
      left.id.localeCompare(right.id),
    )
    .slice(0, 2)
  const stockProductsByTab = {
    stocked: stockProducts.filter((product) => product.stockState === 'stocked'),
    low_stock: stockProducts.filter((product) => product.stockState === 'low_stock'),
    out_of_stock: stockProducts.filter((product) => product.stockState === 'out_of_stock'),
  }
  const periodStartDate = salesPeriodStart(salesPeriod, todayDate)
  const periodSalesTotal = sum(state.sales
    .filter((sale) => {
      const saleDate = sale.date.slice(0, 10)
      return saleDate >= periodStartDate && saleDate <= todayDate
    })
    .map((sale) => sale.total))
  const outstandingBalance = sum(state.sales.map((sale) =>
    Math.max(0, sale.total - paidAmountForSale(sale.id, state.payments)),
  ))
  const creditOutstandingBalance = sum(outstandingSales.map((sale) =>
    Math.max(0, sale.total - paidAmountForSale(sale.id, state.payments)),
  ))
  const dueSoonWindow = Math.max(...(reminderSettings.data?.settings.daysBeforeDue ?? [7]))
  const dueSoonSales = outstandingSales.filter((sale) =>
    Boolean(sale.dueDate && sale.dueDate >= todayDate && sale.dueDate <= new Date(Date.parse(`${todayDate}T00:00:00.000Z`) + dueSoonWindow * 86400000).toISOString().slice(0, 10)),
  )
  const needsReviewSales = visibleSales.filter((sale) => sale.creditNeedsReview || !sale.customerId || !sale.dueDate || !sale.assignedTo)
  const creditTabs = [
    { id: 'outstanding' as const, label: 'Outstanding', count: outstandingSales.length },
    { id: 'due-soon' as const, label: 'Due soon', count: dueSoonSales.length },
    { id: 'overdue' as const, label: 'Overdue', count: overdueSales.length },
    { id: 'settled' as const, label: 'Settled', count: paidSales.length },
    { id: 'review' as const, label: 'Needs review', count: needsReviewSales.length },
  ]
  const creditSalesForView = mode !== 'credit' ? visibleSales : (
    creditView === 'due-soon' ? dueSoonSales :
      creditView === 'overdue' ? overdueSales :
        creditView === 'settled' ? paidSales :
          creditView === 'review' ? needsReviewSales : outstandingSales
  )
  const submitCreditReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!reviewSale) return
    setReviewSaving(true)
    setReviewError('')
    try {
      const updated = await updateCreditSale(reviewSale.id, {
        customerId: reviewCustomerId || undefined,
        dueDate: reviewDueDate || undefined,
        assignedTo: reviewOwner || null,
      })
      onSaleUpdated(updated, state.payments.filter((payment) => payment.saleId === updated.id))
      setReviewSale(null)
    } catch (error) {
      setReviewError(errorMessage(error))
    } finally {
      setReviewSaving(false)
    }
  }

  const saveReminderSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSettingsSaving(true)
    setSettingsError('')
    try {
      const parseThresholds = (value: string) => {
        const parts = value.split(',').map((item) => item.trim())
        if (parts.some((item) => !/^\d+$/.test(item))) throw new Error('Enter comma-separated whole numbers for reminder days.')
        const values = parts.map(Number)
        if (!values.length || values.length > 10 || new Set(values).size !== values.length) {
          throw new Error('Provide between 1 and 10 distinct reminder days.')
        }
        return values
      }
      const daysBeforeDue = parseThresholds(settingsDraft.daysBeforeDue)
      const daysAfterDue = parseThresholds(settingsDraft.daysAfterDue)
      await updateCreditReminderSettings({
        daysBeforeDue,
        daysAfterDue,
        repeatOverdueEveryDays: Number(settingsDraft.repeatOverdueEveryDays),
        escalateAfterDays: Number(settingsDraft.escalateAfterDays),
      })
      await queryClient.invalidateQueries({ queryKey: ['credit-reminder-settings'] })
      setSettingsOpen(false)
    } catch (error) {
      setSettingsError(errorMessage(error))
    } finally {
      setSettingsSaving(false)
    }
  }

  const submitSale = async (input: Parameters<typeof createSale>[0]) => {
    const result = await createSale(input)
    if (!result.sale.receiptNumber) throw new ApiError('Sale was not completed because the server did not return its receipt number.', 502)
    onSaleUpdated(result.sale, result.payments)
    await queryClient.invalidateQueries({ queryKey: productQueryKey })
    setShowForm(false)
    setReceiptSale(result.sale)
    return result.sale
  }

  const submitPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!paymentSale) return
    setPaymentSaving(true)
    setPaymentError('')
    try {
      const result = await recordSalePayment(paymentSale.id, {
        amount: paymentDraft.amount,
        date: paymentDraft.date,
        method: paymentDraft.method,
        txnID: paymentDraft.txnID || undefined,
        note: paymentDraft.note || undefined,
        idempotencyKey: paymentKey.current.value,
      })
      const updatedSale = {
        ...paymentSale,
        paidAmount: result.payments.reduce((total, payment) => total + payment.amount, 0),
        status: result.payments.reduce((total, payment) => total + payment.amount, 0) >= paymentSale.total ? 'Paid' as const : 'Pending' as const,
        payments: result.payments,
      }
      onSaleUpdated(updatedSale, result.payments)
      setPaymentSale(null)
      paymentKey.current.value = createId('PAY')
      setPaymentDraft({ amount: 0, date: today(), method: 'Cash', txnID: '', note: '' })
    } catch (error) {
      setPaymentError(errorMessage(error))
    } finally {
      setPaymentSaving(false)
    }
  }

  if (salesLoading) return <section role="status" className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading sales from the server…</section>
  if (salesError) return <section role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"><h2 className="font-semibold">Sales data could not be loaded</h2><p className="mt-2">{salesError}</p><button type="button" onClick={onRetrySales} className="mt-3 rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold">Retry</button></section>

  return (
    <div className="animate-in fade-in duration-300">
      <header className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><div className="mb-2 text-xs font-medium text-slate-400">Workspace / Sales Department</div><h2 className="text-2xl font-bold tracking-tight">{mode === 'credit' ? 'Credit Sales' : 'Sales'}</h2><p className="mt-1 text-sm text-slate-500">{mode === 'credit' ? 'Track outstanding customer balances and record repayments.' : 'Record catalog-priced sales, dispatch finished stock, and issue receipts.'}</p></div>
        <div className="flex gap-2"><button type="button" onClick={() => exportCsv(mode === 'credit' ? 'credit-sales.csv' : 'sales.csv', visibleSales.map((sale) => ({ reference: sale.receiptNumber || sale.reference, customer: sale.customer, date: sale.date, products: sale.product, total: sale.total, paid: paidAmountForSale(sale.id, state.payments), balance: Math.max(0, sale.total - paidAmountForSale(sale.id, state.payments)), paymentTerms: sale.paymentTerms }))) } className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"><Download className="size-4" /> Export CSV</button>{mode === 'sales' && canCreate && <button type="button" onClick={() => setShowForm(true)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground"><Plus className="size-4" /> Add sale</button>}</div>
      </header>
      {mode === 'sales' ? <section className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs text-slate-500">Sales {salesPeriodLabels[salesPeriod].toLowerCase()}</div>
            <div ref={salesPeriodMenuRef} className="relative -mt-1 -mr-1">
              <button
                type="button"
                aria-label={`Sales period: ${salesPeriodLabels[salesPeriod]}`}
                aria-haspopup="menu"
                aria-expanded={salesPeriodMenuOpen}
                onClick={() => setSalesPeriodMenuOpen((open) => !open)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                {salesPeriodLabels[salesPeriod]} <ChevronDown className={`size-3 transition-transform ${salesPeriodMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {salesPeriodMenuOpen && <div role="menu" aria-label="Sales period" className="absolute right-0 z-20 mt-1 min-w-32 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                {(Object.keys(salesPeriodLabels) as SalesPeriod[]).map((period) => (
                  <button
                    key={period}
                    type="button"
                    role="menuitem"
                    aria-current={salesPeriod === period ? 'true' : undefined}
                    onClick={() => { setSalesPeriod(period); setSalesPeriodMenuOpen(false) }}
                    className={`w-full rounded-md px-3 py-2 text-left text-xs font-medium ${salesPeriod === period ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50'}`}
                  >{salesPeriodLabels[period]}</button>
                ))}
              </div>}
            </div>
          </div>
          <div className="mt-1 font-bold"><AnimatedMoney value={periodSalesTotal} /></div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Outstanding balance</div><div className="mt-1 font-bold"><AnimatedMoney value={outstandingBalance} /></div></div>
        <article className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold text-slate-600">Total pending orders</h3><span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-semibold uppercase text-amber-700">Awaiting confirmation</span></div>
          {pendingOrdersQuery.isLoading ? <p role="status" className="mt-2 text-[10px] text-slate-400">Loading pending orders…</p>
            : pendingOrdersQuery.isError ? <div className="mt-2"><p role="alert" className="text-[10px] text-rose-700">Pending orders could not be loaded.</p><button type="button" onClick={() => { void pendingOrdersQuery.refetch() }} className="mt-1 text-[10px] font-semibold text-primary hover:underline">Retry</button></div>
              : <><p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{pendingOrders.length} <span className="text-xs font-medium text-slate-500">{pendingOrders.length === 1 ? 'order' : 'orders'}</span></p>
                <ul aria-label="Pending order requiring attention" className="mt-2 max-h-28 space-y-2 overflow-y-auto border-t border-slate-100 pt-2">
                  {pendingOrders.length ? pendingOrders.slice(0, 1).map((order) => <li key={order.id} className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="min-w-0"><span className="block truncate font-semibold text-slate-700">{order.customer}</span><span className="block truncate text-slate-400">{order.reference} · requested {formatDate(order.requestedDate)}{order.priority === 'High' ? ' · High priority' : ''}</span></span>
                    {canCreate && <button type="button" disabled={confirmOrderMutation.isPending} onClick={() => { setPendingOrderMessage(''); confirmOrderMutation.mutate(order.id) }} className="shrink-0 rounded-md bg-emerald-50 px-2 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-wait disabled:opacity-50">{confirmOrderMutation.isPending && confirmOrderMutation.variables === order.id ? 'Confirming…' : 'Confirm'}</button>}
                  </li>) : <li className="py-1 text-[10px] text-slate-400">No orders are awaiting confirmation.</li>}
                </ul>
                {!canCreate && pendingOrders.length > 0 && <p className="mt-2 text-[10px] text-slate-400">A sales manager can confirm these orders.</p>}
                {pendingOrderMessage && <p role={confirmOrderMutation.isError ? 'alert' : 'status'} className={`mt-2 border-t border-slate-100 pt-2 text-[10px] ${confirmOrderMutation.isError ? 'text-rose-700' : 'text-emerald-700'}`}>{pendingOrderMessage}</p>}
              </>}
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-600">Bakery stock availability</h3>
            <button type="button" onClick={() => setStockAvailabilityOpen(true)} disabled={stockProductsQuery.isError || stockProductsQuery.isLoading} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">See all</button>
          </div>
          {stockProductsQuery.isLoading ? <p role="status" className="mt-2 text-[10px] text-slate-400">Loading bakery stock…</p>
            : stockProductsQuery.isError ? <div className="mt-2"><p role="alert" className="text-[10px] text-rose-700">Bakery stock could not be loaded.</p><button type="button" onClick={() => { void stockProductsQuery.refetch() }} className="mt-1 text-[10px] font-semibold text-primary hover:underline">Retry</button></div>
              : <>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{productsWithAvailableStock.toLocaleString()} <span className="text-xs font-medium text-slate-500">bakery variants with stock</span></p>
                <p className="mt-2 border-t border-slate-100 pt-2 text-[9px] font-semibold uppercase tracking-wide text-slate-400">Most sold this week</p>
                <ul aria-label="Top-selling bakery products this week" className="mt-1 max-h-24 space-y-1 overflow-y-auto">
                  {topSellingStockProducts.length ? topSellingStockProducts.map((product) => (
                    <li key={product.id} className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="min-w-0 truncate font-medium text-slate-600">{product.name} · {product.sku}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-slate-500">Sold {product.soldQuantity} · {product.availableQuantity} {product.saleUnit}</span>
                    </li>
                  )) : <li className="text-[10px] text-slate-400">No bakery products sold this week.</li>}
                </ul>
              </>}
        </article>
      </section> : <section className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Outstanding credit</div><div className="mt-1 font-bold"><AnimatedMoney value={creditOutstandingBalance} /></div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Overdue credit sales</div><div className="mt-1 font-bold">{overdueSales.length}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Settled credit sales</div><div className="mt-1 font-bold">{paidSales.length}</div></div>
      </section>}
      {mode === 'credit' && <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 border-b border-slate-200">{creditTabs.map((tab) => <button key={tab.id} type="button" aria-pressed={creditView === tab.id} onClick={() => setCreditView(tab.id)} className={`border-b-2 px-3 py-2 text-xs font-semibold ${creditView === tab.id ? 'border-[#6d28d9] text-[#6d28d9]' : 'border-transparent text-slate-500'}`}>{tab.label}<span className="ml-2 text-slate-400">{tab.count}</span></button>)}</div>
        <div className="flex items-center gap-2"><label className="text-xs font-semibold text-slate-600">Customer statement
          <select value={statementCustomerId} onChange={(event) => setStatementCustomerId(event.target.value)} className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs">
            <option value="">Choose customer</option>{[...new Map(visibleSales.filter((sale) => sale.customerId).map((sale) => [sale.customerId!, sale.customer])).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>{currentUser.roles.some((role) => ['General Manager', 'Super Admin'].includes(role)) && <button type="button" onClick={() => { const settings = reminderSettings.data?.settings; if (settings) setSettingsDraft({ daysBeforeDue: settings.daysBeforeDue.join(', '), daysAfterDue: settings.daysAfterDue.join(', '), repeatOverdueEveryDays: String(settings.repeatOverdueEveryDays), escalateAfterDays: String(settings.escalateAfterDays) }); setSettingsOpen(true) }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">Reminder settings</button>}</div>
      </div>}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 p-4"><label className="flex max-w-md items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><Search className="size-4 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search receipt, customer, or product" className="w-full bg-transparent text-xs outline-none" /></label></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase text-slate-400"><tr>{(mode === 'credit' ? ['Receipt No.', 'Date', 'Due date', 'Customer', 'Owner', 'Products', 'Total', 'Paid / balance', 'Payment status', 'Actions'] : ['Receipt No.', 'Date', 'Customer', 'Products', 'Total', 'Paid / balance', 'Payment status', 'Actions']).map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>
          {creditSalesForView.map((sale) => {
            const paid = paidAmountForSale(sale.id, state.payments)
            const balance = Math.max(0, sale.total - paid)
            const receiptActionLabel = balance > 0 ? 'Invoice' : 'Receipt'
            const productNames = sale.lines?.map((line) => `${line.productName} × ${line.packs} ${line.saleUnit || 'unit'}`).join(', ') || sale.product
            return <tr key={sale.id} className="border-t border-slate-100 text-slate-600"><td className="px-4 py-3 font-semibold text-slate-800">{sale.receiptNumber || sale.reference}</td><td className="px-4 py-3">{formatDate(sale.date)}</td>{mode === 'credit' && <td className={`px-4 py-3 ${sale.dueDate && sale.dueDate < todayDate && balance > 0 ? 'font-semibold text-rose-700' : ''}`}>{sale.dueDate ? formatDate(sale.dueDate) : 'Needs review'}</td>}<td className="px-4 py-3">{sale.customer}</td>{mode === 'credit' && <td className="px-4 py-3">{salesOwners.data?.find((owner) => owner.id === sale.assignedTo)?.name || 'Unassigned'}</td>}<td className="max-w-72 truncate px-4 py-3" title={productNames}>{productNames}</td><td className="px-4 py-3 font-semibold">{money(sale.total)}</td><td className="px-4 py-3">{money(paid)} / {money(balance)}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${balance ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{paymentStateForSale(sale, state.payments)}</span></td><td className="px-4 py-3">
              {mode === 'credit' ? <div ref={creditActionMenuFor === sale.id ? creditActionMenuRef : null} className="relative flex justify-end">
                <button
                  type="button"
                  aria-label={`Actions for credit sale ${sale.reference}`}
                  aria-haspopup="menu"
                  aria-expanded={creditActionMenuFor === sale.id}
                  onClick={() => setCreditActionMenuFor((current) => current === sale.id ? null : sale.id)}
                  className="grid size-8 place-items-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
                ><Ellipsis className="size-4" /></button>
                {creditActionMenuFor === sale.id && <div role="menu" aria-label={`Actions for credit sale ${sale.reference}`} className="absolute right-0 top-full z-30 mt-1 min-w-44 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
                  <button type="button" role="menuitem" onClick={() => { setCreditActionMenuFor(null); setReceiptSale(sale) }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium hover:bg-slate-50">View {receiptActionLabel.toLowerCase()}</button>
                  {(sale.creditNeedsReview || !sale.dueDate || !sale.assignedTo) && <button type="button" role="menuitem" onClick={() => { setCreditActionMenuFor(null); setReviewSale(sale); setReviewDueDate(sale.dueDate || ''); setReviewOwner(sale.assignedTo || ''); setReviewCustomerId(sale.customerId || ''); setReviewError('') }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium hover:bg-slate-50">Review credit details</button>}
                  {balance > 0 && <button type="button" role="menuitem" onClick={() => { setCreditActionMenuFor(null); if (paymentKey.current.saleId !== sale.id) paymentKey.current = { saleId: sale.id, value: createId('PAY') }; setPaymentSale(sale); setPaymentDraft({ amount: balance, date: today(), method: 'Cash', txnID: '', note: '' }); setPaymentError('') }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium hover:bg-slate-50">Record payment</button>}
                </div>}
              </div> : <div className="flex gap-1">
                <button type="button" aria-label={`View ${receiptActionLabel.toLowerCase()} ${sale.reference}`} onClick={() => setReceiptSale(sale)} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1.5"><Eye className="size-3.5" /> {receiptActionLabel}</button>
                {balance > 0 && <button type="button" onClick={() => { if (paymentKey.current.saleId !== sale.id) paymentKey.current = { saleId: sale.id, value: createId('PAY') }; setPaymentSale(sale); setPaymentDraft({ amount: balance, date: today(), method: 'Cash', txnID: '', note: '' }); setPaymentError('') }} className="rounded border border-slate-200 px-2 py-1.5">Record payment</button>}
              </div>}
            </td></tr>
          })}
        </tbody></table></div>
        {!visibleSales.length && <div className="py-14 text-center text-sm text-slate-500">No sales found.</div>}
      </section>
      {stockAvailabilityOpen && mode === 'sales' && <div className="fixed inset-0 z-[78] grid place-items-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setStockAvailabilityOpen(false) }}>
        <section role="dialog" aria-modal="true" aria-labelledby="bakery-stock-dialog-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-2xl">
          <header className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 id="bakery-stock-dialog-title" className="text-base font-bold">Bakery stock availability</h2>
              <p className="mt-1 text-xs text-slate-500">Active sellable products, current eligible stock, and their low-stock thresholds.</p>
            </div>
            <button type="button" aria-label="Close bakery stock availability" onClick={() => setStockAvailabilityOpen(false)} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><X className="size-4" /></button>
          </header>
          <div className="p-5">
            <div role="tablist" aria-label="Bakery stock state" className="flex gap-1 overflow-x-auto border-b border-slate-200">
              {(Object.keys(bakeryStockTabLabels) as BakeryStockTab[]).map((tab) => (
                <button
                  key={tab}
                  id={`bakery-stock-tab-${tab}`}
                  type="button"
                  role="tab"
                  aria-selected={stockAvailabilityTab === tab}
                  aria-controls="bakery-stock-tabpanel"
                  onClick={() => setStockAvailabilityTab(tab)}
                  className={`shrink-0 border-b-2 px-3 py-2 text-xs font-semibold ${stockAvailabilityTab === tab ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
                >
                  {bakeryStockTabLabels[tab]} <span className="ml-1 tabular-nums">{stockProductsByTab[tab].length}</span>
                </button>
              ))}
            </div>
            <div
              id="bakery-stock-tabpanel"
              role="tabpanel"
              aria-labelledby={`bakery-stock-tab-${stockAvailabilityTab}`}
              className="mt-3"
            >
              {stockProductsByTab[stockAvailabilityTab].length ? (
                <ul className="divide-y divide-slate-100">
                  {stockProductsByTab[stockAvailabilityTab].map((product) => (
                    <li key={product.id} className="flex flex-col justify-between gap-2 py-3 text-xs sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800">{product.name}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">{product.familyName} · {product.sku}</p>
                      </div>
                      <div className="shrink-0 sm:text-right">
                        <p className={`font-semibold tabular-nums ${product.stockState === 'out_of_stock' ? 'text-rose-700' : product.stockState === 'low_stock' ? 'text-amber-700' : 'text-emerald-700'}`}>
                          {product.availableQuantity.toLocaleString()} {product.saleUnit}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">Low stock at {product.lowStockThreshold.toLocaleString()} {product.saleUnit}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-10 text-center text-xs text-slate-500">No active products in the {bakeryStockTabLabels[stockAvailabilityTab].toLowerCase()} category.</p>
              )}
            </div>
          </div>
        </section>
      </div>}
      {customerStatement.data && <div className="fixed inset-0 z-[72] grid place-items-center bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setStatementCustomerId('') }}><section role="dialog" aria-modal="true" aria-label="Customer credit statement" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl"><div className="flex items-start justify-between"><div><h2 className="font-bold">{customerStatement.data.customer.name} credit statement</h2><p className="mt-1 text-xs text-slate-500">Credit sales and payments recorded for this customer.</p></div><button type="button" aria-label="Close customer statement" onClick={() => setStatementCustomerId('')}><X className="size-4" /></button></div><div className="my-4 grid grid-cols-3 gap-2 text-xs"><div className="rounded bg-slate-50 p-3">Credit <strong className="mt-1 block">{money(customerStatement.data.summary.totalCredit)}</strong></div><div className="rounded bg-slate-50 p-3">Paid <strong className="mt-1 block">{money(customerStatement.data.summary.totalPaid)}</strong></div><div className="rounded bg-slate-50 p-3">Outstanding <strong className="mt-1 block">{money(customerStatement.data.summary.outstanding)}</strong></div></div><div className="divide-y divide-slate-100">{customerStatement.data.sales.map((sale) => <div key={sale.id} className="flex justify-between py-3 text-xs"><span>{sale.receiptNumber} · due {sale.dueDate ? formatDate(sale.dueDate) : 'Needs review'} · {sale.payments.length} payment(s)</span><strong>{money(sale.balance)} balance</strong></div>)}</div></section></div>}
      {customerStatement.isError && statementCustomerId && <p role="alert" className="mb-3 text-xs text-rose-700">Customer statement could not be loaded.</p>}
      {settingsOpen && <div className="fixed inset-0 z-[75] grid place-items-center bg-slate-950/40 p-4"><section role="dialog" aria-modal="true" aria-label="Credit reminder settings" className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"><h2 className="font-bold">Credit reminder thresholds</h2><p className="mt-1 text-xs text-slate-500">Days are measured in Africa/Kampala calendar time. Use comma-separated whole days.</p><form onSubmit={(event) => { void saveReminderSettings(event) }} className="mt-4 space-y-3"><label className="block text-xs font-semibold">Days before due<input required value={settingsDraft.daysBeforeDue} onChange={(event) => setSettingsDraft({ ...settingsDraft, daysBeforeDue: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" /></label><label className="block text-xs font-semibold">Days overdue for alerts<input required value={settingsDraft.daysAfterDue} onChange={(event) => setSettingsDraft({ ...settingsDraft, daysAfterDue: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" /></label><label className="block text-xs font-semibold">Weekly repeats after escalation (days)<input required type="number" min="1" max="90" value={settingsDraft.repeatOverdueEveryDays} onChange={(event) => setSettingsDraft({ ...settingsDraft, repeatOverdueEveryDays: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" /></label><label className="block text-xs font-semibold">Escalate to General Managers after (days overdue)<input required type="number" min="1" max="365" value={settingsDraft.escalateAfterDays} onChange={(event) => setSettingsDraft({ ...settingsDraft, escalateAfterDays: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" /></label>{settingsError && <p role="alert" className="text-xs text-rose-700">{settingsError}</p>}<div className="flex justify-end gap-2"><button type="button" disabled={settingsSaving} onClick={() => setSettingsOpen(false)} className="rounded border border-slate-200 px-3 py-2 text-xs">Cancel</button><button type="submit" disabled={settingsSaving} className="rounded bg-primary px-3 py-2 text-xs text-primary-foreground">{settingsSaving ? 'Saving…' : 'Save settings'}</button></div></form></section></div>}
      {reviewSale && <div className="fixed inset-0 z-[75] grid place-items-center bg-slate-950/40 p-4"><section role="dialog" aria-modal="true" aria-label="Review credit sale" className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"><h2 className="font-bold">Review credit sale</h2><p className="mt-1 text-xs text-slate-500">{reviewSale.reference} · {reviewSale.customer}</p><form onSubmit={(event) => { void submitCreditReview(event) }} className="mt-4 space-y-3"><label className="block text-xs font-semibold">Customer<select required disabled={!customersAvailable} value={reviewCustomerId} onChange={(event) => setReviewCustomerId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"><option value="">Choose customer</option>{state.customers.filter((customer) => customer.status === 'Active').map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>{!customersAvailable && <div className="flex items-center justify-between rounded bg-amber-50 p-2 text-xs text-amber-800"><span>Saved customer data is unavailable.</span><button type="button" onClick={onRetryCustomers} className="font-semibold underline">Retry</button></div>}<label className="block text-xs font-semibold">Due date<input required type="date" value={reviewDueDate} onChange={(event) => setReviewDueDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" /></label><label className="block text-xs font-semibold">Assigned owner<select value={reviewOwner} onChange={(event) => setReviewOwner(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2"><option value="">Unassigned</option>{salesOwners.data?.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}</select></label>{reviewError && <p role="alert" className="text-xs text-rose-700">{reviewError}</p>}<div className="flex justify-end gap-2"><button type="button" disabled={reviewSaving} onClick={() => setReviewSale(null)} className="rounded border border-slate-200 px-3 py-2 text-xs">Cancel</button><button type="submit" disabled={reviewSaving || !customersAvailable} className="rounded bg-primary px-3 py-2 text-xs text-primary-foreground disabled:opacity-50">{reviewSaving ? 'Saving…' : 'Save review'}</button></div></form></section></div>}
      {showForm && <SaleForm customers={customersAvailable ? state.customers : []} customersAvailable={customersAvailable} onRetryCustomers={onRetryCustomers} user={currentUser} onCancel={() => setShowForm(false)} onSubmit={submitSale} />}
      {receiptSale && <SaleReceipt sale={receiptSale} companyName={state.companyProfile.tradingName || state.companyProfile.legalName} companyLogoUrl={state.companyProfile.logo.url} mobileMoneyPayments={state.companyProfile.mobileMoneyPayments} onClose={() => setReceiptSale(null)} />}
      {paymentSale && <div className="fixed inset-0 z-[75] grid place-items-center bg-slate-950/40 p-4"><section role="dialog" aria-modal="true" className="w-full max-w-lg rounded-xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-start justify-between"><div><h2 className="font-bold">Record payment</h2><p className="mt-1 text-xs text-slate-500">{paymentSale.reference} · Balance {money(Math.max(0, paymentSale.total - paidAmountForSale(paymentSale.id, state.payments)))}</p></div><button type="button" aria-label="Close payment form" onClick={() => setPaymentSale(null)} className="rounded p-1 text-slate-400"><X className="size-4" /></button></div><form onSubmit={(event) => { void submitPayment(event) }} className="space-y-3"><label className="block text-xs font-semibold">Amount (UGX)<input required type="number" min="1" step="1" value={paymentDraft.amount} onChange={(event) => setPaymentDraft({ ...paymentDraft, amount: Number(event.target.value) })} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label><label className="block text-xs font-semibold">Date<input required type="date" value={paymentDraft.date} onChange={(event) => setPaymentDraft({ ...paymentDraft, date: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label><label className="block text-xs font-semibold">Method<select value={paymentDraft.method} onChange={(event) => setPaymentDraft({ ...paymentDraft, method: event.target.value as SalePayment['method'] })} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm">{paymentMethods.map((method) => <option key={method}>{method}</option>)}</select></label><label className="block text-xs font-semibold">Transaction ID <span className="font-normal text-slate-400">Optional</span><input value={paymentDraft.txnID} onChange={(event) => setPaymentDraft({ ...paymentDraft, txnID: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label><label className="block text-xs font-semibold">Note <span className="font-normal text-slate-400">Optional</span><textarea value={paymentDraft.note} onChange={(event) => setPaymentDraft({ ...paymentDraft, note: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" /></label>{paymentError && <p role="alert" className="rounded bg-rose-50 p-2 text-xs text-rose-800">{paymentError}</p>}<div className="flex justify-end gap-2 pt-2"><button type="button" disabled={paymentSaving} onClick={() => setPaymentSale(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Cancel</button><button type="submit" disabled={paymentSaving} className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">{paymentSaving ? 'Saving…' : 'Save payment'}</button></div></form></section></div>}
    </div>
  )
}
