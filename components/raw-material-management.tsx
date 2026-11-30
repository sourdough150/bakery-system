'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Icons from 'lucide-react'
import { createId, exportCsv, exportLegacyRawMaterialMigration, formatDate, money } from '@/lib/erp'
import {
  adjustRawMaterialStock,
  listBakeryProductionBatches,
  configureRawMaterialLocation,
  createProductionMaterial,
  deleteProductionMaterial,
  listInventoryResponsibleUsers,
  listProductionMaterialMovements,
  listProductionMaterialLots,
  listRawMaterialCounts,
  listProductionMaterials,
  listRawMaterialAlerts,
  receiveProductionMaterial,
  transferRawMaterialStock,
  updateProductionMaterial,
  type ProductionMaterial,
  type RawMaterialAlert,
  type RawMaterialLocationBalance,
  type RawMaterialMovementType,
  type RawMovementRecord,
  type RawMaterialCountRecord,
  type RawMaterialLotRecord,
  type BakeryBatchRecord,
  submitRawMaterialCount,
} from '@/lib/user-api'

type View = 'Inventory' | 'Lots' | 'Stock-in history' | 'Bakery production use' | 'Packaging' | 'All movements' | 'Low stock'
type Dialog = 'material' | 'editMaterial' | 'deleteMaterial' | 'receipt' | 'adjustment' | 'transfer' | 'location' | null
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const inputClass = 'mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring/30 disabled:bg-slate-50 disabled:text-slate-400'
const queryKey = ['raw-material-inventory']

type PackagingLevelInput = { name: string; quantity: string }
type UsagePeriod = 'all' | 'today' | 'week' | 'month'
type MessageTone = 'success' | 'error' | 'info'
const materialCategories = ['Ingredients', 'Packaging', 'Cleaning supplies', 'Chemicals', 'Fuel and lubricants', 'Spare parts', 'Maintenance materials', 'General supplies']

function usagePeriodRange(period: UsagePeriod) {
  const end = today()
  const date = new Date(`${end}T00:00:00.000Z`)
  if (period === 'today') return { from: end, to: end }
  if (period === 'week') {
    const weekday = date.getUTCDay() || 7
    date.setUTCDate(date.getUTCDate() - weekday + 1)
    return { from: date.toISOString().slice(0, 10), to: end }
  }
  if (period === 'month') return { from: `${end.slice(0, 7)}-01`, to: end }
  return { from: '', to: '' }
}

function packagingChoices(material?: ProductionMaterial) {
  if (!material) return []
  if (!material.packagingLevels?.length) {
    return [{ name: material.unit, baseUnitsPerPackage: 1 }]
  }
  let baseUnitsPerPackage = 1
  return material.packagingLevels.map((level) => {
    baseUnitsPerPackage *= level.quantity
    return { name: level.name, baseUnitsPerPackage }
  })
}

function describePackaging(material: ProductionMaterial) {
  const levels = material.packagingLevels ?? []
  let baseUnitsPerPackage = 1
  return levels.map((level, index) => {
    baseUnitsPerPackage *= level.quantity
    const contained = index === 0
      ? `${level.quantity.toLocaleString()} ${material.unit}`
      : `${level.quantity.toLocaleString()} ${levels[index - 1].name} = ${baseUnitsPerPackage.toLocaleString()} ${material.unit}`
    return `1 ${level.name} = ${contained}`
  }).join('; ')
}

function packageBreakdown(quantity: number, material: ProductionMaterial) {
  const choices = packagingChoices(material).slice().reverse()
  let remainder = quantity
  const breakdown = choices.flatMap((choice) => {
    const count = Math.floor((remainder + Number.EPSILON) / choice.baseUnitsPerPackage)
    remainder -= count * choice.baseUnitsPerPackage
    return count > 0 ? [`${count.toLocaleString()} ${choice.name}`] : []
  })
  if (remainder > 0 || !breakdown.length) {
    breakdown.push(`${remainder.toLocaleString()} ${material.unit}`)
  }
  return breakdown.join(' + ')
}

function messageFor(error: unknown) {
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs font-semibold text-slate-600">{label}{children}</label>
}

function Metric({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: string; tone: 'purple' | 'amber' | 'rose' | 'blue' }) {
  const Icon = (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[icon] ?? Icons.Boxes
  const color = tone === 'purple' ? 'bg-secondary text-primary' : tone === 'amber' ? 'bg-amber-50 text-amber-700' : tone === 'rose' ? 'bg-rose-50 text-rose-700' : 'bg-sky-50 text-sky-700'
  return <article className="rounded-lg border border-slate-200 bg-white p-4"><span className={`grid size-9 place-items-center rounded-md ${color}`}><Icon className="size-4" /></span><div className="mt-3 text-xl font-bold">{value}</div><h3 className="mt-0.5 text-xs font-semibold text-slate-700">{label}</h3><p className="mt-1 text-[10px] text-slate-500">{detail}</p></article>
}

function locationFor(material: ProductionMaterial, location: string) {
  return material.locations.find((item) => item.location === location)
}

function stockStatus(balance: RawMaterialLocationBalance) {
  return balance.quantity <= 0 ? 'Out of stock' : balance.quantity <= balance.reorderThreshold ? 'Low stock' : 'In stock'
}

function statusClass(status: string) {
  return status === 'In stock' ? 'bg-emerald-50 text-emerald-700' : status === 'Low stock' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
}

export default function RawMaterialManagement({
  canEdit,
}: {
  canEdit: boolean
}) {
  const client = useQueryClient()
  const [view, setView] = useState<View>('Inventory')
  const [search, setSearch] = useState('')
  const [locationFilter, setLocationFilter] = useState('All locations')
  const [movementFilter, setMovementFilter] = useState('All movement types')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [selectedMaterial, setSelectedMaterial] = useState<ProductionMaterial | null>(null)
  const [selectedLocation, setSelectedLocation] = useState('')
  const [usagePeriod, setUsagePeriod] = useState<UsagePeriod>('all')
  const [usageFrom, setUsageFrom] = useState('')
  const [usageTo, setUsageTo] = useState('')
  const [bakeryFamilyFilter, setBakeryFamilyFilter] = useState('')
  const [expandedUsageId, setExpandedUsageId] = useState('')
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState<MessageTone>('info')
  const showSuccess = (text: string) => { setMessageTone('success'); setMessage(text) }
  const showError = (text: string) => { setMessageTone('error'); setMessage(text) }
  const clearMessage = () => { setMessageTone('info'); setMessage('') }

  const workspace = useQuery({
    queryKey,
    queryFn: async () => {
      const [materials, movements, alerts, users, lots, batches] = await Promise.all([
        listProductionMaterials(),
        listProductionMaterialMovements(),
        listRawMaterialAlerts(),
        listInventoryResponsibleUsers(),
        listProductionMaterialLots({ limit: 200 }),
        listBakeryProductionBatches(),
      ])
      return {
        materials: materials.materials,
        movements: movements.movements,
        alerts: alerts.alerts,
        users: users.users,
        lots: lots.lots,
        batches: batches.batches,
      }
    },
  })

  const physicalCounts = useQuery({
    queryKey: ['raw-material-counts'],
    queryFn: () => listRawMaterialCounts({ limit: 200 }),
  })
  const data = workspace.data
  const materials = data?.materials ?? []
  const movements = data?.movements ?? []
  const receiptMovements = movements.filter((movement) => movement.type === 'Receipt')
  const alerts = data?.alerts ?? []
  const users = data?.users ?? []
  const lots = data?.lots ?? []
  const batches = data?.batches ?? []
  const locations = [...new Set(materials.flatMap((material) => material.locations.map((balance) => balance.location)))].sort()
  const visibleBakeryBatches = useMemo(() => {
    const period = usagePeriodRange(usagePeriod)
    const from = usageFrom || period.from
    const to = usageTo || period.to
    return batches.filter((batch) =>
      batch.status === 'completed'
      && (!bakeryFamilyFilter || batch.familyId === bakeryFamilyFilter)
      && (!from || batch.productionDate >= from)
      && (!to || batch.productionDate <= to),
    ).sort((left, right) => right.productionDate.localeCompare(left.productionDate) || right.reference.localeCompare(left.reference))
  }, [batches, usagePeriod, usageFrom, usageTo, bakeryFamilyFilter])

  const visibleMaterials = useMemo(() => materials.filter((material) => {
    const text = `${material.name} ${material.code} ${material.category} ${material.unit} ${material.locations.map((balance) => balance.location).join(' ')}`.toLowerCase()
    return text.includes(search.trim().toLowerCase())
      && (locationFilter === 'All locations' || material.locations.some((balance) => balance.location === locationFilter))
  }).sort((left, right) => left.name.localeCompare(right.name)), [materials, search, locationFilter])

  const visibleMovements = useMemo(() => movements.filter((movement) => {
    const text = `${movement.reference} ${movement.receiptReference ?? ''} ${movement.materialName} ${movement.supplier ?? ''} ${movement.sourceReference ?? ''} ${movement.reason ?? ''}`.toLowerCase()
    return text.includes(search.trim().toLowerCase())
      && (movementFilter === 'All movement types' || movement.type === movementFilter)
      && (locationFilter === 'All locations' || movement.fromLocation === locationFilter || movement.toLocation === locationFilter)
      && (!dateFrom || movement.date >= dateFrom)
      && (!dateTo || movement.date <= dateTo)
  }).sort((left, right) => right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt)), [movements, search, movementFilter, locationFilter, dateFrom, dateTo])

  const visibleLots = useMemo(() => lots.filter((lot) => {
    const text = `${lot.internalLotCode} ${lot.supplierLotReference} ${lot.supplier} ${lot.material?.name ?? ''} ${lot.material?.code ?? ''} ${lot.locations.map((balance) => balance.location).join(' ')}`.toLowerCase()
    return text.includes(search.trim().toLowerCase())
      && (locationFilter === 'All locations' || lot.locations.some((balance) => balance.location === locationFilter))
  }).sort((left, right) => (left.expiryDate ?? '9999-12-31').localeCompare(right.expiryDate ?? '9999-12-31')), [lots, search, locationFilter])

  const receiptGroups = useMemo(() => {
    const groups = new Map<string, RawMovementRecord[]>()
    receiptMovements.forEach((movement) => {
      const reference = movement.receiptReference || movement.reference
      groups.set(reference, [...(groups.get(reference) ?? []), movement])
    })
    return [...groups.entries()].map(([reference, rows]) => ({
      reference,
      rows,
      date: rows.reduce((latest, row) => row.date > latest ? row.date : latest, ''),
      supplier: rows.find((row) => row.supplier)?.supplier ?? 'Not recorded',
      location: [...new Set(rows.map((row) => row.toLocation).filter(Boolean))].join(', '),
      quantity: rows.reduce((total, row) => total + row.quantity, 0),
      value: rows.reduce((total, row) => total + row.quantity * (row.unitCost ?? 0), 0),
    })).filter((group) => `${group.reference} ${group.supplier} ${group.rows.map((row) => row.materialName).join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()))
  }, [receiptMovements, search])

  const allBalances = materials.flatMap((material) => material.locations.map((balance) => ({ material, balance })))
  const lowStockCount = allBalances.filter(({ balance }) => balance.quantity <= balance.reorderThreshold).length
  const outOfStockCount = allBalances.filter(({ balance }) => balance.quantity <= 0).length
  const month = today().slice(0, 7)
  const receivedThisMonth = receiptMovements.filter((movement) => movement.date.startsWith(month)).reduce((total, movement) => total + movement.quantity * (movement.unitCost ?? 0), 0)
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey }),
      client.invalidateQueries({ queryKey: ['production-workspace'] }),
    ])
  }
  const mutationOptions = (success: string) => ({
    onSuccess: async () => { showSuccess(success); await refresh() },
    onError: (error: Error) => showError(messageFor(error)),
  })
  const createMaterialMutation = useMutation({
    mutationFn: createProductionMaterial,
    ...mutationOptions('Raw material added to the shared inventory catalog.'),
  })
  const updateMaterialMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Parameters<typeof updateProductionMaterial>[1] }) => updateProductionMaterial(id, input),
    onSuccess: async () => {
      setDialog(null)
      showSuccess('Raw material profile updated.')
      await refresh()
    },
    onError: (error: Error) => showError(messageFor(error)),
  })
  const deleteMaterialMutation = useMutation({
    mutationFn: deleteProductionMaterial,
    onSuccess: async (result) => {
      setDialog(null)
      setSelectedMaterial(null)
      showSuccess(`Raw material deleted. Removed ${result.deletedStock.toLocaleString()} ${result.deletedUnit} of current stock; ${result.preservedMovementCount} historical movements were retained.`)
      await refresh()
    },
    onError: (error: Error) => showError(messageFor(error)),
  })
  const receiptMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Parameters<typeof receiveProductionMaterial>[1] }) => receiveProductionMaterial(id, input),
    ...mutationOptions('Stock receipt recorded.'),
  })
  const adjustmentMutation = useMutation({
    mutationFn: adjustRawMaterialStock,
    ...mutationOptions('Stock adjustment recorded.'),
  })
  const transferMutation = useMutation({
    mutationFn: transferRawMaterialStock,
    ...mutationOptions('Stock transfer recorded.'),
  })
  const locationMutation = useMutation({
    mutationFn: ({ id, location, input }: { id: string; location: string; input: { reorderThreshold: number; responsibleUserId: string | null } }) => configureRawMaterialLocation(id, location, input),
    ...mutationOptions('Location threshold and responsible person saved.'),
  })
  const submitForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    clearMessage()
    if (dialog === 'material' || dialog === 'editMaterial') {
      const input = {
        code: String(form.get('code')).trim(),
        name: String(form.get('name')).trim(),
        category: String(form.get('category')).trim(),
        unit: String(form.get('unit')).trim(),
        trackingMode: String(form.get('trackingMode')) as 'recipe-consumption' | 'physical-count',
        lotTrackingRequired: form.get('lotTrackingRequired') === 'on',
        packagingLevels: form.getAll('packagingName').map((name, index) => ({
          name: String(name).trim(),
          quantity: Number(form.getAll('packagingQuantity')[index]),
        })),
      }
      if (dialog === 'material') createMaterialMutation.mutate(input)
      else if (selectedMaterial) updateMaterialMutation.mutate({ id: selectedMaterial.id, input })
    } else if (dialog === 'deleteMaterial' && selectedMaterial) {
      deleteMaterialMutation.mutate(selectedMaterial.id)
    } else if (dialog === 'receipt') {
      const id = String(form.get('materialId'))
      const dateLabelType = String(form.get('dateLabelType') || '')
      receiptMutation.mutate({
        id,
        input: {
          packageQuantity: Number(form.get('packageQuantity')),
          packageUnit: String(form.get('packageUnit')).trim(),
          packagePrice: Number(form.get('packagePrice')),
          date: String(form.get('date')),
          location: String(form.get('location')).trim(),
          reference: String(form.get('reference') || '').trim() || undefined,
          reason: String(form.get('reason')).trim(),
          supplier: String(form.get('supplier')).trim(),
          sourceReference: String(form.get('sourceReference') || '').trim() || undefined,
          supplierLotReference: String(form.get('supplierLotReference') || '').trim() || undefined,
          expiryDate: String(form.get('expiryDate') || '') || undefined,
          dateLabelType: dateLabelType ? dateLabelType as 'use_by' | 'best_before' : undefined,
          idempotencyKey: createId('RM-RECEIPT'),
        },
      })
    } else if (dialog === 'adjustment') {
      adjustmentMutation.mutate({
        materialId: String(form.get('materialId')),
        location: String(form.get('location')).trim(),
        direction: String(form.get('direction')) as 'in' | 'out',
        quantity: Number(form.get('quantity')),
        date: String(form.get('date')),
        reference: String(form.get('reference') || '').trim() || undefined,
        reason: String(form.get('reason')).trim(),
        idempotencyKey: createId('RM-ADJ'),
      })
    } else if (dialog === 'transfer') {
      transferMutation.mutate({
        materialId: String(form.get('materialId')),
        fromLocation: String(form.get('fromLocation')).trim(),
        toLocation: String(form.get('toLocation')).trim(),
        quantity: Number(form.get('quantity')),
        date: String(form.get('date')),
        reference: String(form.get('reference') || '').trim() || undefined,
        reason: String(form.get('reason')).trim(),
        idempotencyKey: createId('RM-TRANSFER'),
      })
    } else if (dialog === 'location' && selectedMaterial) {
      locationMutation.mutate({
        id: selectedMaterial.id,
        location: selectedLocation,
        input: {
          reorderThreshold: Number(form.get('reorderThreshold')),
          responsibleUserId: String(form.get('responsibleUserId') || '') || null,
        },
      })
    }
  }

  const exportCurrent = () => {
    if (view === 'Inventory') {
      exportCsv('raw-material-inventory.csv', visibleMaterials.flatMap((material) => material.locations.map((balance) => ({
        code: material.code, name: material.name, category: material.category, location: balance.location,
        quantity: balance.quantity, unit: material.unit, reorderThreshold: balance.reorderThreshold,
        responsible: balance.responsibleUserName ?? '', status: stockStatus(balance),
      }))))
    } else if (view === 'Stock-in history') {
      exportCsv('raw-material-stock-in-history.csv', receiptGroups.map((receipt) => ({
        reference: receipt.reference, date: receipt.date, supplier: receipt.supplier, location: receipt.location,
        lines: receipt.rows.map((movement) => `${movement.materialName}: ${movement.receiptPackaging ? `${movement.receiptPackaging.packageQuantity} ${movement.receiptPackaging.packageUnit} (${movement.quantity} ${movement.unit})` : `${movement.quantity} ${movement.unit}`}`).join('; '),
        quantity: receipt.quantity, valueUGX: receipt.value,
      })))
    } else if (view === 'Bakery production use') {
      exportCsv('bakery-production-material-use.csv', visibleBakeryBatches.flatMap((batch) => {
        const lines = [
          ...batch.ingredients
            .filter((line) => line.actualQuantity > 0)
            .map((line) => ({ materialName: line.materialName, quantity: line.actualQuantity, unit: line.unit, lotAllocations: line.lotAllocations ?? [] })),
          ...batch.outputs.flatMap((output) => (output.packagingMaterials ?? [])
            .filter((line) => line.actualQuantity > 0)
            .map((line) => ({ materialName: line.materialName, quantity: line.actualQuantity, unit: line.unit, lotAllocations: line.lotAllocations }))),
        ]
        return lines.map((line) => ({
          date: batch.productionDate,
          batch: batch.reference,
          productFamily: batch.familyName,
          location: batch.location,
          material: line.materialName,
          quantity: line.quantity,
          unit: line.unit,
          lots: line.lotAllocations.map((lot) => `${lot.internalLotCode}: ${lot.quantity} ${line.unit}`).join('; '),
        }))
      }))
    } else if (view === 'Low stock') {
      exportCsv('raw-material-low-stock.csv', alerts.map((alert) => {
        const material = materials.find((item) => item.id === (typeof alert.materialId === 'string' ? alert.materialId : alert.materialId.id))
        return { material: material?.name ?? '', code: material?.code ?? '', location: alert.location, quantity: alert.currentQuantity, threshold: alert.reorderThreshold, responsible: typeof alert.recipientUserId === 'object' ? alert.recipientUserId?.name ?? '' : '' }
      }))
    } else {
      exportCsv('raw-material-movements.csv', visibleMovements.map((movement) => ({
        date: movement.date, reference: movement.reference, material: movement.materialName, type: movement.type,
        quantity: movement.quantity, unit: movement.unit, from: movement.fromLocation ?? '', to: movement.toLocation ?? '',
        supplier: movement.supplier ?? '', sourceReference: movement.sourceReference ?? '', reason: movement.reason ?? '', actor: movement.actor,
      })))
    }
  }

  const exportLegacyMigration = () => {
    try {
      const content = exportLegacyRawMaterialMigration()
      const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'legacy-raw-material-migration.json'
      link.click()
      URL.revokeObjectURL(url)
      showSuccess('Legacy inventory export downloaded. Review it with the backend migration dry run before importing.')
    } catch (error) {
      showError(messageFor(error))
    }
  }

  if (workspace.isLoading) return <section className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading raw-material inventory…</section>
  if (workspace.isError) return <section className="rounded-xl border border-rose-200 bg-rose-50 p-6"><h2 className="font-semibold text-rose-800">Raw-material inventory could not be loaded</h2><p className="mt-2 text-sm text-rose-700">{messageFor(workspace.error)}</p><button type="button" onClick={() => workspace.refetch()} className="mt-3 rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-800">Retry</button></section>

  const isPending = createMaterialMutation.isPending || updateMaterialMutation.isPending || deleteMaterialMutation.isPending || receiptMutation.isPending || adjustmentMutation.isPending || transferMutation.isPending || locationMutation.isPending

  return <div className="animate-in fade-in duration-300">
    <header className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><div className="mb-2 text-xs font-medium text-slate-400">Workspace / Inventory Department</div><h2 className="text-2xl font-bold tracking-tight">Raw material management</h2><p className="mt-1 text-sm text-slate-500">Shared material stock, receipts, traceable movements, and daily production consumption.</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={exportCurrent} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"><Icons.Download className="size-4" /> Export</button>
        <button type="button" onClick={exportLegacyMigration} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"><Icons.Archive className="size-4" /> Export legacy data</button>
      </div>
    </header>

    <section aria-label="Raw material summary" className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Materials tracked" value={String(materials.length)} detail="Shared catalog used by product recipes" icon="Boxes" tone="purple" />
      <Metric label="Low-stock locations" value={String(lowStockCount)} detail="At or below configured location threshold" icon="TriangleAlert" tone="amber" />
      <Metric label="Out-of-stock locations" value={String(outOfStockCount)} detail="No available quantity at location" icon="PackageX" tone="rose" />
      <Metric label="Received this month" value={money(receivedThisMonth)} detail="Stock-in value · transfers excluded" icon="PackageCheck" tone="blue" />
    </section>

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div role="tablist" aria-label="Raw material views" className="flex gap-1 overflow-x-auto border-b border-slate-200 px-4 pt-2">
        {(['Inventory', 'Lots', 'Stock-in history', 'Bakery production use', 'Packaging', 'All movements', 'Low stock'] as View[]).map((item) => <button key={item} type="button" role="tab" aria-selected={view === item} onClick={() => setView(item)} className={`shrink-0 border-b-2 px-3 py-3 text-xs font-semibold ${view === item ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{item}<span className="ml-2 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">{item === 'Inventory' ? materials.length : item === 'Lots' ? lots.length : item === 'Stock-in history' ? receiptGroups.length : item === 'Bakery production use' ? batches.filter((batch) => batch.status === 'completed').length : item === 'Packaging' ? physicalCounts.data?.counts.length ?? 0 : item === 'All movements' ? movements.length : alerts.length}</span></button>)}
      </div>
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 xl:flex-row xl:items-center xl:justify-between">
        <div><h3 className="text-sm font-bold">{view}</h3><p className="mt-1 text-xs text-slate-500">{view === 'Bakery production use' ? `${visibleBakeryBatches.length} completed bakery batches · quantities come from actual ingredient and packaging usage` : view === 'Packaging' ? 'Record physical packaging stock and reconcile ledger variances by location.' : view === 'Inventory' ? `${visibleMaterials.length} materials · balances are maintained per location` : view === 'Lots' ? `${visibleLots.length} supplier lots · production use allocates eligible lots by FEFO` : view === 'Stock-in history' ? `${receiptGroups.length} receipts` : view === 'Low stock' ? `${alerts.length} active alerts · in-app notifications are queued` : `${visibleMovements.length} movements`}</p></div>
        {view !== 'Bakery production use' && view !== 'Packaging' && <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><Icons.Search className="size-4 text-slate-400" /><input aria-label={`Search ${view}`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search material or reference" className="w-44 bg-transparent text-xs outline-none" /></label>
          {view === 'Inventory' || view === 'Lots' ? <select aria-label={`${view} location`} value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><option>All locations</option>{locations.map((location) => <option key={location}>{location}</option>)}</select> : view !== 'Low stock' && <><select aria-label="Filter movement type" value={movementFilter} onChange={(event) => setMovementFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><option>All movement types</option>{(['Opening balance', 'Receipt', 'Stock in', 'Stock out', 'Production use', 'Production use correction', 'Transfer', 'Adjustment increase', 'Adjustment decrease'] as RawMaterialMovementType[]).map((type) => <option key={type}>{type}</option>)}</select><input aria-label="From date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="rounded-lg border border-slate-200 px-2 py-2 text-xs" /><input aria-label="To date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="rounded-lg border border-slate-200 px-2 py-2 text-xs" /></>}
        </div>}
      </div>

      {view !== 'Bakery production use' && view !== 'Packaging' && <div className="flex justify-end gap-2 border-b border-slate-100 px-4 py-3">
        {canEdit && view === 'Inventory' && <button type="button" onClick={() => { setDialog('material'); clearMessage() }} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"><Icons.PackagePlus className="size-4" /> Add material</button>}
        {canEdit && view === 'Stock-in history' && <button type="button" onClick={() => { setDialog('receipt'); clearMessage() }} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"><Icons.ArrowDownToLine className="size-4" /> Record stock-in</button>}
        {canEdit && view === 'All movements' && <>
          <button type="button" onClick={() => { setDialog('adjustment'); clearMessage() }} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"><Icons.SlidersHorizontal className="size-4" /> Adjust stock</button>
          <button type="button" onClick={() => { setDialog('transfer'); clearMessage() }} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"><Icons.ArrowLeftRight className="size-4" /> Transfer stock</button>
        </>}
      </div>}

      {view === 'Inventory' && <InventoryTable
        materials={visibleMaterials}
        locationFilter={locationFilter}
        canEdit={canEdit}
        onConfigure={(material, location) => { setSelectedMaterial(material); setSelectedLocation(location); setDialog('location'); clearMessage() }}
        onEdit={(material) => { setSelectedMaterial(material); setDialog('editMaterial'); clearMessage() }}
        onDelete={(material) => { setSelectedMaterial(material); setDialog('deleteMaterial'); clearMessage() }}
      />}
      {view === 'Lots' && <LotTable lots={visibleLots} />}
      {view === 'Stock-in history' && <ReceiptTable groups={receiptGroups} />}
      {view === 'All movements' && <MovementTable movements={visibleMovements} />}
      {view === 'Low stock' && <AlertTable alerts={alerts.filter((alert) => {
        const materialId = typeof alert.materialId === 'string' ? alert.materialId : alert.materialId.id
        const material = materials.find((item) => item.id === materialId)
        return `${material?.name ?? ''} ${material?.code ?? ''} ${alert.location}`.toLowerCase().includes(search.trim().toLowerCase())
      })} materials={materials} />}
      {view === 'Packaging' && <EndOfDayCounts
        materials={materials.filter((material) => material.trackingMode === 'physical-count' || material.lotTrackingRequired)}
        lots={lots}
        counts={physicalCounts.data?.counts ?? []}
        locations={locations}
        canEdit={canEdit}
        onSaved={() => { void physicalCounts.refetch(); void workspace.refetch() }}
      />}
      {view === 'Bakery production use' && <BakeryProductionUseView
        batches={visibleBakeryBatches}
        period={usagePeriod}
        onPeriod={(period) => { setUsagePeriod(period); setUsageFrom(''); setUsageTo('') }}
        from={usageFrom}
        onFrom={(value) => { setUsageFrom(value); setUsagePeriod('all') }}
        to={usageTo}
        onTo={(value) => { setUsageTo(value); setUsagePeriod('all') }}
        familyFilter={bakeryFamilyFilter}
        onFamilyFilter={setBakeryFamilyFilter}
        expandedId={expandedUsageId}
        onToggleBatch={(id) => setExpandedUsageId((current) => current === id ? '' : id)}
      />}

      {(message || isPending) && <p
        role={messageTone === 'error' && !isPending ? 'alert' : 'status'}
        className={`border-t px-4 py-3 text-xs ${isPending ? 'border-amber-200 bg-amber-50 text-amber-800' : messageTone === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800' : messageTone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
      >{isPending ? 'Saving inventory change…' : message}</p>}
      <footer className="border-t border-slate-100 px-4 py-3 text-[10px] text-slate-400">Ingredient and packaging deductions are recorded as part of bakery production batches.</footer>
    </section>

    {dialog && canEdit && <InventoryDialog
      mode={dialog}
      key={`${dialog}-${selectedMaterial?.id ?? ''}`}
      materials={materials}
      locations={locations}
      users={users}
      material={selectedMaterial}
      location={selectedLocation}
      onClose={() => { if (!isPending) setDialog(null) }}
      onSubmit={submitForm}
      pending={isPending}
      message={message}
      messageTone={messageTone}
    />}
  </div>
}

function EndOfDayCounts({
  materials,
  lots,
  counts,
  locations,
  canEdit,
  onSaved,
}: {
  materials: ProductionMaterial[]
  lots: RawMaterialLotRecord[]
  counts: RawMaterialCountRecord[]
  locations: string[]
  canEdit: boolean
  onSaved: () => void
}) {
  const [materialId, setMaterialId] = useState('')
  const [location, setLocation] = useState(locations[0] ?? 'Main Warehouse')
  const [countDate, setCountDate] = useState(today())
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [lotQuantities, setLotQuantities] = useState<Record<string, Record<string, string>>>({})
  const material = materials.find((item) => item.id === materialId)
  const packageUnits = material?.packagingLevels ?? []
  const units = [...packageUnits.map((level) => level.name), material?.unit ?? 'pieces']
  const currentQuantity = material ? locationFor(material, location)?.quantity ?? 0 : 0
  const currentLots = material?.lotTrackingRequired
    ? lots.filter((lot) => lot.materialId === material.id && lot.locations.some((balance) => balance.location === location && balance.quantity > 0))
    : []
  const quantityFromEntries = (entries: Record<string, string>) => material
    ? packageUnits.reduce((total, level) => {
      const conversion = packagingChoices(material).find((choice) => choice.name === level.name)
      const entered = Number(entries[level.name] || 0)
      return total + (Number.isInteger(entered) && entered >= 0 ? entered : 0) * (conversion?.baseUnitsPerPackage ?? 0)
    }, Number(entries[material.unit] || 0))
    : 0
  const countedQuantity = material?.lotTrackingRequired
    ? currentLots.reduce((total, lot) => total + quantityFromEntries(lotQuantities[lot.id] ?? {}), 0)
    : quantityFromEntries(quantities)
  const liveVariance = countedQuantity - currentQuantity
  const submitMutation = useMutation({
    mutationFn: submitRawMaterialCount,
    onSuccess: () => onSaved(),
  })
  const entries = () => units.filter((unit) => unit).map((unit) => ({ name: unit, quantity: Math.max(0, Number.parseInt(quantities[unit] || '0', 10) || 0) }))
  const input = () => ({
    materialId,
    location,
    countDate,
    packageEntries: material?.lotTrackingRequired ? [] : entries(),
    ...(material?.lotTrackingRequired ? {
      lotCounts: currentLots.map((lot) => ({
        lotId: lot.id,
        packageEntries: units.map((unit) => ({
          name: unit,
          quantity: Math.max(0, Number.parseInt(lotQuantities[lot.id]?.[unit] || '0', 10) || 0),
        })),
      })),
    } : {}),
    idempotencyKey: `${countDate}:${materialId}:${location}:${createId('count')}`,
  })
  const countHasInput = material?.lotTrackingRequired
    ? currentLots.length > 0 && currentLots.every((lot) => units.some((unit) => lotQuantities[lot.id]?.[unit] !== undefined && lotQuantities[lot.id][unit] !== ''))
    : units.some((unit) => quantities[unit] !== undefined && quantities[unit] !== '')

  const packageQuantityChanged = (unit: string, value: string) => {
    setQuantities((current) => ({ ...current, [unit]: value }))
  }

  return <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(240px,320px)]">
    <section className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Physical-count material">
          <select value={materialId} onChange={(event) => { setMaterialId(event.target.value); setQuantities({}); setLotQuantities({}) }} className={inputClass}>
            <option value="">Select material</option>
            {materials.map((item) => <option key={item.id} value={item.id}>{item.name}{item.lotTrackingRequired ? ' · lot tracked' : ''}</option>)}
          </select>
        </Field>
        <Field label="Location"><select value={location} onChange={(event) => setLocation(event.target.value)} className={inputClass}>{locations.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field>
        <Field label="Count date"><input type="date" value={countDate} onChange={(event) => setCountDate(event.target.value)} className={inputClass} /></Field>
      </div>
      {!materials.length ? <EmptyState title="No physical-count materials" detail="Create a raw material and choose a non-ingredient category, such as Packaging, to enable physical counts." /> : material && <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="flex items-start justify-between gap-3">
          <div><h4 className="text-sm font-bold text-slate-800">{material.lotTrackingRequired ? 'Lot-by-lot count' : 'Package count'}</h4><p className="mt-1 text-xs text-slate-500">{material.lotTrackingRequired ? 'Count each lot independently so count variances preserve supplier traceability.' : 'Enter whole quantities for the units found in your physical count.'}</p></div>
          <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-600 shadow-sm">{material.unit}</span>
        </div>
        <div className="mt-4 grid gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 sm:grid-cols-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-sky-700">Current stock</div>
            <div className="mt-1 text-sm font-bold text-sky-950">{currentQuantity.toLocaleString()} {material.unit}</div>
            <div className="mt-0.5 text-xs text-sky-800">{packageBreakdown(currentQuantity, material)}</div>
          </div>
          <div className="border-t border-sky-200 pt-2 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-sky-700">Count entered</div>
            <div className="mt-1 text-sm font-bold text-sky-950">{countedQuantity.toLocaleString()} {material.unit}</div>
            <div className={`mt-0.5 text-xs font-semibold ${liveVariance === 0 ? 'text-sky-800' : liveVariance > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              Variance: {liveVariance > 0 ? '+' : ''}{liveVariance.toLocaleString()} {material.unit}
            </div>
          </div>
        </div>
        {material.lotTrackingRequired ? <div className="mt-4 space-y-3">
          {!currentLots.length && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">There are no identified lots with stock at this location. Reconcile or receive stock before submitting a lot-level count.</p>}
          {currentLots.map((lot) => {
            const lotBalance = lot.locations.find((balance) => balance.location === location)?.quantity ?? 0
            return <article key={lot.id} className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap justify-between gap-2"><div><h5 className="text-xs font-bold">{lot.internalLotCode}</h5><p className="mt-1 text-[10px] text-slate-500">Supplier lot: {lot.supplierLotReference || 'Unknown'}{lot.expiryDate ? ` · ${lot.dateLabelType === 'use_by' ? 'Use by' : 'Best before'} ${formatDate(lot.expiryDate)}` : ''}</p></div><span className="text-xs font-semibold">{lotBalance.toLocaleString()} {material.unit} expected</span></div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{units.map((unit, index) => <div key={unit}>
                <label className="text-[10px] font-semibold text-slate-600" htmlFor={`lot-count-${lot.id}-${index}`}>{unit} count</label>
                <input id={`lot-count-${lot.id}-${index}`} type="number" min="0" step="1" inputMode="numeric" value={lotQuantities[lot.id]?.[unit] ?? ''} onChange={(event) => setLotQuantities((current) => ({ ...current, [lot.id]: { ...(current[lot.id] ?? {}), [unit]: event.target.value } }))} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring/30" />
              </div>)}</div>
            </article>
          })}
        </div> : <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {units.map((unit, index) => <div key={unit} className="rounded-lg border border-slate-200 bg-white p-3">
            <label className="text-xs font-semibold text-slate-600" htmlFor={`count-package-${index}`}>{unit} count</label>
            {unit !== material.unit && <div className="mt-1 text-[10px] text-slate-500">{describePackaging(material).split('; ').find((description) => description.startsWith(`1 ${unit} =`))}</div>}
            <input
              id={`count-package-${index}`}
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={quantities[unit] ?? ''}
              placeholder="Enter quantity"
              onChange={(event) => packageQuantityChanged(unit, event.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-primary focus:ring-2 focus:ring-ring/30"
            />
          </div>)}
        </div>}
        {currentQuantity <= 0
          ? <p role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">This material is out of stock at {location}; physical counts are unavailable until stock is received.</p>
          : <div className="mt-4 flex justify-end">
            <button type="button" disabled={!canEdit || submitMutation.isPending || !countHasInput} onClick={() => submitMutation.mutate(input())} className="rounded-lg bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">{submitMutation.isPending ? 'Submitting…' : 'Submit count'}</button>
          </div>}
      </section>}
      {submitMutation.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{messageFor(submitMutation.error)}</p>}
    </section>
    <aside className="space-y-4">
      <section className="rounded-xl border border-slate-200 p-4">
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Count variance</h4>
        {material ? <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[['Expected', currentQuantity], ['Counted', countedQuantity], ['Variance', liveVariance]].map(([label, value]) => <div key={String(label)} className="rounded-lg bg-slate-50 px-2 py-3"><div className="text-sm font-bold text-slate-800">{Number(value).toLocaleString()}</div><div className="mt-1 text-[10px] text-slate-500">{label} {label !== 'Variance' ? material.unit : ''}</div></div>)}
        </div> : <p className="mt-3 text-xs text-slate-500">Select a material to compare your count with current stock.</p>}
      </section>
      <section className="rounded-xl border border-slate-200 p-4">
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Recent counts</h4>
        {!counts.length ? <p className="mt-3 text-xs text-slate-500">No counts recorded yet.</p> : <div className="mt-3 space-y-2">
          {counts.slice(0, 6).map((count) => <article key={count.id} className="rounded-lg border border-slate-100 p-3">
            <div className="flex items-start justify-between gap-2"><div><div className="text-xs font-bold text-slate-800">{count.materialName}</div><div className="mt-1 text-[10px] text-slate-500">{count.location} · {count.countDate}</div></div><span className={`rounded-full px-2 py-1 text-[9px] font-bold ${count.status === 'submitted' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{count.status}</span></div>
            <div className="mt-2 text-xs text-slate-600">Variance: <strong>{count.variance.toLocaleString()} {count.unit}</strong></div>
          </article>)}
        </div>}
      </section>
    </aside>
  </div>
}

function InventoryTable({ materials, locationFilter, canEdit, onConfigure, onEdit, onDelete }: { materials: ProductionMaterial[]; locationFilter: string; canEdit: boolean; onConfigure: (material: ProductionMaterial, location: string) => void; onEdit: (material: ProductionMaterial) => void; onDelete: (material: ProductionMaterial) => void }) {
  if (!materials.length) return <EmptyState title="No raw materials yet" detail="Add a shared raw material, then record stock receipts to establish its balance." />
  const rows = materials.flatMap((material) => {
    const balances = locationFilter === 'All locations'
      ? material.locations
      : material.locations.filter((balance) => balance.location === locationFilter)
    return balances.map((balance) => ({ material, balance }))
  })
  if (!rows.length) return <EmptyState title="No stock configured at this location" detail="Receive or transfer stock to this location to add a balance record." />
  return <div className="overflow-x-auto"><table className="w-full min-w-230 text-left text-xs"><thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-400"><tr>{['Code', 'Material', 'Category', 'Location', 'Available', 'Reorder level', 'Responsible', 'Status', ...(canEdit ? ['Actions'] : [])].map((label) => <th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody>{rows.map(({ material, balance }) => <InventoryRow
    key={`${material.id}-${balance.location}`}
    material={material}
    balance={balance}
    canEdit={canEdit}
    onConfigure={onConfigure}
    onEdit={onEdit}
    onDelete={onDelete}
  />)}</tbody></table></div>
}

function LotTable({ lots }: { lots: RawMaterialLotRecord[] }) {
  if (!lots.length) return <EmptyState title="No material lots yet" detail="Tracked ingredients receive a lot record when stock is received or when reviewed opening stock is migrated." />
  return <div className="overflow-x-auto"><table className="w-full min-w-230 text-left text-xs">
    <thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-400"><tr>{['Material', 'Internal lot', 'Supplier lot', 'Supplier', 'Received', 'Date label', 'Remaining', 'Locations', 'Status'].map((label) => <th key={label} className="px-3 py-3">{label}</th>)}</tr></thead>
    <tbody>{lots.map((lot) => {
      const expired = Boolean(lot.expiryDate && lot.expiryDate < today())
      const status = lot.status === 'available' && expired ? 'Expired · review/block' : lot.status
      return <tr key={lot.id} className="border-t border-slate-100 text-slate-600">
        <td className="px-3 py-3 font-semibold text-slate-800">{lot.material?.name ?? lot.materialId}<span className="mt-1 block text-[10px] font-normal text-slate-400">{lot.material?.unit}</span></td>
        <td className="px-3 py-3 font-mono">{lot.internalLotCode}</td>
        <td className="px-3 py-3">{lot.supplierLotReference || 'Unknown'}</td>
        <td className="px-3 py-3">{lot.supplier || 'Not recorded'}</td>
        <td className="px-3 py-3">{lot.receiptDate ? formatDate(lot.receiptDate) : 'Unknown'}</td>
        <td className="px-3 py-3">{lot.expiryDate ? `${lot.dateLabelType === 'use_by' ? 'Use by' : 'Best before'} ${formatDate(lot.expiryDate)}` : 'No date recorded'}</td>
        <td className="px-3 py-3 font-semibold">{lot.remainingQuantity.toLocaleString()} {lot.material?.unit}</td>
        <td className="px-3 py-3">{lot.locations.map((balance) => `${balance.location}: ${balance.quantity.toLocaleString()}`).join('; ') || 'No stock'}</td>
        <td className="px-3 py-3"><span className={`rounded-md px-2 py-1 text-[10px] font-semibold ${expired ? 'bg-rose-50 text-rose-700' : lot.status === 'quarantined' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{status}</span></td>
      </tr>
    })}</tbody>
  </table></div>
}

function InventoryRow({ material, balance, canEdit, onConfigure, onEdit, onDelete }: {
  material: ProductionMaterial
  balance: RawMaterialLocationBalance
  canEdit: boolean
  onConfigure: (material: ProductionMaterial, location: string) => void
  onEdit: (material: ProductionMaterial) => void
  onDelete: (material: ProductionMaterial) => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const status = stockStatus(balance)

  useEffect(() => {
    if (!menuOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  return <tr className="border-t border-slate-100 text-slate-600">
    <td className="px-3 py-3 font-mono">{material.code}</td>
    <td className="px-3 py-3 font-semibold text-slate-800">{material.name}<span className="mt-1 block text-[10px] font-normal text-slate-400">{material.unit}</span><span className="mt-1 block text-[10px] font-medium text-sky-700">{material.lotTrackingRequired ? 'Lot tracked' : 'Aggregate stock'}</span>{(material.packagingLevels?.length ?? 0) > 0 && <span className="mt-1 block max-w-80 text-[10px] font-normal text-slate-500">{describePackaging(material)}</span>}</td>
    <td className="px-3 py-3">{material.category}</td>
    <td className="px-3 py-3">{balance.location}</td>
    <td className="px-3 py-3 font-bold">{balance.quantity.toLocaleString()} {material.unit}</td>
    <td className="px-3 py-3">{balance.reorderThreshold.toLocaleString()} {material.unit}</td>
    <td className="px-3 py-3">{balance.responsibleUserName ?? 'Not assigned'}</td>
    <td className="px-3 py-3"><span className={`rounded-md px-2 py-1 text-[10px] font-semibold ${statusClass(status)}`}>{status}</span></td>
    {canEdit && <td className="px-3 py-3">
      <div ref={menuRef} className="relative flex justify-end">
        <button
          type="button"
          aria-label={`Actions for ${material.name} at ${balance.location}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="grid size-8 place-items-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
        ><Icons.Ellipsis className="size-4" /></button>
        {menuOpen && <div role="menu" className="absolute right-0 top-full z-20 mt-1 min-w-44 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onConfigure(material, balance.location) }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium hover:bg-slate-50">Threshold / owner</button>
          <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onEdit(material) }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium hover:bg-slate-50">Edit material</button>
          <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onDelete(material) }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50">Delete material</button>
        </div>}
      </div>
    </td>}
  </tr>
}

function ReceiptTable({ groups }: { groups: Array<{ reference: string; rows: RawMovementRecord[]; date: string; supplier: string; location: string; quantity: number; value: number }> }) {
  if (!groups.length) return <EmptyState title="No stock receipts yet" detail="Receipts you post will appear here grouped by receipt reference." />
  return <div className="overflow-x-auto"><table className="w-full min-w-180 text-left text-xs"><thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-400"><tr>{['Receipt reference', 'Date', 'Supplier', 'Material lines', 'Quantity in', 'Value', 'Location'].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{groups.map((group) => <tr key={group.reference} className="border-t border-slate-100"><td className="px-4 py-3 font-semibold">{group.reference}</td><td className="px-4 py-3">{formatDate(group.date)}</td><td className="px-4 py-3">{group.supplier}</td><td className="px-4 py-3">{group.rows.map((row) => `${row.materialName}: ${row.receiptPackaging ? `${row.receiptPackaging.packageQuantity} ${row.receiptPackaging.packageUnit} → ` : ''}${row.quantity} ${row.unit}`).join('; ')}</td><td className="px-4 py-3">{group.quantity.toLocaleString()}</td><td className="px-4 py-3">{money(group.value)}</td><td className="px-4 py-3">{group.location || '—'}</td></tr>)}</tbody></table></div>
}

function MovementTable({ movements }: { movements: RawMovementRecord[] }) {
  if (!movements.length) return <EmptyState title="No movements match" detail="Stock receipts, transfers, adjustments, and production usage will be traceable here." />
  return <div className="overflow-x-auto"><table className="w-full min-w-250 text-left text-xs"><thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-400"><tr>{['Date', 'Reference', 'Material', 'Movement', 'Quantity', 'Lot allocations', 'From', 'To', 'Supplier / reason', 'Actor'].map((label) => <th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody>{movements.map((movement) => <tr key={movement.id} className="border-t border-slate-100"><td className="px-3 py-3 whitespace-nowrap">{formatDate(movement.date)}</td><td className="px-3 py-3 font-semibold">{movement.reference}</td><td className="px-3 py-3">{movement.materialName}</td><td className="px-3 py-3">{movement.type}</td><td className={`px-3 py-3 font-semibold ${movement.direction === 'in' ? 'text-emerald-700' : movement.direction === 'out' ? 'text-rose-700' : ''}`}>{movement.direction === 'in' ? '+' : movement.direction === 'out' ? '−' : ''}{movement.quantity.toLocaleString()} {movement.unit}</td><td className="px-3 py-3">{movement.lotAllocations?.length ? movement.lotAllocations.map((lot) => `${lot.internalLotCode}: ${lot.quantity.toLocaleString()} ${movement.unit}${lot.bestBeforeReviewReason ? ' · supervisor review' : ''}`).join('; ') : 'Not lot allocated'}</td><td className="px-3 py-3">{movement.fromLocation ?? '—'}</td><td className="px-3 py-3">{movement.toLocation ?? '—'}</td><td className="px-3 py-3">{movement.supplier || movement.reason || movement.sourceReference || '—'}</td><td className="px-3 py-3">{movement.actor}</td></tr>)}</tbody></table></div>
}

function AlertTable({ alerts, materials }: { alerts: RawMaterialAlert[]; materials: ProductionMaterial[] }) {
  if (!alerts.length) return <EmptyState title="No active low-stock alerts" detail="An in-app notification is queued when stock reaches or falls below its configured location threshold." />
  return <div className="overflow-x-auto"><table className="w-full min-w-180 text-left text-xs"><thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-400"><tr>{['Material', 'Location', 'Available', 'Threshold', 'Responsible person', 'Alert state'].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{alerts.map((alert) => {
    const materialId = typeof alert.materialId === 'string' ? alert.materialId : alert.materialId.id
    const material = materials.find((item) => item.id === materialId)
    const recipient = typeof alert.recipientUserId === 'object' ? alert.recipientUserId?.name : ''
    return <tr key={alert.id} className="border-t border-slate-100"><td className="px-4 py-3 font-semibold">{material?.name ?? (typeof alert.materialId === 'object' ? alert.materialId.name : alert.materialId)}</td><td className="px-4 py-3">{alert.location}</td><td className="px-4 py-3 text-rose-700">{alert.currentQuantity.toLocaleString()} {material?.unit ?? ''}</td><td className="px-4 py-3">{alert.reorderThreshold.toLocaleString()} {material?.unit ?? ''}</td><td className="px-4 py-3">{recipient || 'No recipient assigned'}</td><td className="px-4 py-3">In-app notification queued</td></tr>
  })}</tbody></table></div>
}

function BakeryProductionUseView({ batches, period, onPeriod, from, onFrom, to, onTo, familyFilter, onFamilyFilter, expandedId, onToggleBatch }: {
  batches: BakeryBatchRecord[]
  period: UsagePeriod
  onPeriod: (value: UsagePeriod) => void
  from: string
  onFrom: (value: string) => void
  to: string
  onTo: (value: string) => void
  familyFilter: string
  onFamilyFilter: (value: string) => void
  expandedId: string
  onToggleBatch: (id: string) => void
}) {
  const invalidDateRange = Boolean(from && to && from > to)
  const materialsForBatch = (batch: BakeryBatchRecord) => [
    ...batch.ingredients
      .filter((line) => line.actualQuantity > 0)
      .map((line) => ({ ...line, quantity: line.actualQuantity, sourceLabel: 'ingredient' as const })),
    ...batch.outputs.flatMap((output) => (output.packagingMaterials ?? [])
      .filter((line) => line.actualQuantity > 0)
      .map((line) => ({ ...line, quantity: line.actualQuantity, sourceLabel: 'packaging' as const }))),
  ]
  return <div className="space-y-5 p-4">
    <p role="note" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-900">This view reports actual ingredient and packaging quantities from completed bakery batches. Historical beverage usage remains in the separate Legacy usage history tab.</p>
    <section className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div><h3 className="text-sm font-bold text-slate-900">Completed bakery batches</h3><p className="mt-1 text-xs text-slate-500">Open a batch to review actual quantities and raw-material lot allocations.</p></div>
        <span className="text-[11px] font-medium text-slate-500">{batches.length} {batches.length === 1 ? 'batch' : 'batches'}</span>
      </div>
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3 sm:p-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter bakery usage period">
          {([
            ['all', 'All time'],
            ['today', 'Today'],
            ['week', 'This week'],
            ['month', 'This month'],
          ] as Array<[UsagePeriod, string]>).map(([value, label]) => <button key={value} type="button" aria-pressed={period === value} onClick={() => onPeriod(value)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${period === value ? 'bg-slate-900 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-100'}`}>{label}</button>)}
        </div>
        <div className="grid gap-3 md:grid-cols-[minmax(12rem,1fr)_repeat(2,minmax(9rem,0.65fr))]">
          <label className="block text-[11px] font-semibold text-slate-500">Product family
            <select aria-label="Filter bakery usage by family" value={familyFilter} onChange={(event) => onFamilyFilter(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 outline-none focus:border-primary focus:ring-2 focus:ring-ring/30">
              <option value="">All product families</option>
              {Array.from(new Map(batches.map((batch) => [batch.familyId, batch.familyName] as const)).entries())
                .map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="block text-[11px] font-semibold text-slate-500">From date<input aria-label="Filter bakery usage from date" type="date" value={from} onChange={(event) => onFrom(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 outline-none focus:border-primary focus:ring-2 focus:ring-ring/30" /></label>
          <label className="block text-[11px] font-semibold text-slate-500">To date<input aria-label="Filter bakery usage to date" type="date" value={to} onChange={(event) => onTo(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 outline-none focus:border-primary focus:ring-2 focus:ring-ring/30" /></label>
        </div>
        {invalidDateRange && <p role="alert" className="text-xs font-medium text-rose-700">The start date must be on or before the end date.</p>}
        {(period !== 'all' || from || to || familyFilter) && <button type="button" onClick={() => { onFrom(''); onTo(''); onFamilyFilter(''); onPeriod('all') }} className="text-left text-xs font-semibold text-primary hover:underline">Clear filters</button>}
      </div>
      {batches.length ? <div className="space-y-3">
        {batches.map((batch) => {
          const expanded = expandedId === batch.id
          const lines = materialsForBatch(batch)
          return <article key={batch.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <button type="button" aria-expanded={expanded} onClick={() => onToggleBatch(batch.id)} className="flex w-full flex-col gap-2 p-4 text-left sm:flex-row sm:items-center sm:justify-between">
              <span><span className="block text-[11px] font-medium text-slate-500">{batch.productionDate} · {batch.reference}</span><span className="mt-0.5 block text-sm font-bold text-slate-900">{batch.familyName}</span></span>
              <span className="text-xs text-slate-600">Recipe v{batch.recipeVersion} · {batch.location} · {lines.length} material lines</span>
            </button>
            {expanded && <div className="border-t border-slate-100 p-4">
              {!lines.length ? <p className="text-xs text-slate-500">No actual ingredient or packaging quantities were recorded for this batch.</p> : <div className="space-y-2">
                {lines.map((line, index) => <div key={`${line.materialId}-${index}`} className="flex flex-col justify-between gap-1 rounded-lg bg-slate-50 px-3 py-2 text-xs sm:flex-row sm:items-center">
                  <span className="font-semibold text-slate-700">{line.materialName} · {line.sourceLabel}</span>
                  <span className="font-bold tabular-nums text-slate-900">{line.quantity.toLocaleString()} {line.unit}</span>
                  <span className="text-[10px] text-slate-500">{line.lotAllocations?.length ? line.lotAllocations.map((lot) => `${lot.internalLotCode}: ${lot.quantity.toLocaleString()} ${line.unit}`).join('; ') : 'No lot allocation recorded'}</span>
                </div>)}
              </div>}
            </div>}
          </article>
        })}
      </div> : <EmptyState title="No completed bakery batches found" detail="Completed batch ingredient and packaging use will appear here." />}
    </section>
  </div>
}

function InventoryDialog({ mode, materials, locations, users, material, location, onClose, onSubmit, pending, message, messageTone }: {
  mode: Exclude<Dialog, null>
  materials: ProductionMaterial[]
  locations: string[]
  users: Array<{ id: string; name: string; email: string; roles: string[] }>
  material: ProductionMaterial | null
  location: string
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  pending: boolean
  message: string
  messageTone: MessageTone
}) {
  const [category, setCategory] = useState(mode === 'editMaterial' && material ? material.category : 'Ingredients')
  const [trackingMode, setTrackingMode] = useState<'recipe-consumption' | 'physical-count'>(
    mode === 'editMaterial' && material
      ? materialCategories.includes(material.category)
        ? material.category === 'Ingredients' ? 'recipe-consumption' : 'physical-count'
        : material.trackingMode ?? 'recipe-consumption'
      : 'recipe-consumption',
  )
  const [lotTrackingRequired, setLotTrackingRequired] = useState(
    mode === 'editMaterial' && material
      ? Boolean(material.lotTrackingRequired)
      : category === 'Ingredients',
  )
  const [packagingLevels, setPackagingLevels] = useState<PackagingLevelInput[]>(() =>
    mode === 'editMaterial' && material
      ? (material.packagingLevels ?? []).map((level) => ({ name: level.name, quantity: String(level.quantity) }))
      : [],
  )
  const locationBalance = material ? locationFor(material, location) : undefined
  const defaultResponsibleUserId = locationBalance?.responsibleUserId
    ?? users.find((user) => user.roles.includes('Inventory Manager'))?.id
    ?? ''
  const firstMaterial = materials.find((item) => item.active)
  const [receiptMaterialId, setReceiptMaterialId] = useState(firstMaterial?.id ?? '')
  const [receiptPackageUnit, setReceiptPackageUnit] = useState(() => {
    const levels = firstMaterial?.packagingLevels ?? []
    return levels.length ? levels[levels.length - 1].name : firstMaterial?.unit ?? ''
  })
  const [receiptPackageQuantity, setReceiptPackageQuantity] = useState('1')
  const [receiptPackagePrice, setReceiptPackagePrice] = useState('0')
  const receiptMaterial = materials.find((item) => item.id === receiptMaterialId)
  const receiptChoices = packagingChoices(receiptMaterial)
  const selectedReceiptChoice = receiptChoices.find((choice) => choice.name === receiptPackageUnit)
  const title = mode === 'material' ? 'Add raw material' : mode === 'editMaterial' ? 'Edit raw material' : mode === 'deleteMaterial' ? 'Delete raw material' : mode === 'receipt' ? 'Record stock-in' : mode === 'adjustment' ? 'Adjust stock' : mode === 'transfer' ? 'Transfer stock' : 'Low-stock settings'
  return <div className="fixed inset-0 z-80 grid place-items-center bg-slate-950/45 p-3 sm:p-6" onClick={(event) => { if (event.target === event.currentTarget && !pending) onClose() }}><section role="dialog" aria-modal="true" aria-labelledby="inventory-dialog-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-2xl">
    <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 id="inventory-dialog-title" className="text-base font-bold">{title}</h2><p className="mt-1 text-xs text-slate-500">{mode === 'location' ? 'Alerts are stored for future notification delivery; no notifications are sent yet.' : mode === 'deleteMaterial' ? 'Current stock and settings will be deleted; historical movements are retained.' : 'Posted movements are retained in the inventory history.'}</p></div><button type="button" aria-label="Close form" onClick={onClose} disabled={pending} className="grid size-8 place-items-center rounded-md text-slate-400"><Icons.X className="size-4" /></button></header>
    <form onSubmit={onSubmit} className="space-y-4 p-5">
      {(mode === 'material' || mode === 'editMaterial') && <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Material code"><input required name="code" defaultValue={mode === 'editMaterial' ? material?.code : ''} className={inputClass} /></Field>
          <Field label="Material name"><input required name="name" defaultValue={mode === 'editMaterial' ? material?.name : ''} className={inputClass} /></Field>
          <Field label="Category">
            <select
              required
              name="category"
              value={category}
              onChange={(event) => {
                const nextCategory = event.target.value
                setCategory(nextCategory)
                setTrackingMode(nextCategory === 'Ingredients' ? 'recipe-consumption' : 'physical-count')
                setLotTrackingRequired(nextCategory === 'Ingredients')
              }}
              className={inputClass}
            >
              {!materialCategories.includes(category) && <option value={category}>{category} · existing category</option>}
              {materialCategories.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Base unit (used for stock and recipes)"><input required name="unit" defaultValue={mode === 'editMaterial' ? material?.unit : ''} placeholder="kg, L, pcs" className={inputClass} /></Field>
          <Field label="Inventory behavior (from category)">
            <div className={`${inputClass} flex items-center font-medium text-slate-700`}>
              {trackingMode === 'recipe-consumption' ? 'Consumed by product recipes' : 'Counted manually in Packaging'}
            </div>
            <input type="hidden" name="trackingMode" value={trackingMode} />
          </Field>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700">
            <input type="checkbox" name="lotTrackingRequired" checked={lotTrackingRequired} onChange={(event) => setLotTrackingRequired(event.target.checked)} />
            Track supplier lots and dates
          </label>
        </div>
        <p className="rounded-md bg-sky-50 px-3 py-2 text-[10px] text-sky-800">Food ingredients default to lot tracking. Tracked stock requires a supplier lot reference at receipt and is allocated by earliest expiry during production.</p>
        {mode === 'editMaterial' && <p className="rounded-md bg-amber-50 px-3 py-2 text-[10px] text-amber-800">Changing the base unit is allowed only before stock movements, stock or reorder thresholds, current product recipes, or pending production runs exist. Historical movements keep their original names, units, and package snapshots.</p>}
        <section className="rounded-lg border border-slate-200 p-4">
          <div className="flex items-start justify-between gap-3">
            <div><h3 className="text-xs font-bold text-slate-700">Packaging conversions</h3><p className="mt-1 text-[10px] text-slate-500">Enter levels from the smallest package to the largest. The first quantity is in base units; later quantities count the previous package.</p></div>
            <button type="button" onClick={() => setPackagingLevels((levels) => [...levels, { name: '', quantity: '' }])} className="shrink-0 rounded-md border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold">Add level</button>
          </div>
          {packagingLevels.length > 0 && <div className="mt-3 space-y-2">
            {packagingLevels.map((level, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Field label={`Package level ${index + 1} name`}><input required name="packagingName" value={level.name} onChange={(event) => setPackagingLevels((levels) => levels.map((item, current) => current === index ? { ...item, name: event.target.value } : item))} placeholder={index === 0 ? 'sack or sachet' : 'box'} className={inputClass} /></Field>
              <Field label={index === 0 ? 'Base units per package' : `Whole number of ${packagingLevels[index - 1].name || 'previous-level packages'}`}>
                <input
                  required
                  name="packagingQuantity"
                  value={level.quantity}
                  onChange={(event) => {
                    const quantity = index === 0 ? event.target.value : event.target.value.replace(/\D/g, '')
                    setPackagingLevels((levels) => levels.map((item, current) => current === index ? { ...item, quantity } : item))
                  }}
                  type={index === 0 ? 'number' : 'text'}
                  inputMode={index === 0 ? 'decimal' : 'numeric'}
                  min={index === 0 ? '0.000001' : undefined}
                  step={index === 0 ? 'any' : undefined}
                  pattern={index === 0 ? undefined : '[1-9][0-9]*'}
                  maxLength={index === 0 ? undefined : 10}
                  placeholder={index === 0 ? 'e.g. 50 kg per sack' : 'e.g. 20 sachets per box'}
                  className={inputClass}
                />
              </Field>
              <button type="button" aria-label={`Remove packaging level ${index + 1}`} onClick={() => setPackagingLevels((levels) => levels.filter((_, current) => current !== index))} className="mt-5 grid size-9 place-items-center rounded-md text-rose-600 hover:bg-rose-50"><Icons.Trash2 className="size-4" /></button>
            </div>)}
          </div>}
          <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-[10px] text-slate-600">{packagingLevels.length ? `Example: ${packagingLevels.map((level) => level.name || 'package').join(' → ')} → base unit.` : 'No package levels means receipts will be entered directly in the base unit.'}</p>
        </section>
      </div>}
      {mode === 'receipt' && <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Material"><select required name="materialId" value={receiptMaterialId} onChange={(event) => {
          const nextMaterial = materials.find((item) => item.id === event.target.value)
          setReceiptMaterialId(event.target.value)
          const nextLevels = nextMaterial?.packagingLevels ?? []
          setReceiptPackageUnit(nextLevels.length ? nextLevels[nextLevels.length - 1].name : nextMaterial?.unit ?? '')
        }} className={inputClass}><option value="">Select material</option>{materials.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select></Field>
        <Field label="Received as"><select required name="packageUnit" value={receiptPackageUnit} onChange={(event) => setReceiptPackageUnit(event.target.value)} className={inputClass}><option value="">Select package unit</option>{receiptChoices.map((choice) => <option key={choice.name} value={choice.name}>{choice.name}</option>)}</select></Field>
        <Field label={`Number of ${receiptPackageUnit || 'packages'}`}><input required name="packageQuantity" type="number" min="1" step="1" value={receiptPackageQuantity} onChange={(event) => setReceiptPackageQuantity(event.target.value)} className={inputClass} /></Field>
        <Field label={`Price per ${receiptPackageUnit || 'package'} (UGX)`}><input required name="packagePrice" type="number" min="0" step="any" value={receiptPackagePrice} onChange={(event) => setReceiptPackagePrice(event.target.value)} className={inputClass} /></Field>
        {selectedReceiptChoice && receiptMaterial && <p className="sm:col-span-2 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">{receiptPackageQuantity || 0} {receiptPackageUnit} = {(Number(receiptPackageQuantity) * selectedReceiptChoice.baseUnitsPerPackage).toLocaleString()} {receiptMaterial.unit} · estimated total {money(Number(receiptPackageQuantity) * Number(receiptPackagePrice))} · {money(Number(receiptPackagePrice) / selectedReceiptChoice.baseUnitsPerPackage)} per {receiptMaterial.unit}</p>}
        <Field label="Destination location"><input required name="location" list="inventory-locations" defaultValue={locations[0] ?? 'Main Warehouse'} className={inputClass} /><datalist id="inventory-locations">{locations.map((item) => <option key={item} value={item} />)}</datalist></Field>
        <Field label="Receipt date"><input required name="date" type="date" defaultValue={today()} className={inputClass} /></Field>
        <Field label="Supplier"><input required name="supplier" className={inputClass} /></Field>
        {receiptMaterial?.lotTrackingRequired && <>
          <Field label="Supplier lot reference"><input required name="supplierLotReference" className={inputClass} /></Field>
          <Field label="Date label type (if marked)"><select name="dateLabelType" className={inputClass}><option value="">No date label on package</option><option value="use_by">Use by</option><option value="best_before">Best before</option></select></Field>
          <Field label="Use-by / best-before date"><input name="expiryDate" type="date" className={inputClass} /></Field>
        </>}
        <Field label="Receipt reference"><input name="reference" className={inputClass} /></Field>
        <Field label="Supplier delivery reference"><input name="sourceReference" className={inputClass} /></Field>
        <Field label="Reason"><input required name="reason" className={inputClass} /></Field>
      </div>}
      {mode === 'adjustment' && <div className="grid gap-4 sm:grid-cols-2"><Field label="Material"><select required name="materialId" className={inputClass}><option value="">Select material</option>{materials.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select></Field><Field label="Location"><select required name="location" className={inputClass}>{locations.map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="Adjustment type"><select required name="direction" className={inputClass}><option value="in">Increase</option><option value="out">Decrease</option></select></Field><Field label="Quantity"><input required name="quantity" type="number" min="0.000001" step="any" className={inputClass} /></Field><Field label="Date"><input required name="date" type="date" defaultValue={today()} className={inputClass} /></Field><Field label="Reference"><input name="reference" className={inputClass} /></Field><Field label="Reason"><input required name="reason" className={inputClass} /></Field></div>}
      {mode === 'transfer' && <div className="grid gap-4 sm:grid-cols-2"><Field label="Material"><select required name="materialId" className={inputClass}><option value="">Select material</option>{materials.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}</select></Field><Field label="Quantity"><input required name="quantity" type="number" min="0.000001" step="any" className={inputClass} /></Field><Field label="From location"><select required name="fromLocation" className={inputClass}>{locations.map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="To location"><input required name="toLocation" list="inventory-locations-transfer" className={inputClass} /><datalist id="inventory-locations-transfer">{locations.map((item) => <option key={item} value={item} />)}</datalist></Field><Field label="Date"><input required name="date" type="date" defaultValue={today()} className={inputClass} /></Field><Field label="Reference"><input name="reference" className={inputClass} /></Field><Field label="Reason"><input required name="reason" className={inputClass} /></Field></div>}
      {mode === 'location' && material && <div className="grid gap-4 sm:grid-cols-2"><Field label="Material"><input disabled value={`${material.name} (${material.unit})`} className={inputClass} /></Field><Field label="Store location"><input disabled value={location} className={inputClass} /></Field><Field label="Low-stock threshold"><input required name="reorderThreshold" type="number" min="0" step="any" defaultValue={locationBalance?.reorderThreshold ?? 0} className={inputClass} /></Field><Field label="Responsible person"><select name="responsibleUserId" defaultValue={defaultResponsibleUserId} className={inputClass}><option value="">Not assigned</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}{user.roles.includes('Inventory Manager') ? ' · Inventory Manager' : ''}</option>)}</select></Field></div>}
      {mode === 'deleteMaterial' && material && <div className="space-y-3">
        <p className="text-sm text-slate-700">Delete <strong>{material.name}</strong> ({material.code}) and all current stock balances?</p>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <p>This permanently removes the material profile, {material.balance.toLocaleString()} {material.unit} currently on hand, and its location low-stock settings.</p>
          <p className="mt-2">Historical stock movements and production-use records are retained for audit traceability. Deletion is blocked while a current product recipe or pending production run uses this material.</p>
        </div>
      </div>}
      {message && <p role={messageTone === 'error' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-xs ${messageTone === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800' : messageTone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>{message}</p>}
      <footer className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={onClose} disabled={pending} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">Cancel</button><button type="submit" disabled={pending} className={`rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-40 ${mode === 'deleteMaterial' ? 'bg-rose-700 text-white hover:bg-rose-800' : 'bg-primary text-primary-foreground'}`}>{pending ? 'Saving…' : mode === 'material' ? 'Add raw material' : mode === 'editMaterial' ? 'Save changes' : mode === 'deleteMaterial' ? 'Delete material and stock' : 'Save'}</button></footer>
    </form>
  </section></div>
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="px-5 py-14 text-center"><span className="mx-auto grid size-10 place-items-center rounded-full bg-slate-100 text-slate-500"><Icons.Boxes className="size-4" /></span><h4 className="mt-3 text-sm font-semibold text-slate-800">{title}</h4><p className="mx-auto mt-1 max-w-md text-xs text-slate-500">{detail}</p></div>
}
