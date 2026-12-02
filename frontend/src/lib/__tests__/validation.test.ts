import { describe, expect, it } from 'vitest';
import {
  validateAddressForm,
  validateCategoryForm,
  validateCouponCode,
  validateCouponForm,
  validateProductForm,
  validateQuantity,
  validateReviewForm,
  validateVariantForm,
} from '../validation';

describe('validateAddressForm', () => {
  const validAddress = {
    fullName: '  Asha Rao  ',
    phoneNumber: '  +91 (800) 555-0199  ',
    addressLine1: '  1 MG Road  ',
    addressLine2: '   ',
    city: '  Bengaluru  ',
    state: '  KA  ',
    postalCode: '  560-001  ',
    country: '  India  ',
    addressType: 'shipping',
    isDefault: true,
  };

  it('accepts and trims valid shipping and billing addresses', () => {
    const res = validateAddressForm(validAddress);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.data).toEqual({
        fullName: 'Asha Rao',
        phoneNumber: '+91 (800) 555-0199',
        addressLine1: '1 MG Road',
        addressLine2: null,
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560-001',
        country: 'India',
        addressType: 'shipping',
        isDefault: true,
      });
    }

    const billing = validateAddressForm({
      ...validAddress,
      addressLine2: '  Suite 4B ',
      addressType: 'billing',
    });
    expect(billing.valid).toBe(true);
    if (billing.valid) {
      expect(billing.data.addressLine2).toBe('Suite 4B');
      expect(billing.data.addressType).toBe('billing');
    }
  });

  it('validates phone number bounds, digits count, and allowed characters', () => {
    expect(validateAddressForm({ ...validAddress, phoneNumber: '1234567' }).valid).toBe(true);
    expect(validateAddressForm({ ...validAddress, phoneNumber: '+1 (800) 555-0199012' }).valid).toBe(true);

    expect(validateAddressForm({ ...validAddress, phoneNumber: '123456' }).valid).toBe(false);
    expect(validateAddressForm({ ...validAddress, phoneNumber: '123456789012345678901' }).valid).toBe(false);
    expect(validateAddressForm({ ...validAddress, phoneNumber: '123-456' }).valid).toBe(false);
    expect(validateAddressForm({ ...validAddress, phoneNumber: '-------' }).valid).toBe(false);
    expect(validateAddressForm({ ...validAddress, phoneNumber: '999-abc-9999' }).valid).toBe(false);
  });

  it('validates postal code bounds and allowed characters', () => {
    expect(validateAddressForm({ ...validAddress, postalCode: 'A1B' }).valid).toBe(true);
    expect(validateAddressForm({ ...validAddress, postalCode: 'SW1A 1AA' }).valid).toBe(true);
    expect(validateAddressForm({ ...validAddress, postalCode: '12345678901234567890' }).valid).toBe(true);

    expect(validateAddressForm({ ...validAddress, postalCode: '12' }).valid).toBe(false);
    expect(validateAddressForm({ ...validAddress, postalCode: '---' }).valid).toBe(false);
    expect(validateAddressForm({ ...validAddress, postalCode: '123456789012345678901' }).valid).toBe(false);
    expect(validateAddressForm({ ...validAddress, postalCode: '560@01' }).valid).toBe(false);
  });

  it('rejects blank required fields and invalid addressType', () => {
    for (const field of ['fullName', 'phoneNumber', 'addressLine1', 'city', 'state', 'postalCode', 'country'] as const) {
      const res = validateAddressForm({ ...validAddress, [field]: '   ' });
      expect(res.valid).toBe(false);
      expect(res.errors[field]).toBeTruthy();
    }

    const badType = validateAddressForm({ ...validAddress, addressType: 'work' });
    expect(badType.valid).toBe(false);
    expect(badType.errors.addressType).toBeTruthy();
  });
});

describe('validateCouponCode', () => {
  it('trims valid promo codes and rejects blank input', () => {
    const valid = validateCouponCode('  save10  ');
    expect(valid.valid).toBe(true);
    if (valid.valid) expect(valid.data).toBe('save10');

    expect(validateCouponCode('').valid).toBe(false);
    expect(validateCouponCode('   ').valid).toBe(false);
  });
});

describe('validateCouponForm', () => {
  const baseCoupon = {
    code: '  winter25  ',
    discountType: 'percentage',
    discountValue: '25',
    minOrderAmount: '50',
    usageLimit: '100',
    expirationDate: '2027-01-01',
  };

  it('validates, trims, and uppercases coupon payloads', () => {
    const res = validateCouponForm(baseCoupon);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.data).toEqual({
        code: 'WINTER25',
        discountType: 'percentage',
        discountValue: 25,
        minOrderAmount: 50,
        usageLimit: 100,
        expirationDate: '2027-01-01',
      });
    }
  });

  it('accepts boundary values and fixed discounts above 100', () => {
    expect(validateCouponForm({ code: 'AB', discountType: 'percentage', discountValue: 100, minOrderAmount: 0, usageLimit: 1 }).valid).toBe(true);
    expect(validateCouponForm({ code: 'A'.repeat(50), discountType: 'fixed', discountValue: 250, minOrderAmount: '', usageLimit: '' }).valid).toBe(true);
  });

  it('rejects invalid code lengths, types, values, minOrderAmount, and usageLimit', () => {
    expect(validateCouponForm({ ...baseCoupon, code: ' A ' }).valid).toBe(false);
    expect(validateCouponForm({ ...baseCoupon, code: 'A'.repeat(51) }).valid).toBe(false);
    expect(validateCouponForm({ ...baseCoupon, discountType: 'bogo' }).valid).toBe(false);
    expect(validateCouponForm({ ...baseCoupon, discountValue: 0 }).valid).toBe(false);
    expect(validateCouponForm({ ...baseCoupon, discountValue: -5 }).valid).toBe(false);
    expect(validateCouponForm({ ...baseCoupon, discountType: 'percentage', discountValue: 100.01 }).valid).toBe(false);
    expect(validateCouponForm({ ...baseCoupon, minOrderAmount: -1 }).valid).toBe(false);
    expect(validateCouponForm({ ...baseCoupon, usageLimit: 0 }).valid).toBe(false);
    expect(validateCouponForm({ ...baseCoupon, usageLimit: '2.5' }).valid).toBe(false);
  });
});

describe('validateProductForm', () => {
  const baseProduct = {
    name: '  Chronograph Watch  ',
    description: '  Sapphire crystal wristwatch  ',
    brand: '  Veloce  ',
    categoryId: '2',
    basePrice: '199.99',
    discountPrice: '20',
    lowStockThreshold: '5',
    weight: '0.5',
    dimensions: '  10x10x5  ',
    imageUrl: '  https://example.com/watch.jpg  ',
  };

  it('validates and normalizes a valid product form', () => {
    const res = validateProductForm(baseProduct);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.data).toEqual({
        name: 'Chronograph Watch',
        description: 'Sapphire crystal wristwatch',
        brand: 'Veloce',
        categoryId: 2,
        basePrice: 199.99,
        discountPrice: 20,
        lowStockThreshold: 5,
        weight: 0.5,
        dimensions: '10x10x5',
        imageUrl: 'https://example.com/watch.jpg',
      });
    }
  });

  it('allows relative / image URLs, http:// URLs, and boundary values', () => {
    expect(validateProductForm({
      ...baseProduct,
      brand: '',
      discountPrice: '199.99',
      lowStockThreshold: '0',
      weight: '',
      imageUrl: '/images/watch.png',
    }).valid).toBe(true);

    expect(validateProductForm({
      ...baseProduct,
      discountPrice: '',
      imageUrl: 'http://cdn.example.com/a.jpg',
    }).valid).toBe(true);

    expect(validateProductForm({
      ...baseProduct,
      imageUrl: '   ',
    }).valid).toBe(true);
  });

  it('rejects invalid text, prices, category, threshold, weight, and imageUrl', () => {
    expect(validateProductForm({ ...baseProduct, name: '   ' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, description: '   ' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, categoryId: '0' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, categoryId: '1.5' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, basePrice: '0' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, basePrice: '-10' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, discountPrice: '-1' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, discountPrice: '200' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, lowStockThreshold: '-1' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, lowStockThreshold: '10001' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, lowStockThreshold: '2.5' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, weight: '0' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, imageUrl: 'ftp://example.com/a.jpg' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, imageUrl: 'https://' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, imageUrl: '/' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, imageUrl: '//evil.com/a.jpg' }).valid).toBe(false);
    expect(validateProductForm({ ...baseProduct, imageUrl: 'images/watch.png' }).valid).toBe(false);
  });
});

describe('validateVariantForm', () => {
  it('validates and trims valid variant forms', () => {
    const res = validateVariantForm({
      sku: '  TEE-M-BLK  ',
      stock: '0',
      price: '49.5',
      size: ' M ',
      color: ' Black ',
      material: '   ',
    });
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.data).toEqual({
        sku: 'TEE-M-BLK',
        stock: 0,
        price: 49.5,
        size: 'M',
        color: 'Black',
        material: undefined,
      });
    }

    expect(validateVariantForm({ sku: 'SKU-1', stock: 10, price: '' }).valid).toBe(true);
  });

  it('rejects blank sku, negative/fractional stock, and non-positive price', () => {
    expect(validateVariantForm({ sku: '   ', stock: 10 }).valid).toBe(false);
    expect(validateVariantForm({ sku: 'SKU-1', stock: -1 }).valid).toBe(false);
    expect(validateVariantForm({ sku: 'SKU-1', stock: '2.5' }).valid).toBe(false);
    expect(validateVariantForm({ sku: 'SKU-1', stock: '' }).valid).toBe(false);
    expect(validateVariantForm({ sku: 'SKU-1', stock: 5, price: '0' }).valid).toBe(false);
    expect(validateVariantForm({ sku: 'SKU-1', stock: 5, price: '-5' }).valid).toBe(false);
  });
});

describe('validateCategoryForm', () => {
  it('validates category name length (1-100) and trims fields', () => {
    const res = validateCategoryForm({ name: '  Electronics  ', description: '   ' });
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.data).toEqual({ name: 'Electronics', description: undefined });
    }

    expect(validateCategoryForm({ name: 'A' }).valid).toBe(true);
    expect(validateCategoryForm({ name: 'A'.repeat(100) }).valid).toBe(true);
    expect(validateCategoryForm({ name: '   ' }).valid).toBe(false);
    expect(validateCategoryForm({ name: 'A'.repeat(101) }).valid).toBe(false);
  });
});

describe('validateReviewForm', () => {
  it('validates integer ratings 1..5 and optional/required comment', () => {
    for (const r of [1, 2, 3, 4, 5]) {
      expect(validateReviewForm({ rating: r }).valid).toBe(true);
    }

    const withComment = validateReviewForm({ rating: '4', comment: '  Great fit!  ' });
    expect(withComment.valid).toBe(true);
    if (withComment.valid) {
      expect(withComment.data).toEqual({ rating: 4, comment: 'Great fit!' });
    }

    expect(validateReviewForm({ rating: 5, comment: '   ' }, { requireComment: true }).valid).toBe(false);
    expect(validateReviewForm({ rating: 0 }).valid).toBe(false);
    expect(validateReviewForm({ rating: 6 }).valid).toBe(false);
    expect(validateReviewForm({ rating: 4.5 }).valid).toBe(false);
    expect(validateReviewForm({ rating: 'abc' }).valid).toBe(false);
  });
});

describe('validateQuantity', () => {
  it('enforces integer quantity between 1 and stockAvailable', () => {
    expect(validateQuantity(1, 5).valid).toBe(true);
    expect(validateQuantity('5', 5).valid).toBe(true);

    expect(validateQuantity(0, 5).valid).toBe(false);
    expect(validateQuantity(-1, 5).valid).toBe(false);
    expect(validateQuantity('1.5', 5).valid).toBe(false);
    expect(validateQuantity(6, 5).valid).toBe(false);
    expect(validateQuantity(1, 0).valid).toBe(false);
  });
});
