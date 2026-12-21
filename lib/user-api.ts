import {
  createId,
  employeeDisplayName,
  normalizeCompanyProfile,
  type AdvanceRepaymentMethod,
  type AdvanceRepaymentFrequency,
  type AssetEvent,
  type AssetCategory,
  type AssetCondition,
  type AssetStatus,
  type AttendanceRecord,
  type AttendanceStatus,
  type CompanyAsset,
  type CompanyProfile,
  type Customer,
  type Employee,
  type EmployeeDraft,
  type EmployeeDocument,
  type LeaveRequest,
  type LeaveType,
  type ManagedReceipt,
  type Order,
  type OrderStatus,
  type ReceiptStats,
  type Sale,
  type SaleLine,
  type SalePayment,
  type SalePartySnapshot,
  type SaleCompanySnapshot,
  type SalaryAdvance,
} from "./erp";
import type {
  PayrollPolicy,
  PayrollRun,
  PayrollRunSummary,
  PayrollRunType,
} from "./payroll";
import type {
  CreateExpenseInput,
  ExpenseEvent,
  ExpenseFilters,
  ExpenseRecord,
  ManualExpense,
} from "./expenses";
import type { ApprovalInboxResponse } from "./approval-inbox";

export const USER_ROLES = [
  "Super Admin",
  "Admin",
  "General Manager",
  "Human Resource",
  "Marketing Manager",
  "Sales Manager",
  "Production Manager",
  "Inventory Manager",
  "Accountant",
] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type AccountStatus = "Active" | "Suspended" | "Deactivated";

export type UserAccount = {
  id: string;
  name: string;
  email: string;
  roles: UserRole[];
  status: AccountStatus;
  createdAt: string;
  updatedAt?: string;
  lastActive?: string;
  suspensionReason?: string;
  mustChangePassword: boolean;
};

export type AccountLockout = {
  state: "none" | "temporarily_locked" | "manual_unlock_required";
  lockedUntil?: string;
  manualUnlockRequiredAt?: string;
  canUnlock: boolean;
};

export type ManagedUserAccount = UserAccount & {
  lockout: AccountLockout;
};

export type ActiveSession = {
  id: string;
  userAgent: string;
  createdAt: string;
  lastActivityAt: string;
  idleTimeoutMs: number;
  warningPeriodMs: number;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
  current: boolean;
};

export type SessionProtectionSettings = {
  privilegedIdle: number;
  generalIdle: number;
  warningPeriod: number;
};

export type LoginProtectionSettings = {
  lockoutEnabled: boolean;
  maxAttempts: number;
  attemptWindow: number;
  lockDuration: number;
  maxLockoutsBeforeManual: number;
  escalationWindowHours: number;
  notifyLockouts: boolean;
};

export type DashboardAvailability =
  | { status: "unavailable"; message: string }
  | ({ status: "available" } & Record<string, unknown>);

export type DashboardSummary = {
  version: 1;
  range: { from: string; to: string; timeZone: string };
  generatedAt: string;
  sections: {
    sales?: DashboardAvailability & {
      revenue?: number;
      collected?: number;
      outstanding?: number;
      overdueReceivables?: number;
      trend?: Array<{ date: string; revenue: number; collected: number }>;
      products?: Array<{ name: string; revenue: number }>;
    };
    orders?: DashboardAvailability & {
      open?: number;
      late?: number;
      highPriority?: number;
      byStatus?: Array<{ status: string; count: number }>;
    };
    production?: DashboardAvailability & {
      produced?: number;
      damaged?: number;
      trend?: Array<{ date: string; produced: number; damaged: number }>;
    };
    inventory?: DashboardAvailability & { activeLowStock?: number };
    expenses?: DashboardAvailability & {
      total?: number;
      pendingApproval?: number;
      trend?: Array<{ date: string; amount: number }>;
    };
    people?: DashboardAvailability & {
      attendanceByStatus?: Array<{ status: string; count: number }>;
      recordedAttendance?: number;
      pendingLeave?: number;
    };
    assets?: DashboardAvailability & { dueMaintenance?: number };
  };
};

export type CompanyLogo = { url: string; publicId: string };
export type PublicCompanyBrand = { companyName: string; logoUrl: string };

export type AuditEventType = string;
export type AuditEvent = {
  id: string;
  eventType: AuditEventType;
  outcome: "success" | "failure" | "denied";
  reason?: string;
  actor: { id: string; name?: string; roles: UserRole[] } | null;
  target: { id: string; name?: string; email?: string } | null;
  resource?: { type: string; id?: string; reference?: string } | null;
  sessionId: string | null;
  ipAddress?: string;
  userAgent?: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type AuditFilters = {
  eventType?: AuditEventType;
  category?: string;
  categories?: string[];
  outcome?: AuditEvent["outcome"];
  actorId?: string;
  targetUserId?: string;
  resourceType?: string;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type CustomerInput = Pick<Customer, "name" | "type" | "phone"> &
  Partial<
    Pick<
      Customer,
      | "contact"
      | "email"
      | "region"
      | "district"
      | "tin"
      | "country"
      | "referredBy"
      | "notes"
      | "status"
    >
  >;
export type CustomerUpdate = Omit<Partial<Customer>, "archivedAt"> & {
  archivedAt?: string | null;
};

export type OrderApiRecord = {
  id: string;
  orderNumber: string;
  customerId: string;
  customer: {
    name: string;
    contact?: string;
    phone?: string;
    email?: string;
    address?: string;
    tin?: string;
  };
  items: Array<{
    lineId?: string;
    variantId?: string | null;
    productCode?: string;
    sku?: string;
    productName: string;
    saleUnit?: string;
    unitsPerSaleUnit?: number | null;
    packs: number;
    reservedQuantity?: number;
    outstandingQuantity?: number;
    pricePerPack: number;
    overrideReason?: string;
    lineTotal: number;
  }>;
  total: number;
  deliveryFee?: number;
  paidAmount: number;
  date: string;
  requestedDate: string;
  promisedDate?: string;
  fulfillmentMode?: "bakery_stock" | "preorder";
  fulfilmentMethod: "Delivery" | "Pickup";
  destination: string;
  paymentTerms: "Paid now" | "Same-day" | "Credit";
  dueDate?: string;
  status: OrderStatus;
  statusHistory: Array<{
    type: string;
    fromStatus?: string;
    toStatus?: string;
    at: string;
    actor?: string;
    reason?: string;
  }>;
  completedAt?: string | null;
  archivedAt?: string | null;
  priority: "Normal" | "High";
  priorityReason?: string;
  notes: string;
  reserved: boolean;
  saleId?: string | null;
  createdAt: string;
};

export type OrderPaymentRecord = {
  id: string;
  orderId: string;
  amount: number;
  date: string;
  method: SalePayment["method"];
  txnID?: string;
  note?: string;
  salePaymentId?: string | null;
};

export type OrderInput = {
  customerId: string;
  items: Array<{
    variantId?: string;
    packs: number;
    pricePerPack?: number;
    overrideReason?: string;
  }>;
  requestedDate: string;
  fulfillmentMode?: "bakery_stock" | "preorder";
  fulfilmentMethod: "Delivery" | "Pickup";
  deliveryFee?: number;
  destination?: string;
  paymentTerms: "Paid now" | "Same-day" | "Credit";
  dueDate?: string;
  priority: "Normal" | "High";
  priorityReason?: string;
  notes?: string;
  idempotencyKey?: string;
};
export type StorefrontOrderRequest = {
  id: string;
  reference: string;
  customer: { name: string; email: string; phone: string };
  items: Array<{
    variantId: string;
    sku: string;
    productName: string;
    variantName: string;
    saleUnit: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  fulfilmentMethod: "Delivery" | "Pickup";
  destination: string;
  requestedDate: string;
  requestedTime: string;
  subtotal: number;
  deliveryFee: number;
  minimumDeliveryFee?: number;
  total: number;
  status: "pending" | "clarification_requested" | "accepted" | "declined";
  history: Array<{ type: string; at: string; actorId?: string | null; note?: string; orderId?: string | null }>;
  orderId?: string | null;
  orderNumber?: string;
  emailStatus: "pending" | "sending" | "sent" | "failed";
  emailAttempts: number;
  emailAttemptStartedAt?: string | null;
  emailLastError?: string;
  declineEmailStatus?: "pending" | "sending" | "sent" | "failed";
  declineEmailAttempts?: number;
  declineEmailAttemptStartedAt?: string | null;
  declineEmailLastError?: string;
  createdAt: string;
  updatedAt: string;
};
export type StorefrontOrderRequestDecision =
  | { action: "accept"; requestedDate: string; fulfilmentMethod: "Delivery" | "Pickup"; destination: string; deliveryFee: number; confirmedTotal: number; availabilityConfirmed: true }
  | { action: "decline" | "clarify"; note: string };
export type BakeryOrderCatalogItem = {
  id: string;
  familyId: string;
  familyName: string;
  sku: string;
  name: string;
  saleUnit: string;
  unitsPerSaleUnit: number;
  price: number;
  availableQuantity: number;
  lowStockThreshold: number;
  stockState: "stocked" | "low_stock" | "out_of_stock";
};

const apiBaseUrl = (
  process.env.NODE_ENV === "production"
    ? "/backend-api"
    : process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api"
).replace(/\/+$/, "");

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  const isFormData =
    typeof FormData !== "undefined" && init.body instanceof FormData;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      credentials: "include",
      cache: "no-store",
      headers: {
        ...(init.body && !isFormData
          ? { "Content-Type": "application/json" }
          : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(
      "Could not reach the server. Check that the API is running and try again.",
      0,
    );
  }

  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  };
  if (!response.ok) {
    throw new ApiError(
      body.error || "The request could not be completed.",
      response.status,
      body.code,
    );
  }
  return body as T;
}

export type AssetPhoto = {
  id: string;
  url: string;
  filename?: string;
  uploadedAt?: string;
};
export type AssetRecord = CompanyAsset & { photos?: AssetPhoto[] };
export type AssetListFilters = {
  limit?: number;
  cursor?: string;
  category?: AssetCategory;
  condition?: AssetCondition;
  status?: AssetStatus;
  location?: string;
  assignee?: string;
  search?: string;
};
export type AssetEventAction = {
  action:
    | "inspection"
    | "transfer"
    | "maintenance"
    | "maintenance-completed"
    | "status-change"
    | "dispose";
  date: string;
  condition?: AssetCondition;
  reason?: string;
  nextInspectionDate?: string;
  location?: string;
  assignee?: string;
  department?: string;
  work?: string;
  provider?: string;
  cost?: number;
  nextServiceDate?: string;
  status?: AssetStatus;
  note?: string;
};
export type AssetImportResult = {
  imported: number;
  importedEvents: number;
  duplicates: number;
  rejected: number | Array<{ assetTag?: string; reason: string }>;
};

export async function listAssets(filters: AssetListFilters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ limit: 200, ...filters })) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const result = await request<{
    assets: AssetRecord[];
    nextCursor: string | null;
  }>(`/assets?${params}`);
  return result;
}

export async function getAsset(id: string) {
  return request<{ asset: AssetRecord; events: AssetEvent[] }>(
    `/assets/${encodeURIComponent(id)}`,
  );
}

export async function createAsset(
  asset: Omit<CompanyAsset, "id" | "createdAt" | "updatedAt">,
) {
  return request<{ asset: AssetRecord }>("/assets", {
    method: "POST",
    body: JSON.stringify(asset),
  });
}

export async function updateAsset(id: string, changes: Partial<CompanyAsset>) {
  return request<{ asset: AssetRecord; event: AssetEvent }>(
    `/assets/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(changes),
    },
  );
}

export async function recordAssetEvent(id: string, input: AssetEventAction) {
  return request<{ asset: AssetRecord; event: AssetEvent }>(
    `/assets/${encodeURIComponent(id)}/events`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function importLegacyAssets(
  assets: CompanyAsset[],
  events: AssetEvent[],
) {
  return request<AssetImportResult>("/assets/import", {
    method: "POST",
    body: JSON.stringify({ assets, events }),
  });
}

type CloudinarySignedUploadResponse = {
  uploadUrl: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  publicId: string;
  folder: string;
  cloudName: string;
  resourceType: "image" | "raw";
  type: "upload" | "authenticated";
  maxBytes: number;
  allowedFormats: string[];
};

async function requestSignedCloudinaryUpload(
  file: File,
  options: {
    folder?: string;
    resourceType?: "image" | "raw";
    type?: "upload" | "authenticated";
    maxBytes?: number;
    allowedFormats?: string[];
    publicId?: string;
    endpoint?: string;
    familyId?: string;
  },
) {
  const signed = await request<CloudinarySignedUploadResponse>(
    options.endpoint || "/uploads/signed",
    {
      method: "POST",
      body: JSON.stringify(options.familyId
        ? { familyId: options.familyId }
        : {
          folder: options.folder,
          resourceType: options.resourceType || "image",
          type: options.type || "upload",
          maxBytes: options.maxBytes ?? 1024 * 1024,
          allowedFormats: options.allowedFormats,
          publicId: options.publicId,
        }),
    },
  );

  const form = new FormData();
  form.set("file", file);
  form.set("api_key", signed.apiKey);
  form.set("timestamp", String(signed.timestamp));
  form.set("signature", signed.signature);
  form.set("public_id", signed.publicId);
  form.set("folder", signed.folder);
  form.set("resource_type", signed.resourceType);
  form.set("type", signed.type);
  if (signed.maxBytes > 0) {
    form.set("max_file_size", String(signed.maxBytes));
  }
  if (signed.allowedFormats.length) {
    form.set("allowed_formats", signed.allowedFormats.join(","));
  }

  const cloudinaryResponse = await fetch(signed.uploadUrl, {
    method: "POST",
    body: form,
    credentials: "omit",
  });
  const payload = (await cloudinaryResponse.json().catch(() => ({}))) as {
    error?: { message?: string } | string;
    secure_url?: string;
    public_id?: string;
    resource_type?: string;
    format?: string;
    bytes?: number;
  };

  if (!cloudinaryResponse.ok || !payload.secure_url || !payload.public_id) {
    const message =
      typeof payload.error === "string"
        ? payload.error
        : payload.error?.message || "Cloudinary upload failed.";
    throw new ApiError(
      message,
      cloudinaryResponse.status || 400,
      "cloudinary_upload_failed",
    );
  }

  return {
    url: payload.secure_url,
    publicId: payload.public_id,
    resourceType: payload.resource_type || signed.resourceType,
    format: payload.format || undefined,
    bytes: payload.bytes ?? file.size,
  };
}

export async function uploadBakeryProductImage(familyId: string, file: File) {
  const upload = await requestSignedCloudinaryUpload(file, {
    endpoint: "/uploads/bakery-product-image/signed",
    familyId,
    resourceType: "image",
    type: "upload",
  });
  return {
    url: upload.url,
    publicId: upload.publicId,
    format: upload.format,
    bytes: upload.bytes,
  };
}

export async function deleteUnattachedBakeryProductImage(familyId: string, publicId: string) {
  return request<{ removed: boolean; imageCleanupPending: number }>(
    `/production/bakery/families/${encodeURIComponent(familyId)}/images/unattached`,
    {
      method: "DELETE",
      body: JSON.stringify({ publicId }),
    },
  );
}

export async function retryBakeryProductImageCleanup(familyId: string) {
  return request<{ imageCleanupPending: number }>(
    `/production/bakery/families/${encodeURIComponent(familyId)}/images/cleanup`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function uploadAssetPhoto(id: string, photo: File) {
  const upload = await requestSignedCloudinaryUpload(photo, {
    folder: "anli/assets",
    resourceType: "image",
    type: "upload",
    maxBytes: 5 * 1024 * 1024,
    allowedFormats: ["jpg", "jpeg", "png", "webp"],
  });

  return request<{ asset: AssetRecord }>(
    `/assets/${encodeURIComponent(id)}/photos`,
    {
      method: "POST",
      body: JSON.stringify({
        url: upload.url,
        publicId: upload.publicId,
        resourceType: upload.resourceType,
      }),
    },
  );
}

export async function deleteAssetPhoto(id: string, photoId: string) {
  return request<void>(
    `/assets/${encodeURIComponent(id)}/photos/${encodeURIComponent(photoId)}`,
    {
      method: "DELETE",
    },
  );
}

export function getPublicCompanyBrand() {
  return request<PublicCompanyBrand>("/profile-settings/public-brand");
}

export async function getCompanyProfile() {
  const { profile } = await request<{ profile: CompanyProfile }>(
    "/profile-settings",
  );
  return { profile: normalizeCompanyProfile(profile) };
}

export async function updateCompanyProfile(
  profile: Omit<CompanyProfile, "logo">,
) {
  const result = await request<{ profile: CompanyProfile }>(
    "/profile-settings",
    {
      method: "PUT",
      body: JSON.stringify(profile),
    },
  );
  return { profile: normalizeCompanyProfile(result.profile) };
}

export async function uploadCompanyLogo(file: File) {
  const upload = await requestSignedCloudinaryUpload(file, {
    folder: "anli/company-profile",
    resourceType: "image",
    type: "upload",
    maxBytes: 2 * 1024 * 1024,
    allowedFormats: ["png", "jpeg", "webp"],
  });

  return request<{ logo: CompanyLogo }>("/profile-settings/logo", {
    method: "POST",
    body: JSON.stringify({
      url: upload.url,
      publicId: upload.publicId,
      resourceType: upload.resourceType,
    }),
  });
}

export function removeCompanyLogo() {
  return request<{ logo: CompanyLogo }>("/profile-settings/logo", {
    method: "DELETE",
  });
}

export type ProductionIngredient = {
  materialId: string;
  materialName: string;
  unit: string;
  quantityPerTank: number;
};

export type ProductionMaterial = {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  packagingLevels?: MaterialPackagingLevel[];
  trackingMode?: "recipe-consumption" | "physical-count";
  lotTrackingRequired: boolean;
  active: boolean;
  balance: number;
  locations: RawMaterialLocationBalance[];
};

export type MaterialPackagingLevel = {
  name: string;
  quantity: number;
};

export type ReceiptPackagingSnapshot = {
  packageQuantity: number;
  packageUnit: string;
  baseUnitsPerPackage: number;
  packagePrice: number;
};

export type RawMaterialLocationBalance = {
  id?: string;
  location: string;
  quantity: number;
  reorderThreshold: number;
  responsibleUserId: string | null;
  responsibleUserName?: string | null;
  responsibleUserActive?: boolean;
};

export type RawMaterialMovementType =
  | "Opening balance"
  | "Receipt"
  | "Stock in"
  | "Stock out"
  | "Production use"
  | "Production use correction"
  | "Transfer"
  | "Adjustment increase"
  | "Adjustment decrease";

export type RawMovementRecord = {
  id: string;
  materialId: string;
  type: RawMaterialMovementType;
  direction: "in" | "out" | "transfer";
  quantity: number;
  unit: string;
  date: string;
  reference: string;
  receiptReference?: string;
  reason?: string;
  materialName: string;
  fromLocation?: string;
  toLocation?: string;
  supplier?: string;
  sourceReference?: string;
  unitCost?: number;
  receiptPackaging?: ReceiptPackagingSnapshot;
  lotAllocations?: RawMaterialLotAllocation[];
  actor: string;
  createdAt: string;
};

export type RawMaterialLotAllocation = {
  lotId: string;
  internalLotCode: string;
  supplierLotReference?: string;
  expiryDate?: string;
  dateLabelType?: "use_by" | "best_before";
  quantity: number;
  bestBeforeReviewReason?: string;
};

export type RawMaterialLotRecord = {
  id: string;
  materialId: string;
  internalLotCode: string;
  supplierLotReference: string;
  supplier: string;
  source: "receipt" | "opening" | "adjustment";
  receiptDate?: string;
  expiryDate?: string;
  dateLabelType?: "use_by" | "best_before";
  receivedQuantity: number;
  unitCost?: number;
  status: "available" | "quarantined" | "depleted";
  notes: string;
  material?: { id: string; code: string; name: string; unit: string };
  locations: Array<{ location: string; quantity: number }>;
  remainingQuantity: number;
};

export type RawMaterialAlert = {
  id: string;
  materialId:
    | { id: string; code: string; name: string; unit: string; category: string }
    | string;
  location: string;
  recipientUserId?: { id: string; name: string; email: string } | string | null;
  reorderThreshold: number;
  currentQuantity: number;
  status: "active" | "resolved";
  lastTriggeredAt?: string;
  updatedAt: string;
};

export type InventoryResponsibleUser = {
  id: string;
  name: string;
  email: string;
  roles: string[];
};

export type BakeryProductVariant = {
  id: string;
  familyId: string;
  sku: string;
  name: string;
  saleUnit: string;
  unitsPerSaleUnit: number;
  price: number;
  lowStockThreshold: number;
  packagingMaterials?: Array<{
    materialId: string;
    materialName: string;
    unit: string;
    quantityPerSaleUnit: number;
  }>;
  active: boolean;
  responsibleUserId?: string | null;
};

export type BakeryRecipeRecord = {
  id: string;
  familyId: string;
  version: number;
  batchYield: number;
  yieldUnit: string;
  ingredients: Array<{
    materialId: string;
    materialName: string;
    unit: string;
    quantityPerBatch: number;
  }>;
};

export type BakeryProductFamily = {
  id: string;
  code: string;
  name: string;
  category: string;
  flavour: string;
  baseUnit: string;
  activeRecipeId: string | null;
  shelfLifeDays: number;
  dateLabelType: "best_before" | "use_by";
  storageInstructions: string;
  active: boolean;
  imageCleanupPending?: number;
  storefront: {
    published: boolean;
    firstPublishedAt?: string | null;
    slug?: string;
    description: string;
    images: Array<{ url: string; publicId?: string; altText: string; sortOrder: number }>;
    ingredientsStatement: string;
    allergens: string[];
  };
  variants: BakeryProductVariant[];
  recipe: BakeryRecipeRecord | null;
};

export type BakeryProductFamilyUpdate = Omit<BakeryProductFamily, "variants" | "recipe">;
type BakeryProductVariantUpdate = Partial<Pick<
  BakeryProductVariant,
  "name" | "saleUnit" | "unitsPerSaleUnit" | "price" | "lowStockThreshold" | "active"
>>;
type BakeryProductVariantAddition = Pick<
  BakeryProductVariant,
  "sku" | "name" | "saleUnit" | "unitsPerSaleUnit" | "price"
> & {
  lowStockThreshold?: number;
  packagingMaterials?: Array<{ materialId: string; quantityPerSaleUnit: number }>;
};
type BakeryProductFamilyUpdateInput = Partial<Pick<
  BakeryProductFamily,
  "name" | "category" | "flavour" | "shelfLifeDays" | "dateLabelType" | "storageInstructions" | "active"
>> & {
  storefront?: Partial<Omit<BakeryProductFamily["storefront"], "firstPublishedAt">>;
  variantChanges?: {
    updates?: Array<{ id: string } & BakeryProductVariantUpdate>;
    additions?: BakeryProductVariantAddition[];
  };
};

export type BakeryBatchIngredient = {
  materialId: string;
  materialName: string;
  unit: string;
  expectedQuantity: number;
  actualQuantity: number;
  lotAllocations?: RawMaterialLotAllocation[];
};

export type BakeryBatchRecord = {
  id: string;
  reference: string;
  familyId: string;
  familyName: string;
  recipeId: string;
  recipeVersion: number;
  batchYield: number;
  yieldUnit: string;
  shelfLifeDays: number;
  batchMultiplier: number;
  notes: string;
  productionDate: string;
  location: string;
  status: "in_progress" | "completed" | "cancelled";
  ingredients: BakeryBatchIngredient[];
  outputs: Array<{
    variantId: string;
    sku: string;
    productName: string;
    saleUnit: string;
    unitsPerSaleUnit: number;
    quantity: number;
    packagingMaterials?: Array<{
      materialId: string;
      materialName: string;
      unit: string;
      quantityPerSaleUnit: number;
      actualQuantity: number;
      lotAllocations: RawMaterialLotAllocation[];
    }>;
  }>;
  wasteQuantity: number;
  wasteUnit: string;
  wasteReason: string;
  actualYield?: number;
  yieldVariance?: number;
  expiryDate?: string;
  dateLabelType: "best_before" | "use_by";
};

export type FinishedStockLotRecord = {
  id: string;
  reference: string;
  batchId: string | null;
  sourceType?: "production" | "manual_receipt" | "legacy_migration";
  sourceReference?: string;
  familyId: string;
  variantId: string;
  sku: string;
  productName: string;
  saleUnit: string;
  unitsPerSaleUnit: number;
  location: string;
  productionDate: string;
  expiryDate: string;
  dateLabelType: "best_before" | "use_by";
  producedQuantity: number;
  remainingQuantity: number;
  reservedQuantity: number;
  status: "active" | "depleted" | "written_off";
};

export type BakeryFinishedStockMovementRecord = {
  id: string;
  lotId: string;
  lotReference: string;
  sku: string;
  productName: string;
  saleUnit: string;
  type: string;
  direction: "in" | "out";
  quantity: number;
  date: string;
  reference: string;
  reason: string;
  sourceType: string;
  actor: string;
};

export async function listBakeryProductFamilies() {
  return request<{ families: BakeryProductFamily[] }>("/production/bakery/families");
}

export async function createBakeryProductFamily(input: {
  code: string;
  name: string;
  category: string;
  flavour?: string;
  baseUnit: string;
  shelfLifeDays: number;
  dateLabelType: "best_before" | "use_by";
  storageInstructions?: string;
  variants: Array<{
    sku: string;
    name: string;
    saleUnit: string;
    unitsPerSaleUnit: number;
    price: number;
    lowStockThreshold?: number;
    packagingMaterials?: Array<{ materialId: string; quantityPerSaleUnit: number }>;
  }>;
  storefront?: Partial<Omit<BakeryProductFamily["storefront"], "firstPublishedAt">>;
}) {
  return request<{ family: BakeryProductFamily }>("/production/bakery/families", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function addBakeryVariant(
  familyId: string,
  input: {
    sku: string;
    name: string;
    saleUnit: string;
    unitsPerSaleUnit: number;
    price: number;
    packagingMaterials?: Array<{ materialId: string; quantityPerSaleUnit: number }>;
  },
) {
  return request<{ variant: BakeryProductVariant }>(
    `/production/bakery/families/${encodeURIComponent(familyId)}/variants`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function updateBakeryProductFamily(
  id: string,
  input: BakeryProductFamilyUpdateInput,
) {
  return request<{ family: BakeryProductFamilyUpdate; imageCleanupPending?: number }>(
    `/production/bakery/families/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export async function updateBakeryProductVariant(
  id: string,
  input: BakeryProductVariantUpdate,
) {
  return request<{ variant: BakeryProductVariant }>(
    `/production/bakery/variants/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export async function saveBakeryRecipe(
  familyId: string,
  input: {
    batchYield: number;
    yieldUnit: string;
    ingredients: Array<{ materialId: string; quantityPerBatch: number }>;
  },
) {
  return request<{ recipe: BakeryRecipeRecord }>(
    `/production/bakery/families/${encodeURIComponent(familyId)}/recipe`,
    { method: "PUT", body: JSON.stringify(input) },
  );
}

export async function listBakeryProductionBatches() {
  return request<{ batches: BakeryBatchRecord[] }>("/production/bakery/batches?limit=200");
}

export async function createBakeryProductionBatch(input: {
  familyId: string;
  productionDate: string;
  location: string;
  batchMultiplier: number;
  notes?: string;
  idempotencyKey: string;
}) {
  return request<{ batch: BakeryBatchRecord; replayed: boolean }>("/production/bakery/batches", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function completeBakeryProductionBatch(
  id: string,
  input: {
    actualIngredients: Array<{ materialId: string; actualQuantity: number }>;
    outputs: Array<{ variantId: string; quantity: number }>;
    wasteQuantity: number;
    wasteReason?: string;
    expiryDate?: string;
    dateOverrideReason?: string;
    bestBeforeReviewReason?: string;
    idempotencyKey: string;
  },
) {
  return request<{ batch: BakeryBatchRecord; replayed: boolean }>(
    `/production/bakery/batches/${encodeURIComponent(id)}/complete`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function listFinishedStockLots(options: { expiring?: boolean } = {}) {
  const query = options.expiring ? "?expiring=true" : "";
  return request<{ lots: FinishedStockLotRecord[] }>(`/production/bakery/lots${query}`);
}

export async function listFinishedStockLotMovements(options: { from?: string; to?: string; limit?: number } = {}) {
  const params = new URLSearchParams();
  if (options.from) params.set("from", options.from);
  if (options.to) params.set("to", options.to);
  if (options.limit) params.set("limit", String(options.limit));
  const queryString = params.toString();
  const query = queryString ? `?${queryString}` : "";
  return request<{ movements: BakeryFinishedStockMovementRecord[] }>(`/production/bakery/lots/movements${query}`);
}

export async function reserveBakeryFinishedStockReceiptReference() {
  return request<{ reference: string }>("/production/bakery/lots/receipt-reference", {
    method: "POST",
  });
}

export async function receiveBakeryFinishedStockLot(input: {
  familyId: string;
  variantId: string;
  quantity: number;
  productionDate: string;
  receiptDate: string;
  expiryDate: string;
  location: string;
  reference: string;
  reason: string;
  idempotencyKey: string;
}) {
  return request<{
    lot: FinishedStockLotRecord;
    movement: BakeryFinishedStockMovementRecord;
    allocations: Array<{
      orderId: string;
      orderNumber: string;
      fulfillmentMode: "bakery_stock" | "preorder";
      status: string;
      allocatedQuantity: number;
      fullyReserved: boolean;
    }>;
    replayed: boolean;
  }>(
    "/production/bakery/lots/receipts",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function adjustBakeryFinishedStockLot(
  id: string,
  input: { direction: "in" | "out"; quantity: number; date: string; reason: string; idempotencyKey: string },
) {
  return request<{ lot: FinishedStockLotRecord; movement: BakeryFinishedStockMovementRecord; replayed: boolean }>(
    `/production/bakery/lots/${encodeURIComponent(id)}/adjustments`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function writeOffFinishedStockLot(
  id: string,
  input: { quantity: number; date: string; reason: string; idempotencyKey: string },
) {
  return request<{ lot: FinishedStockLotRecord; replayed: boolean }>(
    `/production/bakery/lots/${encodeURIComponent(id)}/write-off`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

type ApiPayment = Omit<SalePayment, "recordedAt"> & {
  createdAt?: string;
  updatedAt?: string;
};

export type ReceiptKind = "sales" | "credit-payments";
export type ReceiptFilters = {
  from?: string;
  to?: string;
  search?: string;
  favorite?: boolean;
  archived?: boolean;
};

export async function listManagedReceipts(
  kind: ReceiptKind,
  filters: ReceiptFilters = {},
  cursor?: string,
) {
  const params = new URLSearchParams({ limit: "100" });
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  if (filters.favorite) params.set("favorite", "true");
  if (filters.archived) params.set("archived", "true");
  if (cursor) params.set("cursor", cursor);
  return request<{
    receipts: ManagedReceipt[];
    nextCursor: string | null;
    stats: ReceiptStats;
  }>(`/receipts/${kind}?${params}`);
}

export async function listAllManagedReceipts(
  kind: ReceiptKind,
  filters: ReceiptFilters = {},
) {
  const receipts: ManagedReceipt[] = [];
  const visited = new Set<string>();
  let cursor: string | undefined;
  let stats: ReceiptStats = {
    count: 0,
    totalAmount: 0,
    totalPaid: 0,
    outstanding: 0,
  };
  do {
    const result = await listManagedReceipts(kind, filters, cursor);
    receipts.push(...result.receipts);
    stats = result.stats;
    cursor = result.nextCursor || undefined;
    if (cursor && visited.has(cursor))
      throw new ApiError(
        "The receipt list returned a repeated pagination cursor.",
        502,
      );
    if (cursor) visited.add(cursor);
  } while (cursor);
  return { receipts, stats };
}

export async function setManagedReceiptFavorite(
  kind: ReceiptKind,
  id: string,
  enabled: boolean,
) {
  return request<{ enabled: boolean }>(
    `/receipts/${kind}/${encodeURIComponent(id)}/favorite`,
    {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    },
  );
}

export async function setManagedReceiptArchived(
  kind: ReceiptKind,
  id: string,
  enabled: boolean,
) {
  return request<{ enabled: boolean; archivedAt: string | null }>(
    `/receipts/${kind}/${encodeURIComponent(id)}/archive`,
    {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    },
  );
}

export async function recordReceiptBulkExport(
  kind: ReceiptKind,
  action: "print" | "download",
  count: number,
  filters: ReceiptFilters,
) {
  await request<void>("/receipts/bulk-export", {
    method: "POST",
    body: JSON.stringify({ kind, action, count, filters }),
  });
}

type ApiSale = {
  id: string;
  receiptNumber: string;
  reference?: string;
  receiptYear: number;
  receiptSequence: number;
  customerId: string | null;
  assignedTo?: string | null;
  createdByName?: string;
  customer: SalePartySnapshot;
  company: SaleCompanySnapshot;
  date: string;
  lines: SaleLine[];
  total: number;
  paidAmount: number;
  paymentTerms: Sale["paymentTerms"];
  fulfilmentMethod?: Sale["fulfilmentMethod"];
  deliveryFee?: number;
  deliveryAddress?: string;
  dueDate?: string;
  payments?: ApiPayment[];
  createdAt: string;
};

function normalizeSalePayment(payment: ApiPayment): SalePayment {
  return {
    id: payment.id,
    saleId: payment.saleId,
    paymentReceiptNumber: payment.paymentReceiptNumber,
    amount: payment.amount,
    date: payment.date,
    method: payment.method,
    txnID: payment.txnID || undefined,
    note: payment.note || undefined,
    recordedAt:
      payment.createdAt || payment.updatedAt || `${payment.date}T00:00:00.000Z`,
  };
}

function normalizeSale(sale: ApiSale): { sale: Sale; payments: SalePayment[] } {
  const payments = (sale.payments ?? []).map(normalizeSalePayment);
  const lastPayment = payments[payments.length - 1];
  const customer = sale.customer?.name || "Walk-in customer";
  const lines = sale.lines ?? [];
  return {
    sale: {
      id: sale.id,
      reference: sale.receiptNumber || sale.reference || "",
      receiptNumber: sale.receiptNumber || sale.reference || "",
      date: sale.date,
      customer,
      customerId: sale.customerId || undefined,
      assignedTo: sale.assignedTo || undefined,
      createdByName: sale.createdByName || undefined,
      product: lines.map((line) => line.productName).join(", "),
      quantity: lines.reduce((total, line) => total + line.packs, 0),
      total: sale.total,
      status: sale.paidAmount >= sale.total ? "Paid" : "Pending",
      method:
        lastPayment?.method ||
        (sale.paymentTerms === "Credit" ? "Credit terms" : "Unpaid"),
      txnID: lastPayment?.txnID || undefined,
      paymentTerms: sale.paymentTerms,
      dueDate: sale.dueDate,
      fulfilmentMethod: sale.fulfilmentMethod,
      deliveryFee: sale.deliveryFee,
      deliveryAddress: sale.deliveryAddress || undefined,
      lines,
      customerSnapshot: sale.customer,
      companySnapshot: sale.company,
      paidAmount: sale.paidAmount,
      payments,
    },
    payments,
  };
}

export type CreateSaleInput = {
  customerId?: string;
  guest?: Pick<
    SalePartySnapshot,
    "name" | "contact" | "phone" | "email" | "address" | "tin"
  >;
  lines: Array<{
    variantId: string;
    packs: number;
    pricePerPack?: number;
    overrideReason?: string;
  }>;
  fulfilmentMethod: NonNullable<Sale["fulfilmentMethod"]>;
  deliveryFee: number;
  deliveryAddress?: string;
  paymentTerms: NonNullable<Sale["paymentTerms"]>;
  dueDate?: string;
  initialPaymentAmount: number;
  initialPaymentMethod?: SalePayment["method"];
  initialPaymentTxnID?: string;
  idempotencyKey: string;
};

export async function listSales() {
  const sales: Sale[] = [];
  const payments: SalePayment[] = [];
  const visited = new Set<string>();
  let cursor: string | undefined;
  do {
    const params = new URLSearchParams({ limit: "200" });
    if (cursor) params.set("cursor", cursor);
    const result = await request<{
      sales: ApiSale[];
      nextCursor: string | null;
    }>(`/sales?${params}`);
    for (const row of result.sales) {
      const normalized = normalizeSale(row);
      sales.push(normalized.sale);
      payments.push(...normalized.payments);
    }
    cursor = result.nextCursor || undefined;
    if (cursor && visited.has(cursor))
      throw new Error("The sales list returned a repeated pagination cursor.");
    if (cursor) visited.add(cursor);
  } while (cursor);
  return { sales, payments };
}

export async function createSale(input: CreateSaleInput) {
  const result = await request<{
    sale: ApiSale;
    payments: ApiSale["payments"];
    replayed?: boolean;
  }>("/sales", {
    method: "POST",
    body: JSON.stringify(input),
  });
  const normalized = normalizeSale({
    ...result.sale,
    payments: result.payments ?? result.sale.payments,
  });
  if (!normalized.sale.receiptNumber)
    throw new ApiError(
      "The server saved the sale but did not return a receipt number. Contact an administrator before retrying.",
      502,
    );
  return { ...normalized, replayed: result.replayed ?? false };
}

export async function recordSalePayment(
  id: string,
  input: Omit<
    CreateSaleInput,
    | "customerId"
    | "guest"
    | "lines"
    | "paymentTerms"
    | "dueDate"
    | "initialPaymentAmount"
    | "initialPaymentMethod"
    | "initialPaymentTxnID"
    | "fulfilmentMethod"
    | "deliveryFee"
    | "deliveryAddress"
  > & {
    amount: number;
    date: string;
    method: SalePayment["method"];
    txnID?: string;
    note?: string;
  },
) {
  const result = await request<{
    payment: Omit<SalePayment, "recordedAt"> & {
      createdAt?: string;
      updatedAt?: string;
    };
    payments: Array<
      Omit<SalePayment, "recordedAt"> & {
        createdAt?: string;
        updatedAt?: string;
      }
    >;
    replayed?: boolean;
  }>(`/sales/${encodeURIComponent(id)}/payments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return {
    payment: normalizeSalePayment(result.payment),
    payments: result.payments.map(normalizeSalePayment),
    replayed: result.replayed ?? false,
  };
}

export type NotificationCategory =
  | "approval"
  | "leave"
  | "payroll"
  | "salary_advance"
  | "expense"
  | "inventory"
  | "sales"
  | "orders"
  | "security"
  | "general";
export type NotificationSeverity = "info" | "action_required" | "urgent";
export type NotificationRecord = {
  id: string;
  type: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  resource: { type: string; id: string; reference?: string };
  occurredAt: string;
  readAt: string | null;
  expiresAt: string | null;
  createdAt: string;
};
export type NotificationPage = {
  notifications: NotificationRecord[];
  unreadCount: number;
  nextCursor: string | null;
};

export type CreditReminderSettings = {
  daysBeforeDue: number[];
  daysAfterDue: number[];
  repeatOverdueEveryDays: number;
  escalateAfterDays: number;
  timeZone: "Africa/Kampala";
};

export type SalesOwner = Pick<UserAccount, "id" | "name" | "email" | "roles">;

export const NOTIFICATION_SOCKET_URL = apiBaseUrl.replace(/\/api\/?$/, "");

export async function listNotifications(
  options: {
    limit?: number;
    cursor?: string;
    unread?: boolean;
    category?: "action_required";
  } = {},
) {
  const params = new URLSearchParams({ limit: String(options.limit ?? 50) });
  if (options.cursor) params.set("cursor", options.cursor);
  if (options.unread) params.set("unread", "true");
  if (options.category) params.set("category", options.category);
  return request<NotificationPage>(`/notifications?${params.toString()}`);
}

export async function markNotificationRead(id: string) {
  return request<{ notification: NotificationRecord; unreadCount: number }>(
    `/notifications/${encodeURIComponent(id)}/read`,
    {
      method: "PATCH",
    },
  );
}

export async function markAllNotificationsRead() {
  return request<{ updated: number; unreadCount: number }>(
    "/notifications/read-all",
    { method: "PATCH" },
  );
}

export async function getCreditReminderSettings() {
  return request<{ settings: CreditReminderSettings }>(
    "/notifications/credit-reminder-settings",
  );
}

export async function updateCreditReminderSettings(
  settings: Omit<CreditReminderSettings, "timeZone">,
) {
  return request<{ settings: CreditReminderSettings }>(
    "/notifications/credit-reminder-settings",
    {
      method: "PUT",
      body: JSON.stringify(settings),
    },
  );
}

export async function listSalesOwners() {
  const result = await request<{ users: SalesOwner[] }>("/sales/owners");
  return result.users;
}

export async function updateCreditSale(
  id: string,
  input: { customerId?: string; dueDate?: string; assignedTo?: string | null },
) {
  const result = await request<{ sale: ApiSale }>(
    `/sales/${encodeURIComponent(id)}/credit`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
  return normalizeSale(result.sale).sale;
}

export async function getCreditCustomerStatement(customerId: string) {
  return request<{
    customer: { id: string; name: string; phone?: string; email?: string };
    sales: Array<ApiSale & { balance: number; payments: ApiPayment[] }>;
    summary: {
      totalCredit: number;
      totalPaid: number;
      outstanding: number;
      overdue: number;
    };
  }>(`/sales/credit-customers/${encodeURIComponent(customerId)}/statement`);
}

export async function listProductionMaterials() {
  return listRawMaterials();
}

export async function listRawMaterials() {
  return request<{ materials: ProductionMaterial[] }>("/production/materials");
}

export async function listInventoryResponsibleUsers() {
  return request<{ users: InventoryResponsibleUser[] }>(
    "/production/materials/responsible-users",
  );
}

export async function createProductionMaterial(input: {
  code: string;
  name: string;
  category: string;
  unit: string;
  packagingLevels?: MaterialPackagingLevel[];
  trackingMode?: "recipe-consumption" | "physical-count";
}) {
  return request<{ material: ProductionMaterial }>("/production/materials", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateProductionMaterial(
  id: string,
  input: {
    code: string;
    name: string;
    category: string;
    unit: string;
    packagingLevels?: MaterialPackagingLevel[];
    trackingMode?: "recipe-consumption" | "physical-count";
  },
) {
  return request<{ material: ProductionMaterial }>(
    `/production/materials/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export async function deleteProductionMaterial(id: string) {
  return request<{
    deleted: true;
    materialId: string;
    deletedUnit: string;
    deletedStock: number;
    deletedLocationCount: number;
    preservedMovementCount: number;
  }>(`/production/materials/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export type RawMaterialCountPackageEntry = {
  name: string;
  quantity: number;
};

export type RawMaterialCountRecord = {
  id: string;
  materialId: string;
  materialName: string;
  unit: string;
  location: string;
  countDate: string;
  status: "draft" | "submitted";
  packageEntries: Array<
    RawMaterialCountPackageEntry & { baseUnitsPerPackage: number }
  >;
  packagingSnapshot: Array<{
    name: string;
    quantity: number;
    baseUnitsPerPackage: number;
  }>;
  lotCounts?: Array<{
    lotId: string;
    internalLotCode: string;
    packageEntries: Array<RawMaterialCountPackageEntry & { baseUnitsPerPackage: number }>;
    expectedQuantity: number;
    countedQuantity: number;
    variance: number;
  }>;
  expectedQuantity: number;
  countedQuantity: number;
  variance: number;
  adjustmentMovementId: string | null;
  submittedAt: string | null;
};

export type RawMaterialCountInput = {
  materialId: string;
  location: string;
  countDate: string;
  packageEntries: RawMaterialCountPackageEntry[];
  lotCounts?: Array<{ lotId: string; packageEntries: RawMaterialCountPackageEntry[] }>;
  idempotencyKey?: string;
};

export async function previewRawMaterialCount(input: RawMaterialCountInput) {
  return request<{
    materialId: string;
    location: string;
    countDate: string;
    expectedQuantity: number;
    countedQuantity: number;
    variance: number;
    unit: string;
    packagingSnapshot: Array<{
      name: string;
      quantity: number;
      baseUnitsPerPackage: number;
    }>;
    lotCounts?: RawMaterialCountRecord["lotCounts"];
  }>("/production/materials/counts/preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function saveRawMaterialCount(input: RawMaterialCountInput) {
  return request<{ count: RawMaterialCountRecord }>(
    "/production/materials/counts/drafts",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function submitRawMaterialCount(input: RawMaterialCountInput) {
  return request<{ count: RawMaterialCountRecord; replayed: boolean }>(
    "/production/materials/counts/submit",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function listRawMaterialCounts(
  filters: {
    materialId?: string;
    location?: string;
    countDate?: string;
    limit?: number;
  } = {},
) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return request<{ counts: RawMaterialCountRecord[] }>(
    `/production/materials/counts${params.size ? `?${params.toString()}` : ""}`,
  );
}

export async function configureRawMaterialLocation(
  id: string,
  location: string,
  input: { reorderThreshold: number; responsibleUserId: string | null },
) {
  return request<{
    location: RawMaterialLocationBalance;
    responsibleUser: { id: string; name: string } | null;
  }>(
    `/production/materials/${encodeURIComponent(id)}/locations/${encodeURIComponent(location)}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  );
}

export async function receiveProductionMaterial(
  id: string,
  input: {
    quantity?: number;
    date: string;
    reference?: string;
    reason: string;
    location: string;
    supplier?: string;
    sourceReference?: string;
    supplierLotReference?: string;
    expiryDate?: string;
    dateLabelType?: "use_by" | "best_before";
    unitCost?: number;
    packageUnit?: string;
    packageQuantity?: number;
    packagePrice?: number;
    idempotencyKey: string;
  },
) {
  return request<{ balance: number; movement: RawMovementRecord }>(
    `/production/materials/${encodeURIComponent(id)}/receipts`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function listProductionMaterialLots(
  filters: { materialId?: string; location?: string; status?: string; limit?: number } = {},
) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return request<{ lots: RawMaterialLotRecord[] }>(
    `/production/materials/lots${params.size ? `?${params.toString()}` : ""}`,
  );
}

export async function adjustRawMaterialStock(input: {
  materialId: string;
  location: string;
  direction: "in" | "out";
  quantity: number;
  date: string;
  reference?: string;
  reason: string;
  idempotencyKey: string;
}) {
  return request<{ balance: number; movement: RawMovementRecord }>(
    "/production/materials/adjustments",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function transferRawMaterialStock(input: {
  materialId: string;
  fromLocation: string;
  toLocation: string;
  quantity: number;
  date: string;
  reference?: string;
  reason: string;
  idempotencyKey: string;
}) {
  return request<{ balance: number; movement: RawMovementRecord }>(
    "/production/materials/transfers",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function listProductionMaterialMovements(
  filters: {
    materialId?: string;
    location?: string;
    type?: string;
    from?: string;
    to?: string;
  } = {},
) {
  const params = new URLSearchParams({ limit: "200" });
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  return request<{ movements: RawMovementRecord[] }>(
    `/production/materials/movements?${params.toString()}`,
  );
}

export async function listRawMaterialAlerts() {
  return request<{ alerts: RawMaterialAlert[] }>(
    "/production/materials/low-stock?limit=200",
  );
}

export type EmployeeDraftRecord = {
  id: string;
  employee: Partial<Employee>;
  currentStep: number;
  updatedAt: string;
};

function normalizeEmployee(employee: Employee): Employee {
  const documents = (employee.documents ?? []).map((document) => {
    const absoluteUrl = document.url.startsWith("http")
      ? document.url
      : `${apiBaseUrl}${document.url}`;
    return { ...document, url: absoluteUrl, download_Url: absoluteUrl };
  });
  return {
    ...employee,
    dateOfBirth: employee.dateOfBirth?.slice(0, 10),
    image: employee.image ?? {
      url: employee.photoUrl ?? "",
      publicId: "",
    },
    photoUrl: employee.image?.url ?? employee.photoUrl ?? "",
    documents,
    salary: employee.salary ?? 0,
  };
}

export async function listEmployees(
  filters: {
    q?: string;
    department?: string;
    category?: string;
    frequency?: string;
    status?: string;
  } = {},
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) search.set(key, value);
  }
  const suffix = search.size ? `?${search.toString()}` : "";
  const result = await request<{ employees: Employee[]; limited: boolean }>(
    `/employees${suffix}`,
  );
  return { ...result, employees: result.employees.map(normalizeEmployee) };
}

export async function listCustomers() {
  const customers: Customer[] = [];
  const visited = new Set<string>();
  let cursor: string | undefined;
  do {
    const search = new URLSearchParams({ limit: "200" });
    if (cursor) search.set("cursor", cursor);
    const page = await request<{
      customers: Customer[];
      nextCursor: string | null;
    }>(`/customers?${search}`);
    customers.push(...page.customers);
    cursor = page.nextCursor || undefined;
    if (cursor && visited.has(cursor))
      throw new Error(
        "The customer list returned a repeated pagination cursor.",
      );
    if (cursor) visited.add(cursor);
  } while (cursor);
  return customers;
}

export async function createCustomer(customer: CustomerInput) {
  const result = await request<{ customer: Customer }>("/customers", {
    method: "POST",
    body: JSON.stringify(customer),
  });
  return result.customer;
}

export async function updateCustomer(id: string, customer: CustomerUpdate) {
  const result = await request<{ customer: Customer }>(
    `/customers/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(customer),
    },
  );
  return result.customer;
}

export async function changeCustomerStatus(
  id: string,
  status: Customer["status"],
) {
  const result = await request<{ customer: Customer }>(
    `/customers/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
  );
  return result.customer;
}

export async function archiveCustomer(id: string) {
  const result = await request<{ customer: Customer }>(
    `/customers/${encodeURIComponent(id)}/archive`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  return result.customer;
}

export async function restoreCustomer(id: string) {
  const result = await request<{ customer: Customer }>(
    `/customers/${encodeURIComponent(id)}/restore`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  return result.customer;
}

function normalizeOrderApi(order: OrderApiRecord): Order {
  const statusHistory = order.statusHistory.map((event) => ({
    type: event.type,
    status: (event.toStatus || event.fromStatus || order.status) as OrderStatus,
    at: event.at,
    actor: event.actor,
    reason: event.reason,
  }));
  return {
    id: order.id,
    reference: order.orderNumber,
    orderNumber: order.orderNumber,
    date: order.date,
    createdAt: order.createdAt,
    customer: order.customer.name,
    customerId: order.customerId,
    items: order.items.map((item, index) => ({
      id: item.lineId || `${order.id}-line-${index + 1}`,
      product: item.productName,
      quantity: item.packs,
      unitPrice: item.pricePerPack,
      lineTotal: item.lineTotal,
      variantId: item.variantId || undefined,
      productCode: item.productCode,
      sku: item.sku || undefined,
      saleUnit: item.saleUnit || undefined,
      unitsPerSaleUnit: item.unitsPerSaleUnit || undefined,
      overrideReason: item.overrideReason || undefined,
    })),
    total: order.total,
    deliveryFee: order.deliveryFee ?? 0,
    requestedDate: order.requestedDate,
    promisedDate: order.promisedDate || undefined,
    fulfillmentMode: order.fulfillmentMode || "bakery_stock",
    fulfilmentMethod: order.fulfilmentMethod,
    destination: order.destination,
    paymentTerms: order.paymentTerms,
    dueDate: order.dueDate || undefined,
    status: order.status,
    statusHistory,
    completedAt: order.completedAt || undefined,
    priority: order.priority,
    priorityReason: order.priorityReason,
    archivedAt: order.archivedAt || undefined,
    notes: order.notes,
    paidAmount: order.paidAmount,
    reserved: order.reserved,
    saleId: order.saleId || undefined,
  };
}

export async function listOrders() {
  const orders: Order[] = [];
  const visited = new Set<string>();
  let cursor: string | undefined;
  let pageNumber = 1;
  let total = 0;
  let paginationMode: "cursor" | "page" | undefined;
  const pageSize = 200;
  do {
    const search = new URLSearchParams({ limit: String(pageSize) });
    if (cursor) {
      search.set("cursor", cursor);
    } else {
      // In staggered deployments, legacy servers can still return page metadata
      // even when the client is probing the newer cursor contract. Start with the
      // page form so the first response can establish the server's mode while
      // still allowing a clean cursor pivot on the next request.
      search.set("page", String(pageNumber));
      if (paginationMode === "cursor") {
        search.delete("page");
      }
    }
    const result = await request<{
      orders: OrderApiRecord[];
      nextCursor?: string | null;
      total?: number;
      page?: number;
      limit?: number;
    }>(`/orders?${search}`);
    if (
      !Array.isArray(result.orders) ||
      (result.limit !== undefined && result.limit !== pageSize)
    ) {
      throw new Error(
        "The order list returned inconsistent pagination metadata.",
      );
    }
    orders.push(...result.orders.map(normalizeOrderApi));
    if (result.nextCursor !== undefined) {
      if (paginationMode === "page")
        throw new Error(
          "The order list changed pagination modes between pages.",
        );
      paginationMode = "cursor";
      cursor = result.nextCursor || undefined;
      if (cursor && visited.has(cursor))
        throw new Error(
          "The order list returned a repeated pagination cursor.",
        );
      if (cursor) visited.add(cursor);
      if (cursor && result.orders.length === 0)
        throw new Error(
          "The order list returned inconsistent pagination metadata.",
        );
    } else {
      if (
        !Number.isSafeInteger(result.total) ||
        (result.total ?? -1) < 0 ||
        result.page !== pageNumber
      ) {
        throw new Error(
          "The order list returned inconsistent pagination metadata.",
        );
      }
      if (paginationMode === "cursor")
        throw new Error(
          "The order list changed pagination modes between pages.",
        );
      paginationMode = "page";
      total = result.total ?? 0;
      pageNumber += 1;
      if (orders.length < total && result.orders.length === 0)
        throw new Error(
          "The order list returned inconsistent pagination metadata.",
        );
    }
  } while (cursor || (paginationMode === "page" && orders.length < total));
  return orders;
}

export async function listBakeryOrderCatalog() {
  const result = await request<{ products: BakeryOrderCatalogItem[] }>("/orders/bakery-catalog");
  if (!Array.isArray(result.products) || result.products.some((product) =>
    !product ||
    typeof product.id !== "string" ||
    typeof product.familyId !== "string" ||
    typeof product.familyName !== "string" ||
    typeof product.sku !== "string" ||
    typeof product.name !== "string" ||
    typeof product.saleUnit !== "string" ||
    !Number.isSafeInteger(product.lowStockThreshold) ||
    product.lowStockThreshold < 0 ||
    !["stocked", "low_stock", "out_of_stock"].includes(product.stockState) ||
    !Number.isSafeInteger(product.unitsPerSaleUnit) ||
    product.unitsPerSaleUnit < 1 ||
    !Number.isSafeInteger(product.price) ||
    product.price < 1 ||
    !Number.isSafeInteger(product.availableQuantity) ||
    product.availableQuantity < 0
  )) {
    throw new Error("The bakery order catalog response is invalid.");
  }
  return result.products;
}

export async function getOrderAttentionCount() {
  const search = new URLSearchParams({
    status: "Pending",
    archived: "false",
    page: "1",
    limit: "1",
  });
  const [result, reviewCount] = await Promise.all([
    request<{
      orders: OrderApiRecord[];
      total: number;
      page?: number;
      limit?: number;
    }>(`/orders?${search}`),
    request<{ count: number }>("/storefront/order-requests/review-count"),
  ]);
  if (
    !Array.isArray(result.orders) ||
    !Number.isSafeInteger(result.total) ||
    result.total < 0 ||
    (result.page !== undefined && result.page !== 1) ||
    (result.limit !== undefined && result.limit !== 1)
  ) {
    throw new Error(
      "The pending order count returned inconsistent pagination metadata.",
    );
  }
  if (!Number.isSafeInteger(reviewCount.count) || reviewCount.count < 0) {
    throw new Error("The website request review count is invalid.");
  }
  const total = result.total + reviewCount.count;
  if (!Number.isSafeInteger(total)) {
    throw new Error("The combined order attention count is invalid.");
  }
  return total;
}

export async function listBakeryPreorderDemand() {
  const result = await request<{ demands: OrderApiRecord[] }>("/orders/production-demand");
  if (!Array.isArray(result.demands)) {
    throw new Error("The preorder demand response is invalid.");
  }
  return result.demands.map((order) => ({
    ...normalizeOrderApi(order),
    items: order.items.map((item, index) => ({
      id: item.lineId || `${order.id}-line-${index + 1}`,
      product: item.productName,
      quantity: item.packs,
      unitPrice: item.pricePerPack,
      lineTotal: item.lineTotal,
      variantId: item.variantId || undefined,
      productCode: item.productCode,
      sku: item.sku || undefined,
      saleUnit: item.saleUnit || undefined,
      unitsPerSaleUnit: item.unitsPerSaleUnit || undefined,
      overrideReason: item.overrideReason || undefined,
      reservedQuantity: item.reservedQuantity || 0,
      outstandingQuantity: item.outstandingQuantity || 0,
    })),
  }));
}

export async function listStorefrontOrderRequests(page = 1, limit = 50) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  const result = await request<{
    requests: StorefrontOrderRequest[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    reviewCount: number;
  }>(`/storefront/order-requests?${params.toString()}`);
  if (
    !Array.isArray(result.requests) ||
    !Number.isSafeInteger(result.page) ||
    result.page < 1 ||
    !Number.isSafeInteger(result.limit) ||
    result.limit < 1 ||
    !Number.isSafeInteger(result.total) ||
    result.total < 0 ||
    !Number.isSafeInteger(result.totalPages) ||
    result.totalPages < 0 ||
    !Number.isSafeInteger(result.reviewCount) ||
    result.reviewCount < 0 ||
    result.requests.some((item) =>
      !item ||
      typeof item.id !== "string" ||
      typeof item.reference !== "string" ||
      !item.customer ||
      typeof item.customer.name !== "string" ||
      typeof item.customer.email !== "string" ||
      typeof item.customer.phone !== "string" ||
      !Array.isArray(item.items) ||
      !Number.isSafeInteger(item.total) ||
        (item.minimumDeliveryFee !== undefined &&
          (!Number.isSafeInteger(item.minimumDeliveryFee) || item.minimumDeliveryFee < 0)) ||
      !["pending", "clarification_requested", "accepted", "declined"].includes(item.status)
    )
  ) {
    throw new Error("The website order request response is invalid.");
  }
  return result;
}

export async function listStorefrontOrderRequestHistory(filters: {
  status?: "all" | "accepted" | "declined";
  search?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
} = {}) {
  const params = new URLSearchParams({
    status: filters.status || "all",
    page: String(filters.page ?? 1),
    limit: String(filters.limit ?? 25),
  });
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);

  const result = await request<{
    requests: StorefrontOrderRequest[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }>(`/storefront/order-requests/history?${params.toString()}`);
  if (
    !Array.isArray(result.requests) ||
    !Number.isSafeInteger(result.page) ||
    result.page < 1 ||
    !Number.isSafeInteger(result.limit) ||
    result.limit < 1 ||
    !Number.isSafeInteger(result.total) ||
    result.total < 0 ||
    !Number.isSafeInteger(result.totalPages) ||
    result.totalPages < 0 ||
    result.requests.some((item) =>
      !item ||
      typeof item.id !== "string" ||
      typeof item.reference !== "string" ||
      !item.customer ||
      typeof item.customer.name !== "string" ||
      !Array.isArray(item.items) ||
      !Number.isSafeInteger(item.total) ||
      (item.status !== "accepted" && item.status !== "declined")
    )
  ) {
    throw new Error("The website order request history response is invalid.");
  }
  return result;
}

export async function decideStorefrontOrderRequest(
  id: string,
  decision: StorefrontOrderRequestDecision,
) {
  return request<{
    request: StorefrontOrderRequest;
    orderId?: string;
    orderNumber?: string;
    declineEmailStatus?: "sent" | "failed" | "sending";
    replayed: boolean;
  }>(`/storefront/order-requests/${encodeURIComponent(id)}/${decision.action}`, {
    method: "POST",
    body: JSON.stringify(decision.action === "accept" ? {
      requestedDate: decision.requestedDate,
      fulfilmentMethod: decision.fulfilmentMethod,
      destination: decision.destination,
      deliveryFee: decision.deliveryFee,
      confirmedTotal: decision.confirmedTotal,
      availabilityConfirmed: decision.availabilityConfirmed,
    } : { note: decision.note }),
  });
}

export async function retryStorefrontOrderRequestAcknowledgement(id: string) {
  return request<{ emailStatus: "sent" | "failed" | "sending" }>(
    `/storefront/order-requests/${encodeURIComponent(id)}/retry-email`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function retryStorefrontOrderRequestDeclineEmail(id: string) {
  return request<{ emailStatus: "sent" | "failed" | "sending" }>(
    `/storefront/order-requests/${encodeURIComponent(id)}/retry-decline-email`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export async function getOrderDetails(id: string) {
  const result = await request<{
    order: OrderApiRecord;
    payments: OrderPaymentRecord[];
  }>(`/orders/${encodeURIComponent(id)}`);
  return {
    order: normalizeOrderApi(result.order),
    payments: result.payments,
  };
}

export async function createOrder(input: OrderInput) {
  const result = await request<{ order: OrderApiRecord }>("/orders", {
    method: "POST",
    body: JSON.stringify({
      ...input,
      idempotencyKey: input.idempotencyKey || createId("ORD-REQUEST"),
    }),
  });
  return normalizeOrderApi(result.order);
}

export async function updateOrder(id: string, input: Partial<OrderInput>) {
  const result = await request<{ order: OrderApiRecord }>(
    `/orders/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  );
  return normalizeOrderApi(result.order);
}

export async function confirmOrder(
  id: string,
  promisedDate?: string,
  capacityReviewNote?: string,
) {
  const result = await request<{ order: OrderApiRecord }>(
    `/orders/${encodeURIComponent(id)}/confirm`,
    {
      method: "POST",
      body: JSON.stringify({
        ...(promisedDate ? { promisedDate } : {}),
        ...(capacityReviewNote ? { capacityReviewNote } : {}),
      }),
    },
  );
  return normalizeOrderApi(result.order);
}

export async function changeOrderStatus(
  id: string,
  status: OrderStatus,
  reason = "",
) {
  const result = await request<{ order: OrderApiRecord }>(
    `/orders/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status, reason }),
    },
  );
  return normalizeOrderApi(result.order);
}

export async function allocateBakeryOrderStock(id: string) {
  const result = await request<{
    order: OrderApiRecord;
    allocation: {
      orderId: string;
      orderNumber: string;
      fulfillmentMode: "bakery_stock" | "preorder";
      status: string;
      allocatedQuantity: number;
      fullyReserved: boolean;
      newlyAllocatedQuantity: number;
    };
  }>(`/orders/${encodeURIComponent(id)}/allocate-stock`, {
    method: "POST",
  });
  return { ...result, order: normalizeOrderApi(result.order) };
}

export async function recordOrderPayment(
  id: string,
  input: {
    amount: number;
    date: string;
    method: SalePayment["method"];
    txnID?: string;
    note?: string;
    idempotencyKey: string;
  },
) {
  return request<{
    payment: OrderPaymentRecord;
    payments: OrderPaymentRecord[];
    replayed: boolean;
  }>(`/orders/${encodeURIComponent(id)}/payments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fulfillOrder(id: string) {
  const result = await request<{
    order: OrderApiRecord;
    sale: ApiSale;
    payments: ApiPayment[];
    replayed: boolean;
  }>(`/orders/${encodeURIComponent(id)}/fulfill`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  const normalizedSale = normalizeSale({
    ...result.sale,
    payments: result.payments,
  });
  return {
    order: normalizeOrderApi(result.order),
    ...normalizedSale,
    replayed: result.replayed,
  };
}

export async function archiveOrder(id: string) {
  const result = await request<{ order: OrderApiRecord }>(
    `/orders/${encodeURIComponent(id)}/archive`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  return normalizeOrderApi(result.order);
}

export async function restoreOrder(id: string) {
  const result = await request<{ order: OrderApiRecord }>(
    `/orders/${encodeURIComponent(id)}/restore`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  return normalizeOrderApi(result.order);
}

export async function importLegacyCustomers(customers: Customer[]) {
  const imported: Customer[] = [];
  const existing: string[] = [];
  const rejected: { id: string; index: number; reason: string }[] = [];
  const batchSize = 200;
  for (let start = 0; start < customers.length; start += batchSize) {
    const result = await request<{
      imported: Customer[];
      existing: string[];
      rejected: { id: string; index: number; reason: string }[];
    }>("/customers/legacy-import", {
      method: "POST",
      body: JSON.stringify({
        customers: customers.slice(start, start + batchSize),
      }),
    });
    imported.push(...result.imported);
    existing.push(...result.existing);
    rejected.push(
      ...result.rejected.map((item) => ({
        ...item,
        index: item.index + start,
      })),
    );
  }
  return { imported, existing, rejected };
}

export async function getEmployee(id: string) {
  const result = await request<{ employee: Employee; limited: boolean }>(
    `/employees/${encodeURIComponent(id)}`,
  );
  return { ...result, employee: normalizeEmployee(result.employee) };
}

export async function createEmployee(
  employee: Omit<
    Employee,
    "id" | "number" | "documents" | "image" | "photoUrl"
  >,
) {
  const result = await request<{ employee: Employee }>("/employees", {
    method: "POST",
    body: JSON.stringify(employee),
  });
  return normalizeEmployee(result.employee);
}

const EMPLOYEE_PROFILE_UPDATE_FIELDS: readonly (keyof Employee)[] = [
  "name",
  "firstName",
  "secondName",
  "otherNames",
  "dateOfBirth",
  "gender",
  "maritalStatus",
  "spouseName",
  "spousePhone",
  "childrenCount",
  "educationLevel",
  "profession",
  "phone",
  "email",
  "currentAddress",
  "placeOfOrigin",
  "nextOfKinName",
  "nextOfKinRelationship",
  "nextOfKinPhone",
  "nextOfKinAddress",
  "mother",
  "father",
  "category",
  "department",
  "role",
  "status",
  "salary",
  "compensationType",
  "paymentFrequency",
  "nssfNumber",
  "tinNumber",
  "nssfApplies",
  "taxApplies",
  "notes",
  "userId",
  "supervisorUserId",
];

export async function updateEmployee(id: string, employee: Partial<Employee>) {
  const changes: Partial<Employee> = {};
  for (const field of EMPLOYEE_PROFILE_UPDATE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(employee, field)) {
      Object.assign(changes, { [field]: employee[field] });
    }
  }
  const result = await request<{ employee: Employee }>(
    `/employees/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(changes),
    },
  );
  return normalizeEmployee(result.employee);
}

export async function deactivateEmployee(id: string) {
  const result = await request<{ employee: Employee }>(
    `/employees/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
  return normalizeEmployee(result.employee);
}

export async function uploadEmployeeImage(id: string, file: File) {
  const upload = await requestSignedCloudinaryUpload(file, {
    folder: "anli/employees/images",
    resourceType: "image",
    type: "upload",
    maxBytes: 5 * 1024 * 1024,
    allowedFormats: ["png", "jpeg", "webp"],
  });

  return request<{ image: { url: string; publicId: string } }>(
    `/employees/${encodeURIComponent(id)}/image`,
    {
      method: "POST",
      body: JSON.stringify({
        url: upload.url,
        publicId: upload.publicId,
        resourceType: upload.resourceType,
      }),
    },
  );
}

export function removeEmployeeImage(id: string) {
  return request<{ image: { url: string; publicId: string } }>(
    `/employees/${encodeURIComponent(id)}/image`,
    {
      method: "DELETE",
    },
  );
}

export async function uploadEmployeeDocument(
  id: string,
  title: string,
  file: File,
) {
  const upload = await requestSignedCloudinaryUpload(file, {
    folder: "anli/employees/documents",
    resourceType: "raw",
    type: "authenticated",
    maxBytes: 10 * 1024 * 1024,
    allowedFormats: ["pdf", "doc", "docx", "jpg", "jpeg", "png"],
  });

  return request<{ document: EmployeeDocument }>(
    `/employees/${encodeURIComponent(id)}/documents`,
    {
      method: "POST",
      body: JSON.stringify({
        title,
        url: upload.url,
        publicId: upload.publicId,
        resourceType: upload.resourceType,
        fileName: file.name,
      }),
    },
  );
}

export function removeEmployeeDocument(employeeId: string, documentId: string) {
  return request<{ removed: boolean }>(
    `/employees/${encodeURIComponent(employeeId)}/documents/${encodeURIComponent(documentId)}`,
    { method: "DELETE" },
  );
}

export function getEmployeeDocumentDownload(
  employeeId: string,
  documentId: string,
) {
  return request<{ url: string; expiresInSeconds: number }>(
    `/employees/${encodeURIComponent(employeeId)}/documents/${encodeURIComponent(documentId)}/download`,
  );
}

export function listEmployeeDrafts() {
  return request<{ drafts: EmployeeDraftRecord[] }>("/employees/drafts");
}

export function saveEmployeeDraft(draft: EmployeeDraft) {
  return request<{ draft: EmployeeDraftRecord }>(
    `/employees/drafts/${encodeURIComponent(draft.id)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        employee: draft.employee,
        currentStep: draft.currentStep,
      }),
    },
  );
}

export function deleteEmployeeDraft(id: string) {
  return request<{ removed: boolean }>(
    `/employees/drafts/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function importLocalEmployees(
  employees: Array<{ migrationKey: string; employee: Record<string, unknown> }>,
) {
  return request<{
    imported: number;
    alreadyImported: number;
    failed: number;
    results: Array<{
      index: number;
      migrationKey?: string;
      status: string;
      error?: string;
      employeeId?: string;
    }>;
  }>("/employees/import", {
    method: "POST",
    body: JSON.stringify({ employees }),
  });
}

export async function listAttendance(month: string, employeeId?: string) {
  const search = new URLSearchParams({ month });
  if (employeeId) search.set("employeeId", employeeId);
  const result = await request<{ records: AttendanceRecord[] }>(
    `/attendance?${search.toString()}`,
  );
  return {
    records: result.records.map((record) => ({
      ...record,
      id: String(record.id),
      employeeId: String(record.employeeId),
      status: record.status as AttendanceStatus,
      updatedAt: String(record.updatedAt),
    })),
  };
}

export function saveDailyAttendance(
  workDate: string,
  entries: Array<
    Pick<
      AttendanceRecord,
      "employeeId" | "status" | "halfDay" | "late" | "note"
    >
  >,
) {
  return request<{ records: AttendanceRecord[] }>(
    `/attendance/daily/${encodeURIComponent(workDate)}`,
    {
      method: "PUT",
      body: JSON.stringify({ entries }),
    },
  );
}

export type LeavePolicy = {
  workingDays: number[];
  holidays: string[];
  leaveYearStart: string;
  entitlements: Partial<Record<LeaveType, number>>;
  carryoverEnabled: boolean;
  carryoverLimit: number;
  reminderThresholds: {
    pendingApprovalBusinessDays: number;
    beforeStartDays: number[];
    onStartDate: boolean;
    returnFollowUp: boolean;
  };
};

export type LeaveRoutingEmployee = {
  id: string;
  name: string;
  number: string;
  department: string;
  role: string;
  userId: string | null;
  supervisorUserId: string | null;
};

export type LeaveRoutingUser = {
  id: string;
  name: string;
  email: string;
  roles: UserRole[];
};

export type LeaveRequestInput = {
  employeeId?: string;
  leaveType: LeaveType;
  otherLeaveType?: string;
  reason: string;
  startDate: string;
  endDate: string;
  handoverEmployeeId: string;
  handoverContact?: string;
};

export type LegacyLeaveArchiveRecord = {
  id: string;
  reference: string;
  employeeNumber: string;
  employeeName: string;
  department: string;
  role: string;
  leaveType: LeaveType;
  otherLeaveType: string;
  reason: string;
  startDate: string;
  endDate: string;
  requestedDays: number;
  handoverName: string;
  handoverContact: string;
  originalStatus: "Pending" | "Approved" | "Rejected" | "Cancelled" | "Unknown";
  createdAt: string;
};

export type LegacyLeaveImportPreview = {
  records: Array<{
    index: number;
    reference: string;
    employeeName?: string;
    originalStatus?: LegacyLeaveArchiveRecord["originalStatus"];
    employeeMatched: boolean;
    importable: boolean;
    duplicate: boolean;
    reason: string;
  }>;
  importableCount: number;
  duplicateCount: number;
};

function legacyLeaveImportPayload(leaves: LeaveRequest[]) {
  return leaves.map((leave) => ({
    id: leave.id,
    reference: leave.reference,
    employeeNumber: leave.employeeNumber,
    employeeName: leave.employeeName,
    department: leave.department,
    role: leave.role,
    leaveType: leave.leaveType,
    otherLeaveType: leave.otherLeaveType,
    reason: leave.reason,
    startDate: leave.startDate,
    endDate: leave.endDate,
    handoverName: leave.handoverName,
    handoverContact: leave.handoverContact,
    status: leave.status,
    requestedAt: leave.requestedAt,
  }));
}

export function listLegacyLeaveArchive() {
  return request<{ records: LegacyLeaveArchiveRecord[] }>(
    "/leave/legacy-archive",
  );
}

export function previewLegacyLeaveRequests(leaves: LeaveRequest[]) {
  return request<LegacyLeaveImportPreview>("/leave/legacy-import/preview", {
    method: "POST",
    body: JSON.stringify({ leaves: legacyLeaveImportPayload(leaves) }),
  });
}

export function importLegacyLeaveRequests(leaves: LeaveRequest[]) {
  return request<{
    imported: LegacyLeaveArchiveRecord[];
    skipped: Array<{ index: number; reference: string; reason: string }>;
  }>("/leave/legacy-import", {
    method: "POST",
    body: JSON.stringify({ leaves: legacyLeaveImportPayload(leaves) }),
  });
}

function normalizeLeaveRequest(request: LeaveRequest): LeaveRequest {
  const raw = request as LeaveRequest & Record<string, unknown>;
  const decisions = (raw.decisions ?? []).map((entry) => {
    const decision = entry as LeaveRequest["decisions"][number] & {
      actorId?: string;
      actorName?: string;
      _id?: string;
      id?: string;
    };
    return {
      ...decision,
      id: String(decision.id || decision._id || ""),
      actor: decision.actorName || decision.actor || "Administrator",
      at:
        typeof decision.at === "string"
          ? decision.at
          : new Date(String(decision.at)).toISOString(),
    };
  });
  const employee =
    raw.employeeId && typeof raw.employeeId === "object"
      ? (raw.employeeId as Employee & { _id?: string; phone?: string })
      : undefined;
  const referenceId = (value: unknown) =>
    value && typeof value === "object"
      ? String(
          (value as { id?: string; _id?: string }).id ||
            (value as { _id?: string })._id ||
            "",
        )
      : String(value || "");
  return {
    ...request,
    id: String(raw.id || raw._id || ""),
    employeeId: String(
      employee?.id || employee?._id || referenceId(raw.employeeId),
    ),
    employeeName: String(
      raw.employeeName || employeeDisplayName(employee ?? {}),
    ),
    employeeNumber: String(raw.employeeNumber || employee?.number || ""),
    department: String(raw.department || employee?.department || ""),
    role: String(raw.role || employee?.role || ""),
    employeeContact: String(raw.employeeContact || employee?.phone || ""),
    handoverEmployeeId: String(raw.handoverEmployeeId || ""),
    handoverName: String(raw.handoverName || ""),
    handoverContact: String(raw.handoverContact || ""),
    requestedAt: String(raw.requestedAt || raw.createdAt || ""),
    updatedAt: String(raw.updatedAt || raw.createdAt || ""),
    requesterUserId: referenceId(raw.requesterUserId),
    approverUserId: referenceId(raw.approverUserId),
    decisions,
    amendments: (raw.amendments ?? []).map((item) => {
      const amendment = item as NonNullable<
        LeaveRequest["amendments"]
      >[number] & { _id?: string; id?: string };
      return { ...amendment, id: String(amendment.id || amendment._id || "") };
    }),
  };
}

export function getApprovalInbox() {
  return request<ApprovalInboxResponse>("/approvals");
}

export type LeaveRequestListFilters = {
  status?: LeaveRequest["status"];
  from?: string;
  to?: string;
};

export async function listLeaveRequests(
  filters: LeaveRequestListFilters = {},
  cursor?: string,
) {
  const params = new URLSearchParams({ limit: "100" });
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (cursor) params.set("cursor", cursor);
  const result = await request<{
    requests: LeaveRequest[];
    nextCursor: string | null;
  }>(`/leave?${params}`);
  return {
    requests: result.requests.map(normalizeLeaveRequest),
    nextCursor: result.nextCursor,
  };
}

export async function createLeaveRequest(input: LeaveRequestInput) {
  const result = await request<{ request: LeaveRequest }>("/leave", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return normalizeLeaveRequest(result.request);
}

export async function decideLeaveRequest(
  id: string,
  input: { decision: "Approved" | "Rejected"; note?: string },
) {
  const result = await request<{ request: LeaveRequest }>(
    `/leave/${encodeURIComponent(id)}/decision`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return normalizeLeaveRequest(result.request);
}

export async function cancelLeaveRequest(id: string, note: string) {
  const result = await request<{ request: LeaveRequest }>(
    `/leave/${encodeURIComponent(id)}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({ note }),
    },
  );
  return normalizeLeaveRequest(result.request);
}

export async function createLeaveAmendment(
  id: string,
  input: { startDate: string; endDate: string; reason: string },
) {
  const result = await request<{ request: LeaveRequest }>(
    `/leave/${encodeURIComponent(id)}/amendments`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return normalizeLeaveRequest(result.request);
}

export async function decideLeaveAmendment(
  id: string,
  amendmentId: string,
  input: { decision: "Approved" | "Rejected"; note?: string },
) {
  const result = await request<{ request: LeaveRequest }>(
    `/leave/${encodeURIComponent(id)}/amendments/${encodeURIComponent(amendmentId)}/decision`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return normalizeLeaveRequest(result.request);
}

export async function confirmLeaveReturn(id: string, actualDate: string) {
  const result = await request<{ request: LeaveRequest }>(
    `/leave/${encodeURIComponent(id)}/return-confirmation`,
    {
      method: "POST",
      body: JSON.stringify({ actualDate }),
    },
  );
  return normalizeLeaveRequest(result.request);
}

export async function getLeavePolicy() {
  return request<{ policy: LeavePolicy }>("/leave/policy");
}

export async function updateLeavePolicy(policy: Partial<LeavePolicy>) {
  return request<{ policy: LeavePolicy }>("/leave/policy", {
    method: "PUT",
    body: JSON.stringify(policy),
  });
}

export function listLeavePeople() {
  return request<{
    employees: LeaveRoutingEmployee[];
    users: LeaveRoutingUser[];
  }>("/leave/people");
}

export function updateLeaveRouting(
  employeeId: string,
  input: { userId?: string | null; supervisorUserId?: string | null },
) {
  return request<{
    employee: Pick<LeaveRoutingEmployee, "id" | "userId" | "supervisorUserId">;
  }>(`/leave/people/${encodeURIComponent(employeeId)}/routing`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export async function listLeaveBalances() {
  return request<{
    balances: Array<{
      employeeId: string;
      employeeName: string;
      employeeNumber: string;
      department: string;
      leaveYear: { start: string; end: string };
      byType: Record<
        LeaveType,
        {
          configured: boolean;
          entitlement: number | null;
          carryover: number;
          used: number;
          pending: number;
          available: number | null;
        }
      >;
    }>;
  }>("/leave/balances");
}

export async function listLeaveReminderCandidates() {
  return request<{
    candidates: Array<{
      key: string;
      type: string;
      dueDate: string;
      requestId: string;
      recipientUserId: string;
    }>;
  }>("/leave/reminder-candidates");
}

export type DisciplinaryLetterType =
  | "Written warning"
  | "Suspension"
  | "Termination";
export type DisciplinaryCaseStatus =
  | "Draft"
  | "Under investigation"
  | "Awaiting employee response"
  | "Pending Human Resource approval"
  | "Pending General Manager approval"
  | "Pending Super Admin approval"
  | "Changes requested"
  | "Approved"
  | "Issued"
  | "Closed"
  | "Rescinded";

export type DisciplinaryApproverStage =
  | "Human Resource"
  | "General Manager"
  | "Super Admin";
export type DisciplinaryApproverAssignments = {
  humanResource: string;
  generalManager: string;
  superAdmin: string;
};

export type DisciplinaryCase = {
  id: string;
  reference: string;
  employeeId: string;
  employeeName: string;
  employeeNumber: string;
  department: string;
  role: string;
  type: DisciplinaryLetterType;
  status: DisciplinaryCaseStatus;
  incidentDate: string;
  allegation: string;
  reason?: string;
  expectations?: string;
  reviewDate?: string;
  suspensionStartDate?: string;
  suspensionEndDate?: string;
  returnDate?: string;
  suspensionPayStatus?: "Paid" | "Unpaid" | "Not specified";
  conditions?: string;
  effectiveDate?: string;
  noticeDetails?: string;
  handoverDetails?: string;
  signatory?: string;
  responseRequired: boolean;
  responseDueDate?: string;
  responseNotice?: string;
  response?: {
    text: string;
    submittedAt: string;
    submittedBy: string;
    source: "Employee portal" | "In person" | "Written externally";
  };
  responseHistory?: Array<{
    text: string;
    submittedAt: string;
    submittedBy: string;
    source: "Employee portal" | "In person" | "Written externally";
  }>;
  noResponseRecordedAt?: string;
  noResponseNote?: string;
  assignedApprovers?: DisciplinaryApproverAssignments;
  approvals?: Array<{
    id: string;
    round: number;
    stage: DisciplinaryApproverStage;
    decision: "Approved" | "Rejected";
    actorId: string;
    actorName: string;
    note: string;
    decidedAt: string;
  }>;
  approvalRound?: number;
  evidence?: Array<{
    id: string;
    name: string;
    mediaType: string;
    sizeBytes: number;
    uploadedBy: string;
    uploadedAt: string;
  }>;
  acknowledgements?: Array<{
    id: string;
    status: "Received" | "Declined" | "Disputed";
    note: string;
    actorId: string;
    recordedAt: string;
  }>;
  appeals?: Array<{
    id: string;
    text: string;
    submittedAt: string;
    resolution?: "Upheld" | "Varied" | "Overturned";
    resolutionNote?: string;
  }>;
  issuedAt?: string;
  issuedLetterVersion?: number;
  letterVersion?: number;
  rescindReason?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type DisciplinaryCaseInput = {
  employeeId: string;
  type: DisciplinaryLetterType;
  incidentDate: string;
  allegation: string;
  reason: string;
  expectations?: string;
  reviewDate?: string;
  suspensionStartDate?: string;
  suspensionEndDate?: string;
  returnDate?: string;
  suspensionPayStatus?: "Paid" | "Unpaid" | "Not specified";
  conditions?: string;
  effectiveDate?: string;
  noticeDetails?: string;
  handoverDetails?: string;
  signatory: string;
  responseRequired?: boolean;
  responseDueDate?: string;
  assignedApprovers: DisciplinaryApproverAssignments;
};

export type DisciplinaryPolicy = {
  responseRules: Record<
    DisciplinaryLetterType,
    { required: boolean; responseWindowDays: number }
  >;
};

export type DisciplinaryIndicator = {
  type: DisciplinaryLetterType;
  label: string;
  icon: "flag-outline" | "flag-filled" | "user-x";
  reference: string;
};

export async function listDisciplinaryCases() {
  return request<{ cases: DisciplinaryCase[] }>("/disciplinary-cases");
}

export async function listMyDisciplinaryCases() {
  return request<{ cases: DisciplinaryCase[] }>("/disciplinary-cases/my-cases");
}

export async function getDisciplinaryCase(id: string) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}`,
  );
}

export async function getDisciplinaryApproverCandidates() {
  return request<{
    candidates: Record<
      DisciplinaryApproverStage,
      Array<{ id: string; name: string; role: DisciplinaryApproverStage }>
    >;
  }>("/disciplinary-cases/approvers");
}

export async function getDisciplinaryPolicy() {
  return request<{ policy: DisciplinaryPolicy }>("/disciplinary-cases/policy");
}

export async function updateDisciplinaryPolicy(policy: DisciplinaryPolicy) {
  return request<{ policy: DisciplinaryPolicy }>("/disciplinary-cases/policy", {
    method: "PUT",
    body: JSON.stringify(policy),
  });
}

export async function listDisciplinaryIndicators() {
  return request<{ indicators: Record<string, DisciplinaryIndicator[]> }>(
    "/disciplinary-cases/employee-indicators",
  );
}

export async function createDisciplinaryCase(input: DisciplinaryCaseInput) {
  return request<{ case: DisciplinaryCase }>("/disciplinary-cases", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateDisciplinaryCase(
  id: string,
  input: Partial<DisciplinaryCaseInput>,
) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export async function requestDisciplinaryResponse(
  id: string,
  responseNotice: string,
  responseDueDate: string,
) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/response-request`,
    {
      method: "POST",
      body: JSON.stringify({ responseNotice, responseDueDate }),
    },
  );
}

export async function submitDisciplinaryEmployeeResponse(
  id: string,
  text: string,
) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/my-cases/${encodeURIComponent(id)}/responses`,
    {
      method: "POST",
      body: JSON.stringify({ text }),
    },
  );
}

export async function recordDisciplinaryOfflineResponse(
  id: string,
  text: string,
  source: "In person" | "Written externally",
) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/response-record`,
    {
      method: "POST",
      body: JSON.stringify({ text, source }),
    },
  );
}

export async function recordDisciplinaryNoResponse(id: string, note: string) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/no-response`,
    {
      method: "POST",
      body: JSON.stringify({ note }),
    },
  );
}

export async function submitDisciplinaryCaseForApproval(id: string) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/submit`,
    { method: "POST" },
  );
}

export async function decideDisciplinaryApproval(
  id: string,
  decision: "Approved" | "Rejected",
  note = "",
) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/approvals`,
    {
      method: "POST",
      body: JSON.stringify({ decision, note }),
    },
  );
}

export async function issueDisciplinaryCase(id: string) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/issue`,
    { method: "POST" },
  );
}

export async function acknowledgeDisciplinaryLetter(
  id: string,
  status: "Received" | "Declined" | "Disputed",
  note = "",
) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/my-cases/${encodeURIComponent(id)}/acknowledgements`,
    {
      method: "POST",
      body: JSON.stringify({ status, note }),
    },
  );
}

export async function submitDisciplinaryAppeal(id: string, text: string) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/my-cases/${encodeURIComponent(id)}/appeals`,
    {
      method: "POST",
      body: JSON.stringify({ text }),
    },
  );
}

export async function resolveDisciplinaryAppeal(
  id: string,
  appealId: string,
  resolution: "Upheld" | "Varied" | "Overturned",
  note: string,
) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/appeals/${encodeURIComponent(appealId)}/resolution`,
    {
      method: "POST",
      body: JSON.stringify({ resolution, note }),
    },
  );
}

export async function rescindDisciplinaryCase(id: string, reason: string) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/rescind`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
}

export async function uploadDisciplinaryEvidence(id: string, file: File) {
  const upload = await requestSignedCloudinaryUpload(file, {
    folder: "anli/disciplinary/evidence",
    resourceType: file.type === "application/pdf" ? "raw" : "image",
    type: file.type === "application/pdf" ? "authenticated" : "upload",
    maxBytes: 5 * 1024 * 1024,
    allowedFormats: ["pdf", "jpg", "jpeg", "png", "webp"],
  });

  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/evidence`,
    {
      method: "POST",
      body: JSON.stringify({
        url: upload.url,
        publicId: upload.publicId,
        resourceType: upload.resourceType,
        fileName: file.name,
      }),
    },
  );
}

export async function removeDisciplinaryEvidence(
  id: string,
  evidenceId: string,
) {
  return request<{ case: DisciplinaryCase }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/evidence/${encodeURIComponent(evidenceId)}`,
    {
      method: "DELETE",
    },
  );
}

export async function getDisciplinaryEvidenceDownload(
  id: string,
  evidenceId: string,
) {
  return request<{ url: string; expiresInSeconds: number }>(
    `/disciplinary-cases/${encodeURIComponent(id)}/evidence/${encodeURIComponent(evidenceId)}/download`,
  );
}

function normalizeSalaryAdvance(advance: SalaryAdvance): SalaryAdvance {
  const raw = advance as SalaryAdvance & Record<string, unknown>;
  const hr = raw.hrDecision as
    | (SalaryAdvance["hrDecision"] & { _id?: string })
    | undefined;
  const gm = raw.gmDecision as
    | (SalaryAdvance["gmDecision"] & { _id?: string })
    | undefined;
  return {
    ...advance,
    id: String(raw.id || raw._id || ""),
    employeeId: raw.employeeId ? String(raw.employeeId) : "",
    requestedAt:
      typeof raw.requestedAt === "string"
        ? raw.requestedAt
        : new Date(String(raw.requestedAt)).toISOString(),
    dateTaken: String(raw.dateTaken).slice(0, 10),
    dateApproved:
      typeof raw.dateApproved === "string"
        ? raw.dateApproved.slice(0, 10)
        : undefined,
    createdAt:
      typeof raw.createdAt === "string"
        ? raw.createdAt
        : new Date(String(raw.createdAt)).toISOString(),
    updatedAt:
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : new Date(String(raw.updatedAt)).toISOString(),
    legacyUnverified: Boolean(raw.legacyUnverified),
    legacyStatus:
      typeof raw.legacyStatus === "string" ? raw.legacyStatus : undefined,
    legacyReference:
      typeof raw.legacyReference === "string" ? raw.legacyReference : undefined,
    hrDecision: hr
      ? {
          ...hr,
          actorId: String(hr.actorId),
          decidedAt: new Date(hr.decidedAt).toISOString(),
        }
      : undefined,
    gmDecision: gm
      ? {
          ...gm,
          actorId: String(gm.actorId),
          decidedAt: new Date(gm.decidedAt).toISOString(),
        }
      : undefined,
    decisionAt: gm?.decidedAt || hr?.decidedAt,
    decisionBy: gm?.actorName || hr?.actorName,
    attachments: (raw.attachments || []).map((attachment) => {
      const item = attachment as (typeof advance.attachments)[number] & {
        _id?: string;
        uploadedBy?: string;
      };
      return {
        ...item,
        id: String(item.id || item._id || ""),
        url: String(item.url || ""),
        dataUrl: undefined,
      };
    }),
    schedule: (raw.schedule || []).map((entry) => {
      const item = entry as SalaryAdvance["schedule"][number] & {
        _id?: string;
      };
      return {
        ...item,
        id: String(item.id || item._id || ""),
        dueDate: String(item.dueDate).slice(0, 10),
      };
    }),
    repayments: (raw.repayments || []).map((repayment) => {
      const item = repayment as SalaryAdvance["repayments"][number] & {
        _id?: string;
      };
      return {
        ...item,
        id: String(item.id || item._id || ""),
        date: String(item.date).slice(0, 10),
        recordedAt:
          typeof item.recordedAt === "string"
            ? item.recordedAt
            : new Date(String(item.recordedAt)).toISOString(),
        scheduleEntryIds: item.scheduleEntryIds?.map(String),
      };
    }),
    activity: (raw.activity || []).map((entry) => {
      const item = entry as SalaryAdvance["activity"][number] & {
        _id?: string;
        actorName?: string;
        actorId?: string;
      };
      return {
        ...item,
        id: String(item.id || item._id || ""),
        actor: item.actorName || "System",
        at:
          typeof item.at === "string"
            ? item.at
            : new Date(String(item.at)).toISOString(),
      };
    }),
  };
}

export type SalaryAdvanceRequestInput = {
  employeeId: string;
  requestedAmount: number;
  reason: string;
  dateTaken: string;
  proposedFrequency: AdvanceRepaymentFrequency;
  proposedInstallmentAmount: number;
};

export type SalaryAdvanceDecisionInput = {
  decision: "Approved" | "Rejected";
  note: string;
  amount?: number;
  frequency?: AdvanceRepaymentFrequency;
  installmentAmount?: number;
};

export type LegacySalaryAdvanceImportRecord = Pick<
  SalaryAdvance,
  | "id"
  | "reference"
  | "employeeId"
  | "employeeNumber"
  | "employeeName"
  | "department"
  | "role"
  | "category"
  | "paymentFrequency"
  | "requestedAmount"
  | "reason"
  | "dateTaken"
  | "requestedAt"
  | "proposedFrequency"
  | "proposedInstallmentAmount"
  | "status"
  | "approvedAmount"
  | "approvedFrequency"
  | "approvedInstallmentAmount"
  | "dateApproved"
  | "disbursement"
  | "schedule"
  | "repayments"
>;

export type LegacySalaryAdvanceImportPreview = {
  records: Array<{
    index: number;
    reference: string;
    employeeName?: string;
    employeeMatched: boolean;
    importable: boolean;
    duplicate: boolean;
    reason: string;
  }>;
  importableCount: number;
  duplicateCount: number;
};

export function previewLegacySalaryAdvances(
  advances: LegacySalaryAdvanceImportRecord[],
) {
  return request<LegacySalaryAdvanceImportPreview>(
    "/salary-advances/legacy-import/preview",
    {
      method: "POST",
      body: JSON.stringify({ advances }),
    },
  );
}

export function importLegacySalaryAdvances(
  advances: LegacySalaryAdvanceImportRecord[],
) {
  return request<{
    imported: SalaryAdvance[];
    skipped: Array<{ index: number; reference: string; reason: string }>;
  }>("/salary-advances/legacy-import", {
    method: "POST",
    body: JSON.stringify({ advances }),
  });
}

export async function listSalaryAdvances(
  filters: { employeeId?: string; status?: string } = {},
) {
  const search = new URLSearchParams();
  if (filters.employeeId) search.set("employeeId", filters.employeeId);
  if (filters.status) search.set("status", filters.status);
  const suffix = search.size ? `?${search.toString()}` : "";
  const result = await request<{ advances: SalaryAdvance[] }>(
    `/salary-advances${suffix}`,
  );
  return { advances: result.advances.map(normalizeSalaryAdvance) };
}

export async function createSalaryAdvance(input: SalaryAdvanceRequestInput) {
  const result = await request<{ advance: SalaryAdvance }>("/salary-advances", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return normalizeSalaryAdvance(result.advance);
}

export async function decideSalaryAdvanceHr(
  id: string,
  input: SalaryAdvanceDecisionInput,
) {
  const result = await request<{ advance: SalaryAdvance }>(
    `/salary-advances/${encodeURIComponent(id)}/hr-decision`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return normalizeSalaryAdvance(result.advance);
}

export async function decideSalaryAdvanceGeneralManager(
  id: string,
  input: SalaryAdvanceDecisionInput,
) {
  const result = await request<{ advance: SalaryAdvance }>(
    `/salary-advances/${encodeURIComponent(id)}/gm-decision`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return normalizeSalaryAdvance(result.advance);
}

export async function recordSalaryAdvanceDisbursement(
  id: string,
  input: {
    amount: number;
    date: string;
    method: Exclude<AdvanceRepaymentMethod, "Payroll">;
    reference?: string;
  },
) {
  const result = await request<{ advance: SalaryAdvance }>(
    `/salary-advances/${encodeURIComponent(id)}/disbursement`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return normalizeSalaryAdvance(result.advance);
}

export async function recordSalaryAdvanceRepayment(
  id: string,
  input: {
    amount: number;
    date: string;
    method: Exclude<AdvanceRepaymentMethod, "Payroll">;
    reference?: string;
    note?: string;
  },
) {
  const result = await request<{ advance: SalaryAdvance }>(
    `/salary-advances/${encodeURIComponent(id)}/repayments`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return normalizeSalaryAdvance(result.advance);
}

export async function uploadSalaryAdvanceAttachment(id: string, file: File) {
  const upload = await requestSignedCloudinaryUpload(file, {
    folder: "anli/salary-advances",
    resourceType: file.type === "application/pdf" ? "raw" : "image",
    type: file.type === "application/pdf" ? "authenticated" : "upload",
    maxBytes: 5 * 1024 * 1024,
    allowedFormats: ["pdf", "jpg", "jpeg", "png", "webp"],
  });

  return request<{ attachment: SalaryAdvance["attachments"][number] }>(
    `/salary-advances/${encodeURIComponent(id)}/attachments`,
    {
      method: "POST",
      body: JSON.stringify({
        url: upload.url,
        publicId: upload.publicId,
        resourceType: upload.resourceType,
        fileName: file.name,
      }),
    },
  );
}

export function removeSalaryAdvanceAttachment(
  id: string,
  attachmentId: string,
) {
  return request<{ removed: boolean }>(
    `/salary-advances/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
    { method: "DELETE" },
  );
}

export function getSalaryAdvanceAttachmentDownload(
  id: string,
  attachmentId: string,
) {
  return request<{ url: string; expiresInSeconds: number }>(
    `/salary-advances/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}/download`,
  );
}

export function recordPayrollSalaryAdvanceRepayments(input: {
  payrollRunId: string;
  payslipId: string;
  employeeId: string;
  periodEnd: string;
}) {
  return request<{
    repayments: Array<{
      advanceId: string;
      advanceReference: string;
      amount: number;
      date: string;
      method: "Payroll";
      id: string;
      idempotent: boolean;
    }>;
    idempotent: boolean;
  }>("/salary-advances/payroll-repayments", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type PayrollRunFilters = {
  runType?: PayrollRunType;
  status?: PayrollRun["status"];
  periodStart?: string;
  periodEnd?: string;
  limit?: number;
  search?: string;
};

export function getPayrollPolicy() {
  return request<{ policy: PayrollPolicy }>("/payroll/policy");
}

export function updatePayrollPolicy(
  policy: Omit<PayrollPolicy, "updatedAt" | "updatedByName">,
) {
  return request<{ policy: PayrollPolicy }>("/payroll/policy", {
    method: "PUT",
    body: JSON.stringify(policy),
  });
}

export async function listPayrollRuns(
  filters: PayrollRunFilters = {},
  cursor?: string,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ limit: 100, ...filters })) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  if (cursor) params.set("cursor", cursor);
  return request<{ runs: PayrollRunSummary[]; nextCursor: string | null }>(
    `/payroll/runs?${params}`,
  );
}

export async function listExpenses(filters: ExpenseFilters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ limit: 100, ...filters })) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return request<{ expenses: ExpenseRecord[]; nextCursor: string | null }>(
    `/expenses?${params}`,
  );
}

export function getExpense(id: string) {
  return request<{ expense: ManualExpense; events: ExpenseEvent[] }>(
    `/expenses/${encodeURIComponent(id)}`,
  );
}

export function createExpense(input: CreateExpenseInput) {
  return request<{ expense: ManualExpense }>("/expenses", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function decideExpense(
  id: string,
  input: { decision: "Approved" | "Rejected"; note: string },
) {
  return request<{ expense: ManualExpense }>(
    `/expenses/${encodeURIComponent(id)}/decision`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function recordExpensePayment(
  id: string,
  input: {
    amount: number;
    date: string;
    method: "Cash" | "Bank transfer" | "Mobile Money" | "Cheque";
    reference: string;
    note: string;
  },
) {
  return request<{ expense: ManualExpense }>(
    `/expenses/${encodeURIComponent(id)}/payments`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function uploadExpenseAttachment(id: string, receipt: File) {
  const upload = await requestSignedCloudinaryUpload(receipt, {
    folder: "anli/expenses",
    resourceType: receipt.type === "application/pdf" ? "raw" : "image",
    type: receipt.type === "application/pdf" ? "authenticated" : "upload",
    maxBytes: 5 * 1024 * 1024,
    allowedFormats: ["pdf", "jpg", "jpeg", "png", "webp"],
  });

  return request<{ expense: ManualExpense }>(
    `/expenses/${encodeURIComponent(id)}/attachments`,
    {
      method: "POST",
      body: JSON.stringify({
        url: upload.url,
        publicId: upload.publicId,
        resourceType: upload.resourceType,
        fileName: receipt.name,
      }),
    },
  );
}

export function removeExpenseAttachment(id: string, attachmentId: string) {
  return request<{ expense: ManualExpense }>(
    `/expenses/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
    { method: "DELETE" },
  );
}

export function getExpenseAttachmentDownload(id: string, attachmentId: string) {
  return request<{ url: string; expiresInSeconds: number }>(
    `/expenses/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}/download`,
  );
}

export function importLegacyExpenses(expenses: unknown[]) {
  return request<{
    imported: ManualExpense[];
    duplicates: number;
    rejected: Array<{ index: number; reason: string }>;
  }>("/expenses/legacy-import", {
    method: "POST",
    body: JSON.stringify({ expenses }),
  });
}

export function getPayrollRun(id: string) {
  return request<{ run: PayrollRunSummary }>(
    `/payroll/runs/${encodeURIComponent(id)}`,
  );
}

export function listPayrollRunPayslips(id: string, cursor?: string) {
  const params = new URLSearchParams({ limit: "100" });
  if (cursor) params.set("cursor", cursor);
  return request<{
    payslips: PayrollRun["payslips"];
    nextCursor: string | null;
  }>(`/payroll/runs/${encodeURIComponent(id)}/payslips?${params}`);
}

export async function listAllPayrollRunPayslips(id: string) {
  const payslips: PayrollRun["payslips"] = [];
  const visited = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await listPayrollRunPayslips(id, cursor);
    payslips.push(...page.payslips);
    cursor = page.nextCursor || undefined;
    if (cursor && visited.has(cursor))
      throw new Error(
        "The payroll payslip list returned a repeated pagination cursor.",
      );
    if (cursor) visited.add(cursor);
    if (cursor && !page.payslips.length)
      throw new Error(
        "The payroll payslip list returned inconsistent pagination metadata.",
      );
  } while (cursor);
  return payslips;
}

export function createPayrollRun(input: {
  runType: PayrollRunType;
  periodStart: string;
  periodEnd: string;
}) {
  return request<{ run: PayrollRun }>("/payroll/runs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function recalculatePayrollRun(id: string) {
  return request<{ run: PayrollRun }>(
    `/payroll/runs/${encodeURIComponent(id)}/recalculate`,
    { method: "POST", body: "{}" },
  );
}

export function submitPayrollRun(id: string) {
  return request<{ run: PayrollRun }>(
    `/payroll/runs/${encodeURIComponent(id)}/submit`,
    { method: "POST", body: "{}" },
  );
}

export function decidePayrollRun(
  id: string,
  input: { decision: "Approved" | "Returned"; note: string },
) {
  return request<{ run: PayrollRun }>(
    `/payroll/runs/${encodeURIComponent(id)}/decision`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function recordPayrollCashPayment(
  id: string,
  input: { date: string; reference: string; note: string },
) {
  return request<{ run: PayrollRun }>(
    `/payroll/runs/${encodeURIComponent(id)}/payment`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function closePayrollAttendancePeriod(input: {
  periodStart: string;
  periodEnd: string;
  confirmedComplete: true;
}) {
  return request<{
    period: {
      periodStart: string;
      periodEnd: string;
      status: "Closed";
      closedAt: string;
      closedByName: string;
    };
  }>("/payroll/attendance-periods", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getPayrollAttendancePeriod(
  periodStart: string,
  periodEnd: string,
) {
  return request<{
    period: {
      periodStart: string;
      periodEnd: string;
      status: "Closed" | "Reopened";
      closedAt: string;
      closedByName: string;
      reopenReason: string;
    } | null;
  }>(
    `/payroll/attendance-periods/${encodeURIComponent(periodStart)}/${encodeURIComponent(periodEnd)}`,
  );
}

export function reopenPayrollAttendancePeriod(
  periodStart: string,
  periodEnd: string,
  reason: string,
) {
  return request<{
    period: {
      periodStart: string;
      periodEnd: string;
      status: "Reopened";
      reopenReason: string;
    };
  }>(
    `/payroll/attendance-periods/${encodeURIComponent(periodStart)}/${encodeURIComponent(periodEnd)}/reopen`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

export function listEmployeePayslips(employeeId: string) {
  return request<{
    payslips: Array<{
      run: PayrollRun;
      payslip: PayrollRun["payslips"][number];
    }>;
  }>(`/payroll/employees/${encodeURIComponent(employeeId)}/payslips`);
}

export function signIn(email: string, password: string) {
  return request<{ user: UserAccount; session: ActiveSession }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function getCurrentSession(): Promise<{
  user: UserAccount;
  session: ActiveSession;
} | null> {
  try {
    return await request<{ user: UserAccount; session: ActiveSession }>(
      "/auth/session",
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function getDashboardSummary(from: string, to: string) {
  const params = new URLSearchParams({ from, to });
  return request<DashboardSummary>(`/dashboard/summary?${params}`);
}

export function signOut() {
  return request<void>("/auth/logout", { method: "POST" });
}

export function changePassword(currentPassword: string, newPassword: string) {
  return request<{ user: UserAccount; session: ActiveSession }>(
    "/auth/change-password",
    {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    },
  );
}

export function reportSessionActivity() {
  return request<{ session: ActiveSession }>("/sessions/activity", {
    method: "POST",
  });
}

export function listActiveSessions(userId?: string) {
  const path = userId
    ? `/sessions/users/${encodeURIComponent(userId)}`
    : "/sessions";
  return request<{ sessions: ActiveSession[] }>(path);
}

export function revokeActiveSession(sessionId: string) {
  return request<void>(`/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
}

export function getSessionProtectionSettings() {
  return request<{ sessionProtection: SessionProtectionSettings }>(
    "/security-settings",
  );
}

export function updateSessionProtectionSettings(
  settings: SessionProtectionSettings,
) {
  return request<{ sessionProtection: SessionProtectionSettings }>(
    "/security-settings",
    {
      method: "PUT",
      body: JSON.stringify(settings),
    },
  );
}

export function getLoginProtectionSettings() {
  return request<{ loginProtection: LoginProtectionSettings }>(
    "/security-settings",
  );
}

export function updateLoginProtectionSettings(
  settings: LoginProtectionSettings,
) {
  return request<{ loginProtection: LoginProtectionSettings }>(
    "/security-settings/login-protection",
    {
      method: "PATCH",
      body: JSON.stringify(settings),
    },
  );
}


export function listAuditEvents(filters: AuditFilters = {}) {
  const { targetUserId, ...query } = filters;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") {
      params.set(key, Array.isArray(value) ? value.join(",") : String(value));
    }
  }
  const suffix = params.size ? `?${params.toString()}` : "";
  const path = targetUserId
    ? `/audit/users/${encodeURIComponent(targetUserId)}${suffix}`
    : `/audit${suffix}`;
  return request<{ events: AuditEvent[]; nextCursor: string | null }>(path);
}

export async function listAuditEventTypes() {
  return request<{
    eventTypes: string[];
    resourceTypes: string[];
    categories: string[];
  }>("/audit/event-types");
}

export async function listUsers() {
  const result = await request<{ users: ManagedUserAccount[] }>("/users");
  return result.users;
}

export function createUser(input: {
  name: string;
  email: string;
  password: string;
  roles: UserRole[];
}) {
  return request<{ user: UserAccount }>("/users", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateUser(
  id: string,
  input: { name: string; email: string; roles: UserRole[] },
) {
  return request<{ user: UserAccount }>(`/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function updateUserStatus(
  id: string,
  status: AccountStatus,
  suspensionReason?: string,
) {
  return request<{ user: UserAccount }>(
    `/users/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status, suspensionReason }),
    },
  );
}

export function unlockUserAccount(id: string, reason: string) {
  return request<{ user: ManagedUserAccount }>(
    `/users/${encodeURIComponent(id)}/unlock`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
}

export function resetUserPassword(id: string) {
  return request<{
    temporaryPassword: string;
    expiresAt: string;
    message: string;
  }>(`/users/${encodeURIComponent(id)}/reset-password`, { method: "POST" });
}

export type WebsiteConversationStatus =
  | "new"
  | "in_progress"
  | "awaiting_customer"
  | "quoted"
  | "converted_to_order"
  | "closed";
export type WebsiteInboxKey = "info" | "orders" | "sales";
export type WebsiteConversation = {
  id?: string;
  _id: string;
  reference: string;
  type: "contact" | "custom_order" | "sales";
  channel: "website_contact" | "website_custom_order" | "email";
  inboxKey: WebsiteInboxKey;
  status: WebsiteConversationStatus;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  subject: string;
  recipientAddress: string;
  customOrder: null | {
    orderType: string;
    requestedProducts: string;
    estimatedQuantity: number | null;
    preferredDate: string;
    fulfillment: string;
    requirements: string;
  };
  assignedTo: null | { _id?: string; id?: string; name: string; email: string };
  lastMessageAt: string;
  lastMessagePreview: string;
  unread: boolean;
  messages?: Array<{
    _id: string;
    direction: "inbound" | "outbound" | "internal";
    channel: "form" | "email";
    from: string;
    to: string;
    subject: string;
    text: string;
    providerEmailId?: string;
    providerThreadEmailId?: string;
    providerSentEmailId?: string;
    senderUserId?: string;
    deliveryStatus: "not_applicable" | "pending" | "sent" | "failed";
    deliveryError: string;
    sentAt?: string | null;
    createdAt: string;
    attachments?: Array<{
      providerAttachmentId: string;
      filename: string;
      mediaType: string;
      sizeBytes: number;
      status: "available" | "unsupported" | "too_large" | "failed";
    }>;
  }>;
};
export type NewsletterSubscriber = {
  id?: string;
  _id: string;
  email: string;
  status: "pending_verification" | "active" | "unsubscribed" | "suspended" | "suppressed";
  consent: {
    source: string;
    wordingVersion: string;
    consentedAt: string;
    verifiedAt: string | null;
  };
  providerSyncStatus: "pending" | "synced" | "failed" | "not_required";
  providerSyncError: string;
  lastCampaignAt: string | null;
  createdAt: string;
  suspendedAt: string | null;
};
export type NewsletterCampaignBlock =
  | { type: "heading" | "paragraph"; text: string }
  | { type: "button"; label: string; url: string }
  | { type: "image"; url: string; alt: string };
export type NewsletterCampaign = {
  id?: string;
  _id: string;
  name: string;
  subject: string;
  previewText: string;
  intro: string;
  blocks: NewsletterCampaignBlock[];
  status: "draft" | "sending" | "sent" | "failed";
  audienceCount: number;
  sentAt: string | null;
  failureReason: string;
  createdAt: string;
  updatedAt: string;
};
export type CommunicationsListFilters = {
  inbox?: WebsiteInboxKey | "all";
  page?: number;
  limit?: number;
  status?: string;
  type?: string;
  search?: string;
  unread?: boolean;
  assignedTo?: "me";
};

function communicationsQuery(filters: Record<string, string | number | boolean | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.size ? `?${params.toString()}` : "";
}

export function getWebsiteCommunicationSummary() {
  return request<{
    messages: {
      new: number;
      open: number;
      unread: number;
      inboxes: Partial<Record<WebsiteInboxKey, { total: number; unread: number }>>;
    };
  }>("/website-communications/summary");
}

export function listWebsiteConversations(filters: CommunicationsListFilters = {}) {
  const query = communicationsQuery({
    inbox: filters.inbox,
    page: filters.page,
    limit: filters.limit,
    status: filters.status,
    type: filters.type,
    search: filters.search,
    unread: filters.unread,
    assignedTo: filters.assignedTo,
  });
  return request<{
    items: WebsiteConversation[];
    page: number;
    limit: number;
    total: number;
  }>(`/website-communications/messages${query}`);
}

export async function getWebsiteCommunicationUnreadCount(
  inbox: WebsiteInboxKey | "all" = "all",
) {
  const { total } = await listWebsiteConversations({
    inbox,
    page: 1,
    limit: 1,
    unread: true,
  });
  return total;
}

export function syncResendInboxMessages(inbox: WebsiteInboxKey | "all" = "all") {
  return request<{
    sync: {
      inboxes: Array<{ inbox: WebsiteInboxKey; threads: number }>;
      threadCount: number;
      messageCount: number;
    };
  }>("/website-communications/messages/sync", {
    method: "POST",
    body: JSON.stringify({ inbox }),
  });
}

export function listMessageAssignees(inbox?: WebsiteInboxKey) {
  const query = communicationsQuery({ inbox });
  return request<{ items: Array<{ _id: string; name: string; email: string; roles: UserRole[] }> }>(
    `/website-communications/messages/assignees${query}`,
  );
}

export function getWebsiteConversation(id: string) {
  return request<{ conversation: WebsiteConversation }>(
    `/website-communications/messages/${encodeURIComponent(id)}`,
  );
}

export function updateWebsiteConversation(
  id: string,
  input: { status?: WebsiteConversationStatus; assignedTo?: string | null; unread?: boolean },
) {
  return request<{ conversation: WebsiteConversation }>(
    `/website-communications/messages/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export function addWebsiteConversationNote(id: string, text: string) {
  return request<{ conversation: WebsiteConversation }>(
    `/website-communications/messages/${encodeURIComponent(id)}/notes`,
    { method: "POST", body: JSON.stringify({ text }) },
  );
}

export function sendWebsiteConversationReply(id: string, text: string) {
  return request<{ conversation: WebsiteConversation }>(
    `/website-communications/messages/${encodeURIComponent(id)}/replies`,
    { method: "POST", body: JSON.stringify({ text }) },
  );
}

export function retryWebsiteConversationReply(id: string, messageId: string) {
  return request<{ conversation: WebsiteConversation }>(
    `/website-communications/messages/${encodeURIComponent(id)}/replies/${encodeURIComponent(messageId)}/retry`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function getWebsiteConversationAttachmentDownload(
  conversationId: string,
  messageId: string,
  attachmentId: string,
) {
  return request<{
    url: string;
    expiresInSeconds: number;
    attachmentStatus: "available";
  }>(
    `/website-communications/messages/${encodeURIComponent(conversationId)}/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}/download`,
  );
}

export function listNewsletterSubscribers(filters: CommunicationsListFilters = {}) {
  const query = communicationsQuery({
    page: filters.page,
    limit: filters.limit,
    status: filters.status,
    search: filters.search,
  });
  return request<{
    items: NewsletterSubscriber[];
    page: number;
    limit: number;
    total: number;
    eligibleCount: number;
  }>(`/website-communications/newsletter/subscribers${query}`);
}

export function updateNewsletterSubscriberStatus(
  id: string,
  status: "active" | "suspended" | "unsubscribed",
  reason?: string,
) {
  return request<{ subscriber: NewsletterSubscriber }>(
    `/website-communications/newsletter/subscribers/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify({ status, reason }) },
  );
}

export function deleteNewsletterSubscriber(id: string, confirmEmail: string) {
  return request<void>(
    `/website-communications/newsletter/subscribers/${encodeURIComponent(id)}`,
    { method: "DELETE", body: JSON.stringify({ confirmEmail }) },
  );
}

export function listNewsletterCampaigns() {
  return request<{ items: NewsletterCampaign[] }>("/website-communications/newsletter/campaigns");
}

export function createNewsletterCampaign(input: Omit<NewsletterCampaign, "id" | "_id" | "status" | "audienceCount" | "sentAt" | "failureReason" | "createdAt" | "updatedAt">) {
  return request<{ campaign: NewsletterCampaign }>(
    "/website-communications/newsletter/campaigns",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function updateNewsletterCampaign(
  id: string,
  input: Omit<NewsletterCampaign, "id" | "_id" | "status" | "audienceCount" | "sentAt" | "failureReason" | "createdAt" | "updatedAt">,
) {
  return request<{ campaign: NewsletterCampaign }>(
    `/website-communications/newsletter/campaigns/${encodeURIComponent(id)}`,
    { method: "PUT", body: JSON.stringify(input) },
  );
}

export function previewNewsletterCampaign(id: string) {
  return request<{ html: string; text: string }>(
    `/website-communications/newsletter/campaigns/${encodeURIComponent(id)}/preview`,
  );
}

export function sendNewsletterCampaignTest(id: string, email: string) {
  return request<{ sent: boolean; emailId: string }>(
    `/website-communications/newsletter/campaigns/${encodeURIComponent(id)}/test`,
    { method: "POST", body: JSON.stringify({ email }) },
  );
}

export function sendNewsletterCampaign(id: string) {
  return request<{ campaign: NewsletterCampaign }>(
    `/website-communications/newsletter/campaigns/${encodeURIComponent(id)}/send`,
    { method: "POST", body: JSON.stringify({}) },
  );
}
