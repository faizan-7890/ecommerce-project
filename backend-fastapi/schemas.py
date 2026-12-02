"""
Pydantic schemas for request/response validation.
"""
import re
from datetime import datetime
from decimal import Decimal
from typing import Annotated, List, Literal, Optional
from urllib.parse import urlparse

from pydantic import (
    AfterValidator,
    BaseModel as PydanticBaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)
from pydantic.alias_generators import to_camel


class BaseModel(PydanticBaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,  # all child schemas inherit ORM mode
    )


_PHONE_RE = re.compile(r"^[+\d\s\-()]+$")
_POSTAL_RE = re.compile(r"^[A-Za-z0-9\s\-]+$")


def _trimmed_str(max_length: int, min_length: int = 1):
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length),
    ]


def _normalize_optional_str(value: Optional[str], max_length: int, field_name: str) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > max_length:
        raise ValueError(f"{field_name} must be at most {max_length} characters")
    return cleaned


def _validate_phone_number(value: str) -> str:
    cleaned = value.strip()
    if not (7 <= len(cleaned) <= 20):
        raise ValueError("Phone number must be between 7 and 20 characters")
    if not _PHONE_RE.fullmatch(cleaned):
        raise ValueError("Phone number may only contain digits, +, spaces, hyphens, and parentheses")
    if sum(ch.isdigit() for ch in cleaned) < 7:
        raise ValueError("Phone number must contain at least 7 digits")
    return cleaned


def _validate_postal_code(value: str) -> str:
    cleaned = value.strip()
    if not (3 <= len(cleaned) <= 20):
        raise ValueError("Postal code must be between 3 and 20 characters")
    if not _POSTAL_RE.fullmatch(cleaned) or not any(ch.isalnum() for ch in cleaned):
        raise ValueError("Postal code must contain 3-20 alphanumeric, space, or hyphen characters")
    return cleaned


def _validate_image_url(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Image URL cannot be empty")
    if len(cleaned) > 1000:
        raise ValueError("Image URL must be at most 1000 characters")
    if any(ch.isspace() for ch in cleaned):
        raise ValueError("Image URL must not contain whitespace")
    if cleaned.startswith(("http://", "https://")):
        parsed = urlparse(cleaned)
        if not parsed.netloc:
            raise ValueError("Image URL must include a valid host")
        return cleaned
    if cleaned.startswith("/") and not cleaned.startswith("//"):
        if len(cleaned) < 2:
            raise ValueError("Relative image path cannot be just '/'")
        return cleaned
    raise ValueError("Image URL must start with http://, https://, or /")


ImageUrl = Annotated[str, AfterValidator(_validate_image_url)]
CouponCodeStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_upper=True, min_length=2, max_length=50),
]

ORDER_STATUS_LITERALS = Literal["pending", "processing", "shipped", "delivered", "cancelled", "returned"]
PAYMENT_STATUS_LITERALS = Literal["unpaid", "authorized", "paid", "failed", "refunded", "partially_refunded"]
SHIPMENT_STATUS_LITERALS = Literal["unfulfilled", "label_created", "shipped", "in_transit", "delivered"]


# ─── Shared / Generic ────────────────────────────────────────────────────────
class MessageResponse(BaseModel):
    message: str


# ─── Role ────────────────────────────────────────────────────────────────────
class RoleOut(BaseModel):
    id: int
    name: str


# ─── User ────────────────────────────────────────────────────────────────────
class UserOut(BaseModel):
    id: int
    clerk_id: Optional[str] = None
    name: str
    email: str
    role: RoleOut
    email_verified: bool
    created_at: datetime


class UserUpdate(BaseModel):
    name: Optional[_trimmed_str(255)] = None
    email: Optional[EmailStr] = None


# ─── Address ─────────────────────────────────────────────────────────────────
class AddressCreate(BaseModel):
    full_name: _trimmed_str(255)
    phone_number: str
    address_line1: _trimmed_str(500)
    address_line2: Optional[str] = None
    city: _trimmed_str(100)
    state: _trimmed_str(100)
    postal_code: str
    country: _trimmed_str(100)
    address_type: Literal["shipping", "billing"] = "shipping"
    is_default: bool = False

    @field_validator("phone_number")
    @classmethod
    def check_phone_number(cls, value: str) -> str:
        return _validate_phone_number(value)

    @field_validator("postal_code")
    @classmethod
    def check_postal_code(cls, value: str) -> str:
        return _validate_postal_code(value)

    @field_validator("address_line2")
    @classmethod
    def clean_address_line2(cls, value: Optional[str]) -> Optional[str]:
        return _normalize_optional_str(value, 500, "address_line2")


class AddressUpdate(BaseModel):
    full_name: Optional[_trimmed_str(255)] = None
    phone_number: Optional[str] = None
    address_line1: Optional[_trimmed_str(500)] = None
    address_line2: Optional[_trimmed_str(500)] = None
    city: Optional[_trimmed_str(100)] = None
    state: Optional[_trimmed_str(100)] = None
    postal_code: Optional[str] = None
    country: Optional[_trimmed_str(100)] = None
    address_type: Optional[Literal["shipping", "billing"]] = None
    is_default: Optional[bool] = None

    @field_validator("phone_number")
    @classmethod
    def check_phone_number(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _validate_phone_number(value)

    @field_validator("postal_code")
    @classmethod
    def check_postal_code(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _validate_postal_code(value)


class AddressOut(BaseModel):
    id: int
    full_name: str
    phone_number: str
    address_line1: str
    address_line2: Optional[str] = None
    city: str
    state: str
    postal_code: str
    country: str
    address_type: str
    is_default: bool


# ─── Category ────────────────────────────────────────────────────────────────
class CategoryCreate(BaseModel):
    name: _trimmed_str(100)
    description: Optional[str] = None

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: Optional[str]) -> Optional[str]:
        return _normalize_optional_str(value, 2000, "description")


class CategoryOut(BaseModel):
    id: int
    name: str
    description: Optional[str] = None


class CategoryCount(BaseModel):
    """Mirrors Prisma's _count structure expected by the frontend."""
    products: int = 0


class CategoryWithCountOut(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    count: CategoryCount = Field(default=CategoryCount(), serialization_alias="_count")

    model_config = ConfigDict(
        populate_by_name=True,
        from_attributes=True,
    )


# ─── Product Image ───────────────────────────────────────────────────────────
class ProductImageOut(BaseModel):
    id: int
    url: str
    product_id: int


class ProductImageCreate(BaseModel):
    url: ImageUrl


# ─── Product Variant ─────────────────────────────────────────────────────────
class ProductVariantCreate(BaseModel):
    sku: _trimmed_str(100)
    price: Optional[Decimal] = Field(default=None, gt=0)
    stock: int = Field(default=0, ge=0)
    size: Optional[str] = None
    color: Optional[str] = None
    material: Optional[str] = None

    @field_validator("size")
    @classmethod
    def clean_size(cls, value: Optional[str]) -> Optional[str]:
        return _normalize_optional_str(value, 50, "size")

    @field_validator("color")
    @classmethod
    def clean_color(cls, value: Optional[str]) -> Optional[str]:
        return _normalize_optional_str(value, 50, "color")

    @field_validator("material")
    @classmethod
    def clean_material(cls, value: Optional[str]) -> Optional[str]:
        return _normalize_optional_str(value, 100, "material")


class ProductVariantUpdate(BaseModel):
    sku: Optional[_trimmed_str(100)] = None
    price: Optional[Decimal] = Field(default=None, gt=0)
    stock: Optional[int] = Field(default=None, ge=0)
    size: Optional[_trimmed_str(50)] = None
    color: Optional[_trimmed_str(50)] = None
    material: Optional[_trimmed_str(100)] = None


class ProductVariantOut(BaseModel):
    id: int
    product_id: int
    sku: str
    price: Optional[Decimal] = None
    stock: int
    size: Optional[str] = None
    color: Optional[str] = None
    material: Optional[str] = None


# ─── Product ─────────────────────────────────────────────────────────────────
class ProductCreate(BaseModel):
    name: _trimmed_str(255)
    description: _trimmed_str(5000)
    brand: _trimmed_str(255) = "Generic"
    base_price: Decimal = Field(gt=0)
    discount_price: Decimal = Field(default=Decimal("0.00"), ge=0)
    category_id: int = Field(gt=0)
    low_stock_threshold: int = Field(default=5, ge=0, le=10000)
    weight: Optional[Decimal] = Field(default=None, gt=0)
    dimensions: Optional[str] = None
    images: Optional[List[ImageUrl]] = None
    variants: Optional[List[ProductVariantCreate]] = None

    @field_validator("dimensions")
    @classmethod
    def clean_dimensions(cls, value: Optional[str]) -> Optional[str]:
        return _normalize_optional_str(value, 255, "dimensions")

    @model_validator(mode="after")
    def validate_discount_price(self):
        if self.discount_price > self.base_price:
            raise ValueError("discount_price cannot exceed base_price")
        return self


class ProductUpdate(BaseModel):
    name: Optional[_trimmed_str(255)] = None
    description: Optional[_trimmed_str(5000)] = None
    brand: Optional[_trimmed_str(255)] = None
    base_price: Optional[Decimal] = Field(default=None, gt=0)
    discount_price: Optional[Decimal] = Field(default=None, ge=0)
    category_id: Optional[int] = Field(default=None, gt=0)
    low_stock_threshold: Optional[int] = Field(default=None, ge=0, le=10000)
    weight: Optional[Decimal] = Field(default=None, gt=0)
    dimensions: Optional[_trimmed_str(255)] = None
    status: Optional[Literal["active", "disabled"]] = None

    @model_validator(mode="after")
    def validate_discount_price(self):
        if (
            self.base_price is not None
            and self.discount_price is not None
            and self.discount_price > self.base_price
        ):
            raise ValueError("discount_price cannot exceed base_price")
        return self


class ProductOut(BaseModel):
    id: int
    name: str
    slug: str
    description: str
    brand: str
    base_price: Decimal
    discount_price: Decimal
    category_id: int
    category: Optional[CategoryOut] = None
    low_stock_threshold: int
    weight: Optional[Decimal] = None
    dimensions: Optional[str] = None
    status: str
    images: List[ProductImageOut] = []
    variants: List[ProductVariantOut] = []
    created_at: datetime
    updated_at: datetime


class ProductListResponse(BaseModel):
    products: List[ProductOut]
    page: int
    limit: int
    total_pages: int
    total_products: int


# ─── Cart ────────────────────────────────────────────────────────────────────
class CartItemCreate(BaseModel):
    product_id: int
    variant_id: Optional[int] = None
    quantity: int = Field(default=1, gt=0)


class CartItemUpdate(BaseModel):
    quantity: int = Field(ge=0)


class CartItemOut(BaseModel):
    id: int
    product_id: int
    variant_id: Optional[int] = None
    quantity: int
    product: Optional[ProductOut] = None
    variant: Optional[ProductVariantOut] = None


class CartOut(BaseModel):
    id: int
    user_id: int
    items: List[CartItemOut] = []


# ─── Order ───────────────────────────────────────────────────────────────────
class OrderCreate(BaseModel):
    shipping_address_id: int
    billing_address_id: Optional[int] = None
    coupon_code: Optional[str] = None
    payment_method: Literal["cod", "card", "razorpay"] = "cod"

    @field_validator("coupon_code")
    @classmethod
    def clean_coupon_code(cls, value: Optional[str]) -> Optional[str]:
        return _normalize_optional_str(value, 50, "coupon_code")


class OrderItemOut(BaseModel):
    id: int
    product_id: int
    variant_id: Optional[int] = None
    product_name_snapshot: str
    product_price_snapshot: Decimal
    quantity: int
    product: Optional[ProductOut] = None
    variant: Optional[ProductVariantOut] = None


class PaymentOut(BaseModel):
    id: int
    order_id: int
    amount: Decimal
    status: str
    method: str
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    created_at: datetime


class RefundOut(BaseModel):
    id: int
    payment_id: int
    order_id: int
    amount: Decimal = Field(gt=0)
    reason: str
    status: str
    razorpay_refund_id: Optional[str] = None
    created_at: datetime


class OrderOut(BaseModel):
    id: int
    order_number: str
    user_id: int
    order_status: str
    payment_status: str
    shipment_status: str
    refund_status: str
    subtotal: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    shipping_amount: Decimal
    total: Decimal
    shipping_address_snapshot: dict
    billing_address_snapshot: dict
    tracking_number: Optional[str] = None
    items: List[OrderItemOut] = []
    payments: List[PaymentOut] = []
    refunds: List[RefundOut] = []
    created_at: datetime


# ─── Review ──────────────────────────────────────────────────────────────────
class ReviewCreate(BaseModel):
    product_id: int
    order_item_id: Optional[int] = None
    rating: int = Field(ge=1, le=5)  # 1 to 5
    comment: Optional[_trimmed_str(2000)] = None


class ReviewOut(BaseModel):
    id: int
    user_id: int
    product_id: int
    rating: int
    comment: Optional[str] = None
    created_at: datetime
    user: Optional[UserOut] = None


# ─── Wishlist ────────────────────────────────────────────────────────────────
class WishlistToggle(BaseModel):
    product_id: int


class WishlistItemOut(BaseModel):
    id: int
    product_id: int
    product: Optional[ProductOut] = None
    created_at: datetime


# ─── Coupon ──────────────────────────────────────────────────────────────────
class CouponCreate(BaseModel):
    code: CouponCodeStr
    discount_type: Literal["percentage", "fixed"]
    discount_value: Decimal = Field(gt=0)
    min_order_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    usage_limit: Optional[int] = Field(default=None, ge=1)
    expiration_date: Optional[datetime] = None
    is_active: bool = True

    @model_validator(mode="after")
    def validate_percentage_discount(self):
        if self.discount_type == "percentage" and self.discount_value > Decimal("100"):
            raise ValueError("Percentage discount value cannot exceed 100")
        return self


class CouponOut(BaseModel):
    id: int
    code: str
    discount_type: str
    discount_value: Decimal = Field(gt=0)
    min_order_amount: Decimal
    usage_limit: Optional[int] = None
    expiration_date: Optional[datetime] = None
    is_active: bool
    created_at: datetime


class CouponValidate(BaseModel):
    code: _trimmed_str(50)
    subtotal: Decimal = Field(ge=0)


# ─── Payment ─────────────────────────────────────────────────────────────────
class PaymentCreateOrder(BaseModel):
    order_id: int


class PaymentVerify(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


# ─── Admin ───────────────────────────────────────────────────────────────────
class OrderStatusUpdate(BaseModel):
    order_status: Optional[ORDER_STATUS_LITERALS] = None
    payment_status: Optional[PAYMENT_STATUS_LITERALS] = None
    shipment_status: Optional[SHIPMENT_STATUS_LITERALS] = None
    tracking_number: Optional[str] = None

    @field_validator("tracking_number")
    @classmethod
    def clean_tracking_number(cls, value: Optional[str]) -> Optional[str]:
        return _normalize_optional_str(value, 255, "tracking_number")


class AdminRefundCreate(BaseModel):
    payment_id: int
    amount: Decimal = Field(gt=0)
    reason: _trimmed_str(1000)
