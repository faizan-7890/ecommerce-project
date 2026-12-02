export type ValidationErrors = Record<string, string>;

export type ValidationResult<T> =
  | { valid: true; error: null; errors: ValidationErrors; data: T }
  | { valid: false; error: string; errors: ValidationErrors };

function buildResult<T>(errors: ValidationErrors, data: T): ValidationResult<T> {
  const keys = Object.keys(errors);
  if (keys.length > 0) {
    return {
      valid: false,
      error: errors[keys[0]],
      errors,
    };
  }
  return {
    valid: true,
    error: null,
    errors: {},
    data,
  };
}

function trimString(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function trimOptional(value: string | null | undefined): string | undefined {
  const trimmed = trimString(value);
  return trimmed ? trimmed : undefined;
}

function hasValue(value: number | string | null | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  return true;
}

function parseStrictNumber(value: number | string): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseStrictInteger(value: number | string): number | null {
  const parsed = parseStrictNumber(value);
  if (parsed === null || !Number.isInteger(parsed)) {
    return null;
  }
  return parsed;
}

// ─── Address Validation ──────────────────────────────────────────────────────

export interface AddressFormInput {
  fullName: string;
  phoneNumber: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  addressType?: string;
  isDefault?: boolean;
}

export interface ValidatedAddress {
  fullName: string;
  phoneNumber: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  addressType: 'shipping' | 'billing';
  isDefault: boolean;
}

const PHONE_ALLOWED_REGEX = /^[+\d\s()-]+$/;
const POSTAL_CODE_REGEX = /^[A-Za-z0-9 -]{3,20}$/;

export function validateAddressForm(input: AddressFormInput): ValidationResult<ValidatedAddress> {
  const errors: ValidationErrors = {};

  const fullName = trimString(input.fullName);
  const phoneNumber = trimString(input.phoneNumber);
  const addressLine1 = trimString(input.addressLine1);
  const addressLine2 = trimOptional(input.addressLine2) ?? null;
  const city = trimString(input.city);
  const state = trimString(input.state);
  const postalCode = trimString(input.postalCode);
  const country = trimString(input.country);
  const rawAddressType = input.addressType === undefined ? 'shipping' : trimString(input.addressType);

  if (!fullName) {
    errors.fullName = 'Full name is required';
  }

  if (!phoneNumber) {
    errors.phoneNumber = 'Phone number is required';
  } else {
    const digitCount = phoneNumber.replace(/\D/g, '').length;
    if (
      phoneNumber.length < 7 ||
      phoneNumber.length > 20 ||
      !PHONE_ALLOWED_REGEX.test(phoneNumber) ||
      digitCount < 7
    ) {
      errors.phoneNumber = 'Enter a valid phone number (7-20 characters, at least 7 digits)';
    }
  }

  if (!addressLine1) {
    errors.addressLine1 = 'Address line 1 is required';
  }

  if (!city) {
    errors.city = 'City is required';
  }

  if (!state) {
    errors.state = 'State is required';
  }

  if (!postalCode) {
    errors.postalCode = 'Postal code is required';
  } else if (!POSTAL_CODE_REGEX.test(postalCode) || !/[A-Za-z0-9]/.test(postalCode)) {
    errors.postalCode = 'Enter a valid postal code (3-20 letters, numbers, spaces, or hyphens)';
  }

  if (!country) {
    errors.country = 'Country is required';
  }

  if (rawAddressType !== 'shipping' && rawAddressType !== 'billing') {
    errors.addressType = "Address type must be 'shipping' or 'billing'";
  }

  return buildResult(errors, {
    fullName,
    phoneNumber,
    addressLine1,
    addressLine2,
    city,
    state,
    postalCode,
    country,
    addressType: rawAddressType === 'billing' ? 'billing' : 'shipping',
    isDefault: Boolean(input.isDefault),
  });
}

// ─── Coupon Validation ───────────────────────────────────────────────────────

export interface CouponFormInput {
  code: string;
  discountType: string;
  discountValue: number | string;
  minOrderAmount?: number | string | null;
  usageLimit?: number | string | null;
  expirationDate?: string | null;
}

export interface ValidatedCoupon {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  usageLimit?: number;
  expirationDate?: string;
}

export function validateCouponCode(code: string): ValidationResult<string> {
  const errors: ValidationErrors = {};
  const trimmed = trimString(code);

  if (!trimmed) {
    errors.code = 'Please enter a promo code';
  } else if (trimmed.length > 50) {
    errors.code = 'Promo code must be 50 characters or fewer';
  }

  return buildResult(errors, trimmed);
}

export function validateCouponForm(input: CouponFormInput): ValidationResult<ValidatedCoupon> {
  const errors: ValidationErrors = {};

  const code = trimString(input.code).toUpperCase();
  const discountType = trimString(input.discountType);
  const parsedDiscountValue = hasValue(input.discountValue)
    ? parseStrictNumber(input.discountValue)
    : null;
  const parsedMinOrderAmount = hasValue(input.minOrderAmount)
    ? parseStrictNumber(input.minOrderAmount as number | string)
    : 0;
  const parsedUsageLimit = hasValue(input.usageLimit)
    ? parseStrictInteger(input.usageLimit as number | string)
    : undefined;
  const expirationDate = trimOptional(input.expirationDate);

  if (!code) {
    errors.code = 'Coupon code is required';
  } else if (code.length < 2 || code.length > 50) {
    errors.code = 'Coupon code must be between 2 and 50 characters';
  }

  if (discountType !== 'percentage' && discountType !== 'fixed') {
    errors.discountType = "Discount type must be 'percentage' or 'fixed'";
  }

  if (parsedDiscountValue === null || parsedDiscountValue <= 0) {
    errors.discountValue = 'Discount value must be greater than 0';
  } else if (discountType === 'percentage' && parsedDiscountValue > 100) {
    errors.discountValue = 'Percentage discount cannot exceed 100%';
  }

  if (parsedMinOrderAmount === null || parsedMinOrderAmount < 0) {
    errors.minOrderAmount = 'Minimum order amount must be 0 or greater';
  }

  if (hasValue(input.usageLimit) && (parsedUsageLimit === undefined || parsedUsageLimit === null || parsedUsageLimit < 1)) {
    errors.usageLimit = 'Usage limit must be a whole number of at least 1';
  }

  return buildResult(errors, {
    code,
    discountType: discountType === 'fixed' ? 'fixed' : 'percentage',
    discountValue: parsedDiscountValue ?? 0,
    minOrderAmount: parsedMinOrderAmount ?? 0,
    usageLimit: parsedUsageLimit ?? undefined,
    expirationDate,
  });
}

// ─── Product Validation ──────────────────────────────────────────────────────

export interface ProductFormInput {
  name: string;
  description: string;
  brand?: string | null;
  categoryId: number | string;
  basePrice: number | string;
  discountPrice?: number | string | null;
  lowStockThreshold?: number | string | null;
  weight?: number | string | null;
  dimensions?: string | null;
  imageUrl?: string | null;
}

export interface ValidatedProduct {
  name: string;
  description: string;
  brand?: string;
  categoryId: number;
  basePrice: number;
  discountPrice: number;
  lowStockThreshold: number;
  weight?: number;
  dimensions?: string;
  imageUrl?: string;
}

export function validateProductForm(input: ProductFormInput): ValidationResult<ValidatedProduct> {
  const errors: ValidationErrors = {};

  const name = trimString(input.name);
  const description = trimString(input.description);
  const brand = trimOptional(input.brand);
  const parsedCategoryId = hasValue(input.categoryId)
    ? parseStrictInteger(input.categoryId)
    : null;
  const parsedBasePrice = hasValue(input.basePrice)
    ? parseStrictNumber(input.basePrice)
    : null;
  const parsedDiscountPrice = hasValue(input.discountPrice)
    ? parseStrictNumber(input.discountPrice as number | string)
    : 0;
  const parsedLowStockThreshold = hasValue(input.lowStockThreshold)
    ? parseStrictInteger(input.lowStockThreshold as number | string)
    : 5;
  const parsedWeight = hasValue(input.weight)
    ? parseStrictNumber(input.weight as number | string)
    : undefined;
  const dimensions = trimOptional(input.dimensions);
  const imageUrl = trimOptional(input.imageUrl);

  if (!name) {
    errors.name = 'Product name is required';
  }

  if (!description) {
    errors.description = 'Product description is required';
  }

  if (parsedCategoryId === null || parsedCategoryId <= 0) {
    errors.categoryId = 'Please select a valid category';
  }

  if (parsedBasePrice === null || parsedBasePrice <= 0) {
    errors.basePrice = 'Base price must be greater than 0';
  }

  if (parsedDiscountPrice === null || parsedDiscountPrice < 0) {
    errors.discountPrice = 'Discount price must be 0 or greater';
  } else if (parsedBasePrice !== null && parsedBasePrice > 0 && parsedDiscountPrice > parsedBasePrice) {
    errors.discountPrice = 'Discount price cannot exceed base price';
  }

  if (parsedLowStockThreshold === null || parsedLowStockThreshold < 0 || parsedLowStockThreshold > 10000) {
    errors.lowStockThreshold = 'Low stock threshold must be a whole number between 0 and 10000';
  }

  if (hasValue(input.weight) && (parsedWeight === undefined || parsedWeight === null || parsedWeight <= 0)) {
    errors.weight = 'Weight must be greater than 0';
  }

  if (imageUrl !== undefined) {
    const isValidHttpUrl = (() => {
      if (!imageUrl.startsWith('http://') && !imageUrl.startsWith('https://')) {
        return false;
      }
      try {
        const parsed = new URL(imageUrl);
        return Boolean(parsed.host);
      } catch {
        return false;
      }
    })();
    const isValidRelativePath =
      imageUrl.startsWith('/') && !imageUrl.startsWith('//') && imageUrl.length >= 2;

    if (/\s/.test(imageUrl) || (!isValidHttpUrl && !isValidRelativePath)) {
      errors.imageUrl = 'Image URL must be a valid http(s) URL or relative / path';
    }
  }

  return buildResult(errors, {
    name,
    description,
    brand,
    categoryId: parsedCategoryId ?? 0,
    basePrice: parsedBasePrice ?? 0,
    discountPrice: parsedDiscountPrice ?? 0,
    lowStockThreshold: parsedLowStockThreshold ?? 5,
    weight: parsedWeight ?? undefined,
    dimensions,
    imageUrl,
  });
}

// ─── Variant Validation ──────────────────────────────────────────────────────

export interface VariantFormInput {
  sku: string;
  stock: number | string;
  price?: number | string | null;
  size?: string | null;
  color?: string | null;
  material?: string | null;
}

export interface ValidatedVariant {
  sku: string;
  stock: number;
  price?: number;
  size?: string;
  color?: string;
  material?: string;
}

export function validateVariantForm(input: VariantFormInput): ValidationResult<ValidatedVariant> {
  const errors: ValidationErrors = {};

  const sku = trimString(input.sku);
  const parsedStock = hasValue(input.stock) ? parseStrictInteger(input.stock) : null;
  const parsedPrice = hasValue(input.price)
    ? parseStrictNumber(input.price as number | string)
    : undefined;
  const size = trimOptional(input.size);
  const color = trimOptional(input.color);
  const material = trimOptional(input.material);

  if (!sku) {
    errors.sku = 'SKU code is required';
  }

  if (parsedStock === null || parsedStock < 0) {
    errors.stock = 'Stock must be a whole number of 0 or greater';
  }

  if (hasValue(input.price) && (parsedPrice === undefined || parsedPrice === null || parsedPrice <= 0)) {
    errors.price = 'Price override must be greater than 0';
  }

  return buildResult(errors, {
    sku,
    stock: parsedStock ?? 0,
    price: parsedPrice ?? undefined,
    size,
    color,
    material,
  });
}

// ─── Category Validation ─────────────────────────────────────────────────────

export interface CategoryFormInput {
  name: string;
  description?: string | null;
}

export interface ValidatedCategory {
  name: string;
  description?: string;
}

export function validateCategoryForm(input: CategoryFormInput): ValidationResult<ValidatedCategory> {
  const errors: ValidationErrors = {};

  const name = trimString(input.name);
  const description = trimOptional(input.description);

  if (!name) {
    errors.name = 'Category name is required';
  } else if (name.length > 100) {
    errors.name = 'Category name must be 100 characters or fewer';
  }

  return buildResult(errors, {
    name,
    description,
  });
}

// ─── Review & Quantity Validation ────────────────────────────────────────────

export interface ReviewFormInput {
  rating: number | string;
  comment?: string | null;
}

export interface ReviewValidationOptions {
  requireComment?: boolean;
}

export interface ValidatedReview {
  rating: number;
  comment?: string;
}

export function validateReviewForm(
  input: ReviewFormInput,
  options?: ReviewValidationOptions,
): ValidationResult<ValidatedReview> {
  const errors: ValidationErrors = {};

  const parsedRating = hasValue(input.rating) ? parseStrictInteger(input.rating) : null;
  const comment = trimOptional(input.comment);

  if (parsedRating === null || parsedRating < 1 || parsedRating > 5) {
    errors.rating = 'Rating must be an integer between 1 and 5';
  }

  if (options?.requireComment && !comment) {
    errors.comment = 'Please enter a review comment';
  }

  return buildResult(errors, {
    rating: parsedRating ?? 5,
    comment,
  });
}

export function validateQuantity(
  quantity: number | string,
  stockAvailable: number,
): ValidationResult<number> {
  const errors: ValidationErrors = {};
  const parsedQty = hasValue(quantity) ? parseStrictInteger(quantity) : null;

  if (!Number.isInteger(stockAvailable) || stockAvailable <= 0) {
    errors.quantity = 'This product is currently out of stock';
  } else if (parsedQty === null || parsedQty < 1) {
    errors.quantity = 'Quantity must be a whole number of at least 1';
  } else if (parsedQty > stockAvailable) {
    errors.quantity = `Only ${stockAvailable} item(s) available in stock`;
  }

  return buildResult(errors, parsedQty ?? 1);
}
