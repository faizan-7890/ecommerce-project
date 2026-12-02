'use client';

import React, { useCallback, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { useCart } from '@/context/CartContext';
import { useUser } from '@clerk/nextjs';
import { api } from '@/lib/api';
import type { Address, Order } from '@/types';
import { getErrorMessage } from '@/lib/errors';
import { validateAddressForm, validateCouponCode, type ValidationErrors } from '@/lib/validation';

interface AppliedCoupon {
  code: string;
  discountAmount: number;
}

interface CouponValidationResponse {
  code: string;
  discountAmount?: number;
  discount_amount?: number;
}

interface RazorpayOrderResponse {
  keyId: string;
  amount: number;
  currency: string;
  razorpayOrderId: string;
}

interface RazorpayPaymentResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (response: RazorpayPaymentResponse) => void | Promise<void>;
  prefill: { name: string; email: string };
  theme: { color: string };
  modal: { ondismiss: () => void };
}

interface RazorpayInstance {
  open: () => void;
}

declare global {
  interface Window {
    Razorpay: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

function createIdempotencyKey(): string {
  return `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
}

export default function CheckoutPage() {
  const { cart, subtotal: cartSubtotal, refreshCart } = useCart();
  const { user, isLoaded, isSignedIn } = useUser();
  const router = useRouter();

  // Address State
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);

  // New Address Card State
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState('');

  // Promo Code State
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState('');

  // Payment State
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'card'>('cod');

  // Checkout Actions State
  const [loading, setLoading] = useState(false);
  const [addressLoading, setAddressLoading] = useState(true);
  const [error, setError] = useState('');
  const [addressErrors, setAddressErrors] = useState<ValidationErrors>({});

  const loadAddresses = useCallback(async () => {
    try {
      const data = await api.get<Address[]>('/users/addresses');
      setAddresses(data);
      if (data.length > 0) {
        const defaultAddr = data.find((a: Address) => a.isDefault) || data[0];
        setSelectedAddressId(defaultAddr.id);
      } else {
        setShowAddressForm(true);
      }
    } catch (err: unknown) {
      console.error('Failed to load address book:', err);
    } finally {
      setAddressLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      router.push('/');
      return;
    }
    if (cart && cart.items.length === 0) {
      router.push('/cart');
      return;
    }
    if (isSignedIn) {
      const timer = window.setTimeout(() => {
        void loadAddresses();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [cart, isLoaded, isSignedIn, loadAddresses, router]);

  if (!isLoaded || !isSignedIn || !cart || cart.items.length === 0) {
    return (
      <div className="flex flex-col min-h-screen bg-slate-950 text-slate-100">
        <Header />
        <main className="flex-1 flex items-center justify-center">
          <p className="text-slate-400">Loading checkout requirements...</p>
        </main>
        <Footer />
      </div>
    );
  }

  // Handle coupon validation
  const handleApplyCoupon = async (e: React.MouseEvent) => {
    e.preventDefault();
    setCouponError('');
    setAppliedCoupon(null);

    const couponValidation = validateCouponCode(couponCode);
    if (!couponValidation.valid) {
      setCouponError(couponValidation.error);
      return;
    }

    try {
      const data = await api.post<CouponValidationResponse>('/coupons/validate', {
        code: couponValidation.data,
        subtotal: cartSubtotal,
      });
      setCouponCode(couponValidation.data);
      setAppliedCoupon({
        code: String(data.code),
        discountAmount: Number(data.discount_amount ?? data.discountAmount ?? 0),
      });
    } catch (err: unknown) {
      setCouponError(getErrorMessage(err, 'Invalid promo code'));
    }
  };

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const validation = validateAddressForm({
      fullName,
      phoneNumber,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      country,
      addressType: 'shipping',
      isDefault: addresses.length === 0,
    });

    if (!validation.valid) {
      setAddressErrors(validation.errors);
      setError(validation.error);
      return;
    }

    setAddressErrors({});
    setLoading(true);
    try {
      const newAddr = await api.post<Address>('/users/addresses', validation.data);

      setAddresses((prev) => [...prev, newAddr]);
      setSelectedAddressId(newAddr.id);
      setShowAddressForm(false);

      // Clear input fields
      setFullName('');
      setPhoneNumber('');
      setAddressLine1('');
      setAddressLine2('');
      setCity('');
      setState('');
      setPostalCode('');
      setCountry('');
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to register address card'));
    } finally {
      setLoading(false);
    }
  };

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!selectedAddressId) {
      setError('Please select or register a shipping address first');
      return;
    }

    setLoading(true);
    try {
      // Generate unique idempotency key
      const idempotencyKey = createIdempotencyKey();

      // 1. Place order
      const order = await api.post<Pick<Order, 'id' | 'orderNumber'>>('/orders', {
        shippingAddressId: selectedAddressId,
        billingAddressId: selectedAddressId,
        couponCode: appliedCoupon ? appliedCoupon.code : undefined,
        paymentMethod,
      }, {
        'x-idempotency-key': idempotencyKey,
      });

      // 2. Open Razorpay Standard Checkout if Credit Card is selected
      if (paymentMethod === 'card') {
        const rzpOrderData = await api.post<RazorpayOrderResponse>('/payments/create-order', {
          orderId: order.id,
        });

        const isScriptLoaded = await loadRazorpayScript();
        if (!isScriptLoaded) {
          setError('Failed to load Razorpay Checkout SDK. Please check your network connection.');
          setLoading(false);
          return;
        }

        const options = {
          key: rzpOrderData.keyId,
          amount: rzpOrderData.amount,
          currency: rzpOrderData.currency,
          name: 'Veloce Store',
          description: `Payment for Order #${order.orderNumber}`,
          order_id: rzpOrderData.razorpayOrderId,
          handler: async function (response: RazorpayPaymentResponse) {
            setLoading(true);
            try {
              await api.post('/payments/verify', {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });
              await refreshCart();
              router.push('/orders?celebrated=1');
            } catch (err: unknown) {
              setError(getErrorMessage(err, 'Payment signature verification failed.'));
            } finally {
              setLoading(false);
            }
          },
          prefill: {
            name: user?.fullName || '',
            email: user?.primaryEmailAddress?.emailAddress || '',
          },
          theme: {
            color: '#8B5CF6',
          },
          modal: {
            ondismiss: function () {
              setError('Payment cancelled by customer.');
              setLoading(false);
            }
          }
        };

        const rzp = new window.Razorpay(options);
        rzp.open();
        return; // stop execution here and wait for Razorpay modal callback handler
      }

      await refreshCart();
      router.push('/orders?celebrated=1');
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Checkout failed. Please inspect your item stock settings.'));
    } finally {
      setLoading(false);
    }
  };

  // Re-calculate checkout summaries
  const subtotal = cartSubtotal;
  const discountAmount = appliedCoupon ? appliedCoupon.discountAmount : 0;
  const taxableSubtotal = Math.max(subtotal - discountAmount, 0);
  const taxAmount = taxableSubtotal * 0.08;
  const shippingAmount = taxableSubtotal >= 100 || taxableSubtotal === 0 ? 0 : 10;
  const finalTotal = taxableSubtotal + taxAmount + shippingAmount;

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 text-slate-100">
      <Header />

      <main className="flex-1 py-12 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <h1 className="text-3xl font-extrabold text-white mb-8">Checkout Details</h1>

          <div className="flex flex-col lg:flex-row gap-8">
            
            {/* Left Column: Address selection and payments */}
            <div className="flex-1 space-y-6">
              {error && (
                <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-400">
                  {error}
                </div>
              )}

              {/* Shipping Address Selection */}
              <div className="rounded-2xl border border-slate-900 bg-slate-900/40 p-6 backdrop-blur-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-white">Shipping Address</h2>
                  {addresses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddressForm(!showAddressForm);
                        setAddressErrors({});
                        setError('');
                      }}
                      className="text-xs font-bold text-violet-400 hover:text-violet-300"
                    >
                      {showAddressForm ? 'Select Saved Address' : 'Register New Address'}
                    </button>
                  )}
                </div>

                {addressLoading ? (
                  <p className="text-slate-500 text-sm animate-pulse">Loading address list...</p>
                ) : showAddressForm ? (
                  /* Create New Address Card Inline */
                  <form onSubmit={handleCreateAddress} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-bold text-slate-400">Full Name</label>
                        <input
                          type="text"
                          required
                          minLength={1}
                          maxLength={120}
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none"
                        />
                        {addressErrors.fullName && (
                          <p className="mt-1 text-[11px] text-red-400">{addressErrors.fullName}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-400">Phone Number</label>
                        <input
                          type="tel"
                          required
                          minLength={7}
                          maxLength={20}
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none"
                        />
                        {addressErrors.phoneNumber && (
                          <p className="mt-1 text-[11px] text-red-400">{addressErrors.phoneNumber}</p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-400">Address Line 1</label>
                      <input
                        type="text"
                        required
                        minLength={1}
                        maxLength={200}
                        value={addressLine1}
                        onChange={(e) => setAddressLine1(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none"
                      />
                      {addressErrors.addressLine1 && (
                        <p className="mt-1 text-[11px] text-red-400">{addressErrors.addressLine1}</p>
                      )}
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-400">Address Line 2 (Optional)</label>
                      <input
                        type="text"
                        maxLength={200}
                        value={addressLine2}
                        onChange={(e) => setAddressLine2(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div>
                        <label className="text-xs font-bold text-slate-400">City</label>
                        <input
                          type="text"
                          required
                          minLength={1}
                          maxLength={100}
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none"
                        />
                        {addressErrors.city && (
                          <p className="mt-1 text-[11px] text-red-400">{addressErrors.city}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-400">State</label>
                        <input
                          type="text"
                          required
                          minLength={1}
                          maxLength={100}
                          value={state}
                          onChange={(e) => setState(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none"
                        />
                        {addressErrors.state && (
                          <p className="mt-1 text-[11px] text-red-400">{addressErrors.state}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-400">Zip Code</label>
                        <input
                          type="text"
                          required
                          minLength={3}
                          maxLength={20}
                          value={postalCode}
                          onChange={(e) => setPostalCode(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none"
                        />
                        {addressErrors.postalCode && (
                          <p className="mt-1 text-[11px] text-red-400">{addressErrors.postalCode}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-400">Country</label>
                        <input
                          type="text"
                          required
                          minLength={1}
                          maxLength={100}
                          value={country}
                          onChange={(e) => setCountry(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none"
                        />
                        {addressErrors.country && (
                          <p className="mt-1 text-[11px] text-red-400">{addressErrors.country}</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="rounded-lg bg-violet-650 hover:bg-violet-600 px-4 py-2.5 text-xs font-bold text-white transition-colors"
                    >
                      Save and Use This Address
                    </button>
                  </form>
                ) : (
                  /* Saved Address Selection Cards */
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {addresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => setSelectedAddressId(addr.id)}
                        className={`text-left p-4 rounded-xl border flex flex-col transition-all ${
                          selectedAddressId === addr.id
                            ? 'border-violet-500 bg-violet-500/5'
                            : 'border-slate-900 bg-slate-950/40 hover:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-xs font-bold text-white">{addr.fullName}</span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-[9px] uppercase font-bold text-slate-400">
                            {addr.addressType}
                          </span>
                        </div>
                        <div className="mt-2 text-[11px] text-slate-400 space-y-0.5">
                          <p>{addr.addressLine1}</p>
                          <p>{addr.city}, {addr.state} {addr.postalCode}</p>
                          <p>Phone: {addr.phoneNumber}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment Methods */}
              <div className="rounded-2xl border border-slate-900 bg-slate-900/40 p-6 backdrop-blur-sm">
                <h2 className="text-lg font-bold text-white mb-4">Payment Method</h2>
                <div className="grid grid-cols-2 gap-4">
                  <label
                    className={`flex items-center justify-between rounded-xl border p-4 cursor-pointer transition-all ${
                      paymentMethod === 'cod'
                        ? 'border-violet-500 bg-violet-500/5'
                        : 'border-slate-850 hover:border-slate-800 bg-slate-950'
                    }`}
                  >
                    <div>
                      <span className="block font-bold text-white text-sm">Cash On Delivery</span>
                      <span className="text-xs text-slate-500">Pay on parcel delivery</span>
                    </div>
                    <input
                      type="radio"
                      name="payment"
                      value="cod"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="accent-violet-500 h-4 w-4"
                    />
                  </label>

                  <label
                    onClick={() => setPaymentMethod('card')}
                    className={`flex items-center justify-between rounded-xl border p-4 cursor-pointer transition-all ${
                      paymentMethod === 'card'
                        ? 'border-violet-500 bg-violet-500/5'
                        : 'border-slate-900 bg-slate-950 hover:bg-slate-900/40'
                    }`}
                  >
                    <div>
                      <span className="block font-bold text-white text-sm">Credit Card / UPI</span>
                      <span className="text-xs text-slate-500">Razorpay Standard Checkout</span>
                    </div>
                    <input
                      type="radio"
                      name="payment"
                      value="card"
                      checked={paymentMethod === 'card'}
                      onChange={() => setPaymentMethod('card')}
                      className="accent-violet-500 h-4 w-4"
                    />
                  </label>
                </div>

                {/* Razorpay Standard Checkout Information Box */}
                {paymentMethod === 'card' && (
                  <div className="mt-6 border-t border-slate-900 pt-6 space-y-3 animate-fadeIn text-xs text-slate-400">
                    <div className="flex items-center gap-2 text-violet-400 font-bold uppercase tracking-wider">
                      <span className="text-lg">💳</span>
                      <span>Razorpay Standard Checkout</span>
                    </div>
                    <p className="leading-relaxed">
                      You will pay securely via Razorpay Standard Checkout popup supporting Cards, Netbanking, UPI, and wallets. No raw card or bank details are processed or stored on our servers.
                    </p>
                    <div className="flex gap-2.5 items-center mt-2 rounded-xl bg-violet-500/5 border border-violet-500/10 p-3">
                      <span className="text-violet-400 font-bold">✓</span>
                      <span>Secure 256-bit SSL Encrypted Transactions</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Checkout item details and pricing summaries */}
            <div className="w-full lg:w-80 flex-shrink-0">
              <div className="rounded-2xl border border-slate-900 bg-slate-900/40 p-6 backdrop-blur-sm sticky top-6">
                <h2 className="text-lg font-bold text-white border-b border-slate-850 pb-4">Order Items</h2>

                <div className="mt-6 max-h-48 overflow-y-auto space-y-3 pr-2 border-b border-slate-900 pb-4">
                  {cart.items.map((item) => (
                    <div key={item.id} className="flex justify-between text-xs">
                      <div className="flex flex-col flex-1 pr-2">
                        <span className="text-slate-350 line-clamp-1 font-medium">{item.product.name}</span>
                        {item.variant?.size || item.variant?.color ? (
                          <span className="text-[10px] text-slate-500">
                            Options: {item.variant.size || ''} {item.variant.color || ''}
                          </span>
                        ) : null}
                        <span className="text-[10px] text-slate-500">Qty: {item.quantity}</span>
                      </div>
                      <span className="text-white font-bold">
                        ${(Number(item.variant?.price ?? item.product.basePrice - item.product.discountPrice) * item.quantity).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Promo Code Coupon Application */}
                <div className="mt-6 border-b border-slate-900 pb-6 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-450">Discount Code</h3>
                  
                  <div className="flex gap-2">
                    <input
                      type="text"
                      minLength={1}
                      maxLength={50}
                      placeholder="WELCOME10"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-850 bg-slate-950 px-3 py-2 text-xs focus:outline-none text-slate-200 uppercase"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="rounded-lg bg-slate-800 hover:bg-slate-750 px-3 text-xs font-bold text-white"
                    >
                      Apply
                    </button>
                  </div>

                  {couponError && <p className="text-[10px] text-red-400 font-semibold">{couponError}</p>}
                  {appliedCoupon && (
                    <p className="text-[10px] text-emerald-450 font-bold">
                      Code applied: {appliedCoupon.code} (-${appliedCoupon.discountAmount.toFixed(2)})
                    </p>
                  )}
                </div>

                {/* Checkout Summary Figures */}
                <div className="mt-6 space-y-4 text-xs font-semibold">
                  <div className="flex justify-between text-slate-400">
                    <span>Subtotal</span>
                    <span>${subtotal.toFixed(2)}</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-violet-400">
                      <span>Discount</span>
                      <span>-${discountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-400">
                    <span>Sales Tax (8%)</span>
                    <span>${taxAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Shipping Fee</span>
                    {shippingAmount === 0 ? (
                      <span className="text-emerald-450">FREE</span>
                    ) : (
                      <span>${shippingAmount.toFixed(2)}</span>
                    )}
                  </div>
                  
                  <div className="flex justify-between border-t border-slate-850 pt-4 text-base font-extrabold text-white">
                    <span>Grand Total</span>
                    <span>${finalTotal.toFixed(2)}</span>
                  </div>
                </div>

                <button
                  onClick={handlePlaceOrder}
                  disabled={loading}
                  className="mt-8 w-full rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 py-3.5 text-center text-sm font-bold text-white shadow-xl shadow-violet-500/15 hover:opacity-95 transition-all disabled:opacity-50"
                >
                  {loading ? 'Authorizing Checkout...' : 'Place Order'}
                </button>
              </div>
            </div>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
