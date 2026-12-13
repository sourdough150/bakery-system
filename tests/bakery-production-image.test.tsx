import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BakeryProductionManagement from '@/components/bakery-production-management'
import type { BakeryProductFamily } from '@/lib/user-api'

const imageApi = vi.hoisted(() => ({
  listBakeryProductFamilies: vi.fn(),
  createBakeryProductFamily: vi.fn(),
  listBakeryProductionBatches: vi.fn(),
  listFinishedStockLots: vi.fn(),
  listFinishedStockLotMovements: vi.fn(),
  listProductionMaterials: vi.fn(),
  receiveBakeryFinishedStockLot: vi.fn(),
  reserveBakeryFinishedStockReceiptReference: vi.fn(),
  writeOffFinishedStockLot: vi.fn(),
  uploadBakeryProductImage: vi.fn(),
  updateBakeryProductFamily: vi.fn(),
  updateBakeryProductVariant: vi.fn(),
  deleteUnattachedBakeryProductImage: vi.fn(),
  retryBakeryProductImageCleanup: vi.fn(),
}))

vi.mock('@/lib/user-api', () => ({
  addBakeryVariant: vi.fn(),
  adjustBakeryFinishedStockLot: vi.fn(),
  completeBakeryProductionBatch: vi.fn(),
  createBakeryProductFamily: imageApi.createBakeryProductFamily,
  createBakeryProductionBatch: vi.fn(),
  deleteUnattachedBakeryProductImage: imageApi.deleteUnattachedBakeryProductImage,
  listBakeryProductFamilies: imageApi.listBakeryProductFamilies,
  listBakeryProductionBatches: imageApi.listBakeryProductionBatches,
  listFinishedStockLots: imageApi.listFinishedStockLots,
  listFinishedStockLotMovements: imageApi.listFinishedStockLotMovements,
  listProductionMaterials: imageApi.listProductionMaterials,
  retryBakeryProductImageCleanup: imageApi.retryBakeryProductImageCleanup,
  receiveBakeryFinishedStockLot: imageApi.receiveBakeryFinishedStockLot,
  reserveBakeryFinishedStockReceiptReference: imageApi.reserveBakeryFinishedStockReceiptReference,
  saveBakeryRecipe: vi.fn(),
  updateBakeryProductFamily: imageApi.updateBakeryProductFamily,
  updateBakeryProductVariant: imageApi.updateBakeryProductVariant,
  uploadBakeryProductImage: imageApi.uploadBakeryProductImage,
  writeOffFinishedStockLot: imageApi.writeOffFinishedStockLot,
}))

const family: BakeryProductFamily = {
  id: '507f1f77bcf86cd799439011',
  code: 'SOURDOUGH',
  name: 'Sourdough loaf',
  category: 'Bread',
  flavour: '',
  baseUnit: 'loaf',
  activeRecipeId: null,
  shelfLifeDays: 2,
  dateLabelType: 'best_before',
  storageInstructions: '',
  active: true,
  imageCleanupPending: 0,
  storefront: {
    published: false,
    description: '',
    images: [],
    ingredientsStatement: '',
    allergens: [],
  },
  variants: [],
  recipe: null,
}

const familyWithImage: BakeryProductFamily = {
  ...family,
  storefront: {
    ...family.storefront,
    images: [{
      url: 'https://res.cloudinary.com/demo/image/upload/old-product.webp',
      publicId: `family-${family.id}-old-image`,
      altText: 'Previous loaf photo',
      sortOrder: 0,
    }],
  },
}

function renderBakeryProduction(options: { canManage?: boolean; canManageInventory?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={client}>
      <BakeryProductionManagement canManage={options.canManage ?? true} canManageInventory={options.canManageInventory ?? false} onBack={vi.fn()} />
    </QueryClientProvider>,
  )
  return { ...view, client }
}

async function openView(label: string) {
  fireEvent.click(await screen.findByRole('tab', { name: (name) => name === label || name.startsWith(`${label} (`) }))
}

async function openProductEditor() {
  await openView('Products')
  fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }))
  await screen.findByRole('dialog', { name: /Edit/ })
}

describe('bakery product profile image', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    imageApi.listBakeryProductFamilies.mockResolvedValue({ families: [family] })
    imageApi.createBakeryProductFamily.mockResolvedValue({ family })
    imageApi.listBakeryProductionBatches.mockResolvedValue({ batches: [] })
    imageApi.listFinishedStockLots.mockResolvedValue({ lots: [] })
    imageApi.listFinishedStockLotMovements.mockResolvedValue({ movements: [] })
    imageApi.receiveBakeryFinishedStockLot.mockResolvedValue({
      lot: { reference: 'RECEIPT-001' },
      replayed: false,
    })
    imageApi.writeOffFinishedStockLot.mockResolvedValue({
      lot: { reference: 'LOT-001', remainingQuantity: 0, saleUnit: 'loaf' },
      replayed: false,
    })
    imageApi.reserveBakeryFinishedStockReceiptReference
      .mockResolvedValueOnce({
        reference: 'FSR-2026-000001',
      })
      .mockResolvedValueOnce({
        reference: 'FSR-2026-000002',
      })
    imageApi.listProductionMaterials.mockResolvedValue({ materials: [] })
    imageApi.uploadBakeryProductImage.mockResolvedValue({
      url: 'https://res.cloudinary.com/demo/image/upload/sourdough.webp',
      publicId: `family-${family.id}-image-123`,
    })
    imageApi.deleteUnattachedBakeryProductImage.mockResolvedValue({
      removed: true,
      imageCleanupPending: 0,
    })
    imageApi.updateBakeryProductFamily.mockResolvedValue({
      family,
      imageCleanupPending: 1,
    })
  })

  describe('bakery product publication', () => {
    it('shows the total number of product families in the Products tab', async () => {
      imageApi.listBakeryProductFamilies.mockResolvedValue({
        families: [family, { ...family, id: 'FAMILY-2', code: 'CROISSANT', name: 'Croissant', category: 'Pastry' }],
      })
      renderBakeryProduction()

      await openView('Products')
      expect(screen.getByRole('tab', { name: 'Products (2)' })).toBeTruthy()

      fireEvent.change(screen.getByRole('textbox', { name: 'Search products' }), { target: { value: 'Croissant' } })
      expect(screen.getByRole('tab', { name: 'Products (2)' })).toBeTruthy()
    })

    it('only offers active Ingredients materials for recipe ingredients', async () => {
      imageApi.listProductionMaterials.mockResolvedValue({
        materials: [
          { id: 'flour', name: 'Bread flour', unit: 'kg', category: 'Ingredients', active: true },
          { id: 'box', name: 'Bread box', unit: 'each', category: 'Packaging', active: true },
          { id: 'inactive', name: 'Inactive flour', unit: 'kg', category: 'Ingredients', active: false },
        ],
      })
      renderBakeryProduction()

      await openView('Recipes')
      const ingredient = await screen.findByLabelText('Ingredient 1')
      expect(within(ingredient).getByRole('option', { name: 'Bread flour (kg)' })).toBeTruthy()
      expect(within(ingredient).queryByRole('option', { name: 'Bread box (each)' })).toBeNull()
      expect(within(ingredient).queryByRole('option', { name: 'Inactive flour (kg)' })).toBeNull()
    })

    it('renders family forms without duplicate React keys', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        renderBakeryProduction()

        await openView('Products')
        await screen.findByRole('button', { name: `Publish ${family.name}` })
        expect(consoleError.mock.calls.flat().join(' ')).not.toContain('Encountered two children with the same key')
      } finally {
        consoleError.mockRestore()
      }
    })

    it('publishes a family through the existing authenticated update API', async () => {
      const publishedFamily: BakeryProductFamily = {
        ...family,
        storefront: {
          ...family.storefront,
          published: true,
          firstPublishedAt: '2026-11-15T10:00:00.000Z',
        },
      }
      imageApi.listBakeryProductFamilies.mockResolvedValue({ families: [family] })
      const updatedFamily: Partial<BakeryProductFamily> = { ...publishedFamily }
      delete updatedFamily.variants
      delete updatedFamily.recipe
      imageApi.updateBakeryProductFamily.mockResolvedValue({ family: updatedFamily })

      renderBakeryProduction()
      await openView('Products')
      fireEvent.click(await screen.findByRole('button', { name: 'Publish Sourdough loaf' }))

      await waitFor(() => expect(imageApi.updateBakeryProductFamily).toHaveBeenCalledWith(
        family.id,
        { storefront: { published: true } },
      ))
      expect(await screen.findByRole('button', { name: 'Unpublish Sourdough loaf' })).toBeTruthy()
      expect(await screen.findByText(/is now published on the website/i)).toBeTruthy()
      expect(imageApi.listBakeryProductFamilies).toHaveBeenCalledTimes(1)
    })

    it('shows activation progress only on the family being activated and disables other toggles', async () => {
      const inactiveFamily: BakeryProductFamily = {
        ...family,
        id: '507f1f77bcf86cd799439012',
        code: 'BAGEL',
        name: 'Bagel',
        active: false,
      }
      const activatedFamily = { ...inactiveFamily, active: true }
      let currentFamilies = [family, inactiveFamily]
      imageApi.listBakeryProductFamilies.mockImplementation(async () => ({ families: currentFamilies }))

      let resolveUpdate!: (result: { family: BakeryProductFamily }) => void
      imageApi.updateBakeryProductFamily.mockReturnValue(new Promise((resolve) => {
        resolveUpdate = resolve
      }))

      renderBakeryProduction()
      await openView('Products')
      const activateButton = await screen.findByRole('button', { name: 'Activate Bagel' })
      const deactivateButton = screen.getByRole('button', { name: 'Deactivate Sourdough loaf' })
      const publishButton = screen.getByRole('button', { name: 'Publish Sourdough loaf' })
      fireEvent.click(activateButton)

      await waitFor(() => expect(activateButton.textContent).toBe('Saving…'))
      expect(screen.getAllByText('Saving…')).toHaveLength(1)
      expect(deactivateButton.textContent).toBe('Deactivate')
      expect(deactivateButton.hasAttribute('disabled')).toBe(true)
      expect(publishButton.hasAttribute('disabled')).toBe(true)

      currentFamilies = [family, activatedFamily]
      resolveUpdate({ family: activatedFamily })
      expect(await screen.findByRole('button', { name: 'Deactivate Bagel' })).toBeTruthy()
    })

    it('shows publication progress only on the family being published and disables other toggles', async () => {
      const otherFamily: BakeryProductFamily = {
        ...family,
        id: '507f1f77bcf86cd799439012',
        code: 'BAGEL',
        name: 'Bagel',
      }
      const publishedFamily: BakeryProductFamily = {
        ...family,
        storefront: {
          ...family.storefront,
          published: true,
        },
      }
      let currentFamilies = [family, otherFamily]
      imageApi.listBakeryProductFamilies.mockImplementation(async () => ({ families: currentFamilies }))

      let resolveUpdate!: (result: { family: BakeryProductFamily }) => void
      imageApi.updateBakeryProductFamily.mockReturnValue(new Promise((resolve) => {
        resolveUpdate = resolve
      }))

      renderBakeryProduction()
      await openView('Products')
      const publishButton = await screen.findByRole('button', { name: 'Publish Sourdough loaf' })
      const otherPublishButton = screen.getByRole('button', { name: 'Publish Bagel' })
      const deactivateButton = screen.getByRole('button', { name: 'Deactivate Sourdough loaf' })
      fireEvent.click(publishButton)

      await waitFor(() => expect(publishButton.textContent).toBe('Saving…'))
      expect(screen.getAllByText('Saving…')).toHaveLength(1)
      expect(otherPublishButton.textContent).toBe('Publish')
      expect(otherPublishButton.hasAttribute('disabled')).toBe(true)
      expect(deactivateButton.hasAttribute('disabled')).toBe(true)

      currentFamilies = [publishedFamily, otherFamily]
      resolveUpdate({ family: publishedFamily })
      expect(await screen.findByRole('button', { name: 'Unpublish Sourdough loaf' })).toBeTruthy()
    })

    it('saves customer-facing slug and description for a selected family', async () => {
      renderBakeryProduction()
      await openProductEditor()
      await screen.findByRole('heading', { name: 'Product family details' })
      fireEvent.change(screen.getByLabelText('Website slug (optional)'), {
        target: { value: 'sourdough-loaf' },
      })
      fireEvent.change(screen.getByLabelText('Website description (optional)'), {
        target: { value: 'A naturally leavened loaf.' },
      })
      const detailsForm = screen.getByRole('heading', { name: 'Product family details' }).closest('form')
      expect(Array.from(detailsForm?.querySelectorAll(':invalid') ?? []).map((field) => field.outerHTML)).toEqual([])
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => expect(imageApi.updateBakeryProductFamily).toHaveBeenCalledWith(
        family.id,
        expect.objectContaining({ storefront: { slug: 'sourdough-loaf', description: 'A naturally leavened loaf.' } }),
      ))
    })

    it('saves family and variant edits together from the shared product form', async () => {
      const variant = {
        id: '507f1f77bcf86cd799439013',
        familyId: family.id,
        sku: 'SOUR-LOAF',
        name: 'Sourdough loaf',
        saleUnit: 'loaf',
        unitsPerSaleUnit: 1,
        price: 5000,
        lowStockThreshold: 10,
        active: true,
      }
      imageApi.listBakeryProductFamilies.mockResolvedValue({
        families: [{ ...family, variants: [variant] }],
      })
      renderBakeryProduction()
      await openProductEditor()

      fireEvent.change(screen.getByLabelText('Profile SOUR-LOAF variant name'), {
        target: { value: 'Family loaf' },
      })
      fireEvent.change(screen.getByLabelText('Profile SOUR-LOAF sale unit'), {
        target: { value: 'pack' },
      })
      fireEvent.change(screen.getByLabelText('Profile SOUR-LOAF base units per sale unit'), {
        target: { value: '6' },
      })
      fireEvent.change(screen.getByLabelText('Profile SOUR-LOAF low-stock threshold'), {
        target: { value: '12' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => expect(imageApi.updateBakeryProductFamily).toHaveBeenCalledWith(
        family.id,
        expect.objectContaining({
          variantChanges: {
            updates: [{
              id: variant.id,
              name: 'Family loaf',
              saleUnit: 'pack',
              unitsPerSaleUnit: 6,
              lowStockThreshold: 12,
            }],
            additions: [],
          },
        }),
      ))
    })

    it('keeps quick variant editing available for sale unit and unit-count changes', async () => {
      const variant = {
        id: '507f1f77bcf86cd799439013',
        familyId: family.id,
        sku: 'SOUR-LOAF',
        name: 'Sourdough loaf',
        saleUnit: 'loaf',
        unitsPerSaleUnit: 1,
        price: 5000,
        lowStockThreshold: 10,
        active: true,
      }
      imageApi.listBakeryProductFamilies.mockResolvedValue({
        families: [{ ...family, variants: [variant] }],
      })
      imageApi.updateBakeryProductVariant.mockResolvedValue({ variant })
      const { container } = renderBakeryProduction()
      await openView('Products')

      expect(screen.getByText('UGX 5,000')).toBeTruthy()
      expect(container.querySelector('details')?.open).toBe(false)
      fireEvent.click(screen.getByText('Edit variant', { exact: true }))
      fireEvent.change(screen.getByLabelText('Quick edit SOUR-LOAF sale unit'), {
        target: { value: 'pack' },
      })
      fireEvent.change(screen.getByLabelText('Quick edit SOUR-LOAF base units per sale unit'), {
        target: { value: '6' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Save variant' }))

      await waitFor(() => expect(imageApi.updateBakeryProductVariant).toHaveBeenCalledWith(
        variant.id,
        expect.objectContaining({ saleUnit: 'pack', unitsPerSaleUnit: 6 }),
      ))
    })
  })

  afterEach(() => {
    cleanup()
    window.history.replaceState({}, '', '/inventory/production')
  })

  it('uploads and attaches one primary image, then exposes pending old-image cleanup', async () => {
    imageApi.listBakeryProductFamilies.mockResolvedValue({ families: [familyWithImage] })
    renderBakeryProduction()
    await openProductEditor()
    await screen.findByRole('heading', { name: 'Product profile image' })
    await screen.findByRole('button', { name: 'Choose image' })

    const file = new File(['image'], 'sourdough.webp', { type: 'image/webp' })
    fireEvent.change(screen.getByLabelText('Choose product image'), { target: { files: [file] } })
    fireEvent.change(screen.getByLabelText('Image alt text'), { target: { value: family.name } })
    fireEvent.click(await screen.findByRole('button', { name: 'Upload image' }))

    await waitFor(() => expect(imageApi.uploadBakeryProductImage).toHaveBeenCalledWith(family.id, file))
    await waitFor(() => expect(imageApi.updateBakeryProductFamily).toHaveBeenCalledWith(family.id, {
      storefront: {
        images: [{
          url: 'https://res.cloudinary.com/demo/image/upload/sourdough.webp',
          publicId: `family-${family.id}-image-123`,
          altText: family.name,
          sortOrder: 0,
        }],
      },
    }))
    expect(await screen.findByText(/previous image.*queued for Cloudinary cleanup/i)).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Retry cleanup' })).toBeTruthy()
  })

  it('creates a product with the shared variant fields and uploads its selected image afterward', async () => {
    const createdFamily = {
      ...family,
      variants: [{
        id: '507f1f77bcf86cd799439013',
        familyId: family.id,
        sku: 'SOUR-LOAF',
        name: 'Sourdough loaf',
        saleUnit: 'loaf',
        unitsPerSaleUnit: 1,
        price: 5000,
        lowStockThreshold: 10,
        active: true,
      }],
    }
    imageApi.createBakeryProductFamily.mockResolvedValue({ family: createdFamily })
    renderBakeryProduction()
    await openView('Products')
    fireEvent.click(await screen.findByRole('button', { name: 'Add product' }))

    fireEvent.change(screen.getByLabelText('Family code'), { target: { value: 'SOURDOUGH' } })
    fireEvent.change(screen.getByLabelText('Product family'), { target: { value: 'Sourdough loaf' } })
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Bread' } })
    fireEvent.change(screen.getByLabelText('Base unit'), { target: { value: 'loaf' } })
    fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'SOUR-LOAF' } })
    fireEvent.change(screen.getByLabelText('Variant name'), { target: { value: 'Sourdough loaf' } })
    fireEvent.change(screen.getByLabelText('Sale unit'), { target: { value: 'loaf' } })
    fireEvent.change(screen.getByLabelText('Price (UGX)'), { target: { value: '5000' } })
    const file = new File(['image'], 'sourdough.webp', { type: 'image/webp' })
    fireEvent.change(screen.getByLabelText('Choose product image'), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: 'Create product' }))

    await waitFor(() => expect(imageApi.createBakeryProductFamily.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      code: 'SOURDOUGH',
      baseUnit: 'loaf',
      variants: [expect.objectContaining({
        sku: 'SOUR-LOAF',
        name: 'Sourdough loaf',
        saleUnit: 'loaf',
        unitsPerSaleUnit: 1,
        lowStockThreshold: 10,
      })],
    })))
    await waitFor(() => expect(imageApi.uploadBakeryProductImage).toHaveBeenCalledWith(createdFamily.id, file))
    await waitFor(() => expect(imageApi.updateBakeryProductFamily).toHaveBeenCalledWith(createdFamily.id, {
      storefront: {
        images: [{
          url: 'https://res.cloudinary.com/demo/image/upload/sourdough.webp',
          publicId: `family-${family.id}-image-123`,
          altText: 'Sourdough loaf',
          sortOrder: 0,
        }],
      },
    }))
  })

  it('rejects unsupported image files before starting an upload', async () => {
    renderBakeryProduction()
    await openProductEditor()
    await screen.findByRole('heading', { name: 'Product profile image' })
    await screen.findByRole('button', { name: 'Choose image' })
    const file = new File(['svg'], 'sourdough.svg', { type: 'image/svg+xml' })
    fireEvent.change(screen.getByLabelText('Choose product image'), { target: { files: [file] } })

    expect((await screen.findByRole('alert')).textContent).toContain('Choose a JPEG, PNG, or WebP image.')
    expect(imageApi.uploadBakeryProductImage).not.toHaveBeenCalled()
  })

  it('removes an unattached Cloudinary upload when saving the image metadata fails', async () => {
    imageApi.updateBakeryProductFamily.mockRejectedValue(new Error('Profile update failed.'))
    renderBakeryProduction()
    await openProductEditor()
    await screen.findByRole('button', { name: 'Choose image' })

    const file = new File(['image'], 'sourdough.webp', { type: 'image/webp' })
    fireEvent.change(screen.getByLabelText('Choose product image'), { target: { files: [file] } })
    fireEvent.click(await screen.findByRole('button', { name: 'Upload image' }))

    await waitFor(() => expect(imageApi.deleteUnattachedBakeryProductImage).toHaveBeenCalledWith(
      family.id,
      `family-${family.id}-image-123`,
    ))
    expect((await screen.findByRole('alert')).textContent).toContain('Profile update failed.')
  })

  it('reports both the save failure and cleanup failure for an unattached upload', async () => {
    imageApi.updateBakeryProductFamily.mockRejectedValue(new Error('Profile update failed.'))
    imageApi.deleteUnattachedBakeryProductImage.mockRejectedValue(new Error('Cleanup validation failed.'))
    renderBakeryProduction()
    await openProductEditor()
    await screen.findByRole('button', { name: 'Choose image' })

    const file = new File(['image'], 'sourdough.webp', { type: 'image/webp' })
    fireEvent.change(screen.getByLabelText('Choose product image'), { target: { files: [file] } })
    fireEvent.click(await screen.findByRole('button', { name: 'Upload image' }))

    const alert = await screen.findByRole('alert')
    await waitFor(() => {
      expect(alert.textContent).toContain('Profile update failed.')
      expect(alert.textContent).toContain('Cleanup validation failed.')
    })
  })

  it('posts a manual finished-stock receipt through the audited lot API', async () => {
    const familyWithVariant: BakeryProductFamily = {
      ...family,
      variants: [{
        id: '507f1f77bcf86cd799439013',
        familyId: family.id,
        sku: 'SOUR-LOAF',
        name: 'Sourdough loaf',
        saleUnit: 'loaf',
        unitsPerSaleUnit: 1,
        price: 5000,
        lowStockThreshold: 10,
        active: true,
      }],
    }
    const secondFamily: BakeryProductFamily = {
      ...familyWithVariant,
      id: '507f1f77bcf86cd799439014',
      code: 'RYE',
      name: 'Rye loaf',
      variants: [{
        ...familyWithVariant.variants[0],
        id: '507f1f77bcf86cd799439015',
        familyId: '507f1f77bcf86cd799439014',
        sku: 'RYE-LOAF',
        name: 'Rye loaf',
      }],
    }
    imageApi.listBakeryProductFamilies.mockResolvedValue({ families: [familyWithVariant, secondFamily] })

    const { client } = renderBakeryProduction({ canManageInventory: true })
    const inventoryQueryKey = ['dashboard-finished-inventory', ['General Manager']]
    client.setQueryData(inventoryQueryKey, { stockValue: 0 })
    await openView('Finished stock')
    expect(screen.getByRole('tab', { name: 'Movements' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('Current stock by SKU')).toBeTruthy()
    const receiptForm = (await screen.findByRole('heading', { name: 'Receive bakery finished stock' })).closest('form')
    if (!receiptForm) throw new Error('Manual receipt form was not rendered.')
    await waitFor(() => expect((within(receiptForm).getByLabelText('Receipt reference') as HTMLInputElement).value).toBe('FSR-2026-000001'))
    const familyPicker = within(receiptForm).getByRole('combobox', { name: 'Product family' })
    fireEvent.focus(familyPicker)
    fireEvent.change(familyPicker, { target: { value: 'RYE' } })
    await within(receiptForm).findByRole('option', { name: 'Rye loaf · RYE' })
    fireEvent.keyDown(familyPicker, { key: 'ArrowDown' })
    fireEvent.keyDown(familyPicker, { key: 'Enter' })
    const skuPicker = within(receiptForm).getByLabelText('Sellable SKU') as HTMLSelectElement
    expect(skuPicker.value).toBe('')
    fireEvent.change(skuPicker, { target: { value: secondFamily.variants[0].id } })
    fireEvent.change(within(receiptForm).getByLabelText('Quantity'), { target: { value: '12' } })
    fireEvent.change(within(receiptForm).getByLabelText('Production date'), { target: { value: '2026-01-10' } })
    fireEvent.change(within(receiptForm).getByLabelText('Receipt date'), { target: { value: '2026-02-01' } })
    fireEvent.change(within(receiptForm).getByLabelText('Expiry / best-before date'), { target: { value: '2099-01-12' } })
    fireEvent.change(within(receiptForm).getByLabelText('Receipt reference'), { target: { value: 'RECEIPT-001' } })
    const reason = within(receiptForm).getByLabelText('Reason') as HTMLSelectElement
    expect(reason.value).toBe('Stock In')
    expect(Array.from(reason.options).map((option) => option.value)).toEqual(['Stock In', 'Return', 'Others'])
    fireEvent.change(reason, { target: { value: 'Return' } })
    fireEvent.click(within(receiptForm).getByRole('button', { name: 'Post manual receipt' }))

    await waitFor(() => expect(imageApi.receiveBakeryFinishedStockLot.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      familyId: secondFamily.id,
      variantId: secondFamily.variants[0].id,
      quantity: 12,
      productionDate: '2026-01-10',
      receiptDate: '2026-02-01',
      expiryDate: '2099-01-12',
      reference: 'RECEIPT-001',
      reason: 'Return',
      idempotencyKey: expect.stringMatching(/^BAKERY-RECEIPT/),
    })))
    await waitFor(() => expect(client.getQueryState(inventoryQueryKey)?.isInvalidated).toBe(true))
    await waitFor(() => expect((within(receiptForm).getByLabelText('Receipt reference') as HTMLInputElement).value).toBe('FSR-2026-000002'))
    expect(imageApi.reserveBakeryFinishedStockReceiptReference).toHaveBeenCalledTimes(2)
  })

  it('separates movement and write-off management into accessible tabs', async () => {
    const lot = {
      id: 'lot-1',
      reference: 'LOT-001',
      sku: 'SOUR-LOAF',
      productName: 'Sourdough loaf',
      saleUnit: 'loaf',
      location: 'Main Warehouse',
      productionDate: '2026-01-10',
      expiryDate: '2099-01-12',
      dateLabelType: 'best_before',
      producedQuantity: 10,
      remainingQuantity: 8,
      reservedQuantity: 2,
      status: 'active',
      sourceType: 'manual_receipt',
    }
    imageApi.listFinishedStockLots.mockResolvedValue({ lots: [lot] })
    imageApi.listFinishedStockLotMovements.mockResolvedValue({
      movements: [{
        id: 'movement-1',
        date: '2026-02-01',
        lotReference: lot.reference,
        sku: lot.sku,
        productName: lot.productName,
        type: 'Manual receipt',
        direction: 'in',
        quantity: 10,
        saleUnit: lot.saleUnit,
        reason: 'Stock In',
      }],
    })

    renderBakeryProduction({ canManageInventory: true })
    await openView('Finished stock')
    expect(screen.getByRole('heading', { name: 'Movement history' })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Write-offs' }))

    expect(screen.getByRole('heading', { name: 'Manage write-offs' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Write-off history' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Write-off quantity for LOT-001'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Write-off reason for LOT-001'), { target: { value: 'Damaged' } })
    fireEvent.click(screen.getByRole('button', { name: 'Write off' }))

    await waitFor(() => expect(imageApi.writeOffFinishedStockLot).toHaveBeenCalledWith(
      'lot-1',
      expect.objectContaining({ quantity: 2, reason: 'Damaged' }),
    ))
  })

  it('shows the tabbed overview by default with one active panel', async () => {
    window.history.replaceState({}, '', '/inventory/production')
    renderBakeryProduction()

    expect(await screen.findByRole('heading', { name: 'Production overview' })).toBeTruthy()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Overview',
      'Products (1)',
      'Recipes',
      'Production batches',
      'Finished stock',
    ])
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
  })

  it('uses the view query parameter for direct links and selection', async () => {
    window.history.replaceState({}, '', '/inventory/production?view=recipes')
    renderBakeryProduction()

    expect(await screen.findByRole('heading', { name: 'Recipes and versions' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Recipes' }).getAttribute('aria-selected')).toBe('true')

    await openView('Products')
    expect(new URL(window.location.href).searchParams.get('view')).toBe('products')
    expect(await screen.findByRole('heading', { name: 'Bakery product families and sellable SKUs' })).toBeTruthy()

    window.history.replaceState({}, '', '/inventory/production?view=batches')
    fireEvent.popState(window)
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Production batches' }).getAttribute('aria-selected')).toBe('true'))
    expect(await screen.findByRole('heading', { name: 'Batch history' })).toBeTruthy()
  })

  it('keeps production and stock actions hidden for a read-only user', async () => {
    renderBakeryProduction({ canManage: false })
    expect(await screen.findByText('View only')).toBeTruthy()

    await openView('Products')
    expect(screen.queryByRole('button', { name: 'Add product' })).toBeNull()
    expect(screen.getByText('You can review product details, but editing is restricted by your role.')).toBeTruthy()

    await openView('Finished stock')
    expect(screen.queryByRole('heading', { name: 'Receive bakery finished stock' })).toBeNull()
    expect(screen.getByText('Receiving and adjustments require inventory-management access.')).toBeTruthy()
  })
})
