"""
Comprehensive input validation tests for Pydantic schemas and FastAPI router bounds.
"""
from decimal import Decimal

import pytest
from pydantic import ValidationError

from models import Category, Order, Payment, Product, ProductVariant
from schemas import (
    AddressCreate,
    AddressUpdate,
    AdminRefundCreate,
    CartItemCreate,
    CartItemUpdate,
    CategoryCreate,
    CouponCreate,
    CouponValidate,
    OrderCreate,
    OrderStatusUpdate,
    PaymentVerify,
    ProductCreate,
    ProductImageCreate,
    ProductUpdate,
    ProductVariantCreate,
    ProductVariantUpdate,
    ReviewCreate,
    UserUpdate,
)


def _valid_address_payload(**overrides):
    data = {
        "fullName": "  Jane Doe  ",
        "phoneNumber": "9999999999",
        "addressLine1": "  42 MG Road  ",
        "city": "  Bengaluru  ",
        "state": "  Karnataka  ",
        "postalCode": "  560001  ",
        "country": "  India  ",
    }
    data.update(overrides)
    return data


def _valid_product_payload(category_id=1, **overrides):
    data = {
        "name": "  Cotton Tee  ",
        "description": "  Soft organic cotton t-shirt  ",
        "brand": "  Veloce  ",
        "basePrice": "499.00",
        "discountPrice": "50.00",
        "categoryId": category_id,
        "lowStockThreshold": 5,
        "weight": "0.5",
        "images": ["https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?q=80&w=800"],
    }
    data.update(overrides)
    return data


# ─── Config & PaymentVerify Preservation ──────────────────────────────────────

def test_camel_case_and_snake_case_population_preserved():
    camel = AddressCreate(**_valid_address_payload())
    snake = AddressCreate(
        full_name="Jane Doe",
        phone_number="+1 (555) 123-4567",
        address_line1="42 MG Road",
        city="Bengaluru",
        state="KA",
        postal_code="560001",
        country="IN",
        address_type="billing",
    )
    assert camel.full_name == "Jane Doe"
    assert camel.address_type == "shipping"
    assert snake.address_type == "billing"


def test_payment_verify_does_not_strip_or_modify_crypto_or_id_fields():
    verify = PaymentVerify(
        razorpay_order_id=" rzp_order_123 ",
        razorpay_payment_id=" pay_456 ",
        razorpay_signature=" sig_789 ",
    )
    assert verify.razorpay_order_id == " rzp_order_123 "
    assert verify.razorpay_payment_id == " pay_456 "
    assert verify.razorpay_signature == " sig_789 "


# ─── UserUpdate ───────────────────────────────────────────────────────────────

def test_user_update_trims_name_and_rejects_blank_or_invalid_email(customer, client_as):
    client = client_as(customer)

    ok = client.put("/api/users/profile", json={"name": "  Alice Smith  "})
    assert ok.status_code == 200
    assert ok.json()["name"] == "Alice Smith"

    for bad_name in ("", "   ", "\t\n"):
        resp = client.put("/api/users/profile", json={"name": bad_name})
        assert resp.status_code == 422

    assert client.put("/api/users/profile", json={"name": None}).status_code == 400
    assert client.put("/api/users/profile", json={"email": "not-an-email"}).status_code == 422


# ─── AddressCreate & AddressUpdate ────────────────────────────────────────────

@pytest.mark.parametrize("phone", [
    "9999999999",
    "  +1 (555) 123-4567  ",
    "(+91) 98765-43210",
    "1234567",
])
def test_address_create_accepts_valid_phones_and_trims(phone, customer, client_as):
    client = client_as(customer)
    resp = client.post("/api/users/addresses", json=_valid_address_payload(phoneNumber=phone))
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["fullName"] == "Jane Doe"
    assert body["phoneNumber"] == phone.strip()
    assert body["postalCode"] == "560001"
    assert body["addressType"] == "shipping"


@pytest.mark.parametrize("bad_phone", [
    "",
    "       ",
    "123456",
    "1" * 21,
    "+()--- 123",
    "999-abc-1234",
    "9999999999!",
])
def test_address_create_rejects_invalid_phones(bad_phone):
    with pytest.raises(ValidationError):
        AddressCreate(**_valid_address_payload(phoneNumber=bad_phone))


@pytest.mark.parametrize("postal", ["560001", "  SW1A 1AA  ", "K1A-0B1", "123"])
def test_address_create_accepts_valid_postal_codes(postal):
    addr = AddressCreate(**_valid_address_payload(postalCode=postal))
    assert addr.postal_code == postal.strip()


@pytest.mark.parametrize("bad_postal", ["", "   ", "12", "A" * 21, "560001!", "---", "560_001"])
def test_address_create_rejects_invalid_postal_codes(bad_postal):
    with pytest.raises(ValidationError):
        AddressCreate(**_valid_address_payload(postalCode=bad_postal))


@pytest.mark.parametrize("field", ["fullName", "addressLine1", "city", "state", "country"])
def test_address_create_rejects_blank_required_text_fields(field):
    with pytest.raises(ValidationError):
        AddressCreate(**_valid_address_payload(**{field: "   "}))


def test_address_create_rejects_invalid_type_and_normalizes_optional_line2():
    addr = AddressCreate(**_valid_address_payload(addressLine2="   ", addressType="billing"))
    assert addr.address_line2 is None
    assert addr.address_type == "billing"

    with pytest.raises(ValidationError):
        AddressCreate(**_valid_address_payload(addressType="office"))


def test_address_update_rejects_blank_non_none_strings_and_invalid_fields(customer, address, client_as):
    client = client_as(customer)

    ok = client.put(
        f"/api/users/addresses/{address.id}",
        json={"city": "  Mumbai  ", "addressLine2": "  Suite 4B  ", "addressType": "billing"},
    )
    assert ok.status_code == 200
    assert ok.json()["city"] == "Mumbai"
    assert ok.json()["addressLine2"] == "Suite 4B"
    assert ok.json()["addressType"] == "billing"

    for bad_payload in (
        {"fullName": "   "},
        {"addressLine2": "   "},
        {"phoneNumber": "123"},
        {"postalCode": "!!"},
        {"addressType": "warehouse"},
    ):
        resp = client.put(f"/api/users/addresses/{address.id}", json=bad_payload)
        assert resp.status_code == 422

    # Explicitly clearing optional addressLine2 with None is allowed
    cleared = client.put(f"/api/users/addresses/{address.id}", json={"addressLine2": None})
    assert cleared.status_code == 200
    assert cleared.json()["addressLine2"] is None


# ─── CategoryCreate ───────────────────────────────────────────────────────────

def test_category_validation(admin, client_as):
    client = client_as(admin)

    ok = client.post("/api/categories", json={"name": "  Footwear  ", "description": ""})
    assert ok.status_code == 201
    assert ok.json()["name"] == "Footwear"
    assert ok.json()["description"] is None

    assert client.post("/api/categories", json={"name": "   "}).status_code == 422
    assert client.post("/api/categories", json={"name": "A" * 101}).status_code == 422


# ─── Product, Variant, Image Validation ───────────────────────────────────────

@pytest.mark.parametrize("url", [
    "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?q=80&w=800&auto=format&fit=crop",
    "http://localhost:3000/assets/shirt.png",
    "  /images/local-shirt.webp  ",
])
def test_product_image_accepts_http_https_and_relative_paths(url):
    img = ProductImageCreate(url=url)
    assert img.url == url.strip()


@pytest.mark.parametrize("bad_url", [
    "",
    "   ",
    "/",
    "//evil.example.com/img.png",
    "ftp://example.com/img.png",
    "javascript:alert(1)",
    "images/missing-leading-slash.png",
    "https://",
    "https://example.com/space in url.png",
])
def test_product_image_and_product_create_reject_invalid_urls(bad_url):
    with pytest.raises(ValidationError):
        ProductImageCreate(url=bad_url)
    with pytest.raises(ValidationError):
        ProductCreate(**_valid_product_payload(images=[bad_url]))


def test_product_create_trims_and_enforces_numeric_bounds(db, admin, client_as):
    cat = Category(name="Tops")
    db.add(cat)
    db.commit()

    client = client_as(admin)
    resp = client.post("/api/products", json=_valid_product_payload(
        category_id=cat.id,
        images=["/images/tee.png"],
        lowStockThreshold=10000,
    ))
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["name"] == "Cotton Tee"
    assert body["description"] == "Soft organic cotton t-shirt"
    assert body["brand"] == "Veloce"
    assert body["images"][0]["url"] == "/images/tee.png"

    # Invalid cases
    invalid_cases = [
        {"name": "   "},
        {"description": ""},
        {"brand": "  "},
        {"basePrice": 0},
        {"basePrice": -10},
        {"discountPrice": -1},
        {"basePrice": 100, "discountPrice": 100.01},
        {"lowStockThreshold": -1},
        {"lowStockThreshold": 10001},
        {"weight": 0},
        {"weight": -0.5},
        {"categoryId": 0},
    ]
    for overrides in invalid_cases:
        bad = client.post("/api/products", json=_valid_product_payload(category_id=cat.id, **overrides))
        assert bad.status_code == 422, f"Expected 422 for {overrides}, got {bad.status_code}"


def test_product_update_checks_schema_and_existing_db_row_prices(db, admin, variant, client_as):
    client = client_as(admin)
    product_id = variant.product_id  # base_price=500, discount_price=0

    # Set discount_price to 100 (valid: 100 <= 500)
    ok = client.put(f"/api/products/{product_id}", json={"discountPrice": 100, "status": "active"})
    assert ok.status_code == 200

    # Updating only discountPrice above existing DB basePrice (500) -> 400
    too_high_discount = client.put(f"/api/products/{product_id}", json={"discountPrice": 550})
    assert too_high_discount.status_code == 400

    # Updating only basePrice below existing DB discountPrice (100) -> 400
    too_low_base = client.put(f"/api/products/{product_id}", json={"basePrice": 80})
    assert too_low_base.status_code == 400

    # Updating both basePrice and discountPrice with discount > base -> 422
    both_invalid = client.put(f"/api/products/{product_id}", json={"basePrice": 100, "discountPrice": 150})
    assert both_invalid.status_code == 422

    # Invalid status enum and blank optional strings -> 422
    assert client.put(f"/api/products/{product_id}", json={"status": "archived"}).status_code == 422
    assert client.put(f"/api/products/{product_id}", json={"name": "   "}).status_code == 422
    assert client.put(f"/api/products/{product_id}", json={"dimensions": "  "}).status_code == 422


def test_product_variant_validation(db, admin, variant, client_as):
    client = client_as(admin)
    pid = variant.product_id

    ok = client.post(
        f"/api/products/{pid}/variants",
        json={"sku": "  TEE-L-RED  ", "price": "599.00", "stock": 0, "size": "  L  "},
    )
    assert ok.status_code == 201, ok.text
    assert ok.json()["sku"] == "TEE-L-RED"
    assert ok.json()["size"] == "L"

    for bad in (
        {"sku": "   ", "stock": 1},
        {"sku": "VALID-1", "price": 0, "stock": 1},
        {"sku": "VALID-2", "price": -5, "stock": 1},
        {"sku": "VALID-3", "stock": -1},
    ):
        assert client.post(f"/api/products/{pid}/variants", json=bad).status_code == 422

    for bad_update in (
        {"sku": "  "},
        {"size": "  "},
        {"color": ""},
        {"material": "   "},
        {"price": 0},
        {"stock": -1},
    ):
        assert client.put(f"/api/products/{pid}/variants/{variant.id}", json=bad_update).status_code == 422


# ─── Coupon Validation ────────────────────────────────────────────────────────

def test_coupon_create_and_validate_rules(admin, customer, client_as):
    admin_client = client_as(admin)
    resp = admin_client.post("/api/coupons", json={
        "code": "  welcome10  ",
        "discountType": "percentage",
        "discountValue": 10,
        "minOrderAmount": 0,
        "usageLimit": 1,
    })
    assert resp.status_code == 201, resp.text
    assert resp.json()["code"] == "WELCOME10"

    # Fixed coupon can exceed 100
    fixed_ok = admin_client.post("/api/coupons", json={
        "code": "FLAT250",
        "discountType": "fixed",
        "discountValue": 250,
    })
    assert fixed_ok.status_code == 201

    invalid_coupons = [
        {"code": " A ", "discountType": "percentage", "discountValue": 10},
        {"code": "A" * 51, "discountType": "percentage", "discountValue": 10},
        {"code": "BADPCT", "discountType": "percentage", "discountValue": 100.01},
        {"code": "ZERO", "discountType": "fixed", "discountValue": 0},
        {"code": "NEGMIN", "discountType": "fixed", "discountValue": 10, "minOrderAmount": -1},
        {"code": "BADLIMIT", "discountType": "fixed", "discountValue": 10, "usageLimit": 0},
        {"code": "BADTYPE", "discountType": "bogo", "discountValue": 10},
    ]
    for bad in invalid_coupons:
        assert admin_client.post("/api/coupons", json=bad).status_code == 422, f"Failed for {bad}"

    cust_client = client_as(customer)
    valid_check = cust_client.post("/api/coupons/validate", json={"code": "  welcome10  ", "subtotal": 200})
    assert valid_check.status_code == 200
    assert valid_check.json()["code"] == "WELCOME10"

    assert cust_client.post("/api/coupons/validate", json={"code": "   ", "subtotal": 100}).status_code == 422
    assert cust_client.post("/api/coupons/validate", json={"code": "WELCOME10", "subtotal": -1}).status_code == 422


# ─── Review, Cart, Order, Refund Validation ───────────────────────────────────

def test_review_and_cart_bounds():
    ok = ReviewCreate(product_id=1, rating=5, comment="  Great fit!  ")
    assert ok.comment == "Great fit!"
    assert ReviewCreate(product_id=1, rating=1, comment=None).comment is None

    for bad_rating in (0, 6):
        with pytest.raises(ValidationError):
            ReviewCreate(product_id=1, rating=bad_rating)

    with pytest.raises(ValidationError):
        ReviewCreate(product_id=1, rating=4, comment="   ")

    with pytest.raises(ValidationError):
        CartItemCreate(product_id=1, quantity=0)
    with pytest.raises(ValidationError):
        CartItemUpdate(quantity=-1)
    assert CartItemUpdate(quantity=0).quantity == 0


def test_order_and_admin_enum_and_refund_validation(db, admin, customer, variant, address, client_as):
    # Invalid paymentMethod rejected
    with pytest.raises(ValidationError):
        OrderCreate(shipping_address_id=1, payment_method="crypto")
    assert OrderCreate(shipping_address_id=1, payment_method="razorpay").payment_method == "razorpay"

    # Create an order via API and test admin status enums + refund validation
    cust_client = client_as(customer)
    cust_client.post("/api/cart/items", json={"productId": variant.product_id, "variantId": variant.id, "quantity": 1})
    order = cust_client.post("/api/orders", json={"shippingAddressId": address.id, "paymentMethod": "card"}).json()

    admin_client = client_as(admin)
    assert admin_client.put(f"/api/admin/orders/{order['id']}/status", json={"orderStatus": "invalid"}).status_code == 422
    assert admin_client.put(f"/api/admin/orders/{order['id']}/status", json={"paymentStatus": "unknown"}).status_code == 422
    assert admin_client.put(f"/api/admin/orders/{order['id']}/status", json={"shipmentStatus": "lost"}).status_code == 422

    ok_status = admin_client.put(
        f"/api/admin/orders/{order['id']}/status",
        json={"orderStatus": "processing", "paymentStatus": "paid", "shipmentStatus": "label_created"},
    )
    assert ok_status.status_code == 200

    # Refund schema checks
    with pytest.raises(ValidationError):
        AdminRefundCreate(payment_id=1, amount=Decimal("0"), reason="Late")
    with pytest.raises(ValidationError):
        AdminRefundCreate(payment_id=1, amount=Decimal("10.00"), reason="   ")


# ─── Router Query Parameter Bounds ────────────────────────────────────────────

def test_products_list_query_bounds(db, variant, client_as, customer):
    client = client_as(customer)

    assert client.get("/api/products?page=1&limit=100&sortBy=price&sortOrder=asc").status_code == 200
    assert client.get("/api/products?minPrice=100&maxPrice=100").status_code == 200

    assert client.get("/api/products?page=0").status_code == 422
    assert client.get("/api/products?limit=0").status_code == 422
    assert client.get("/api/products?limit=101").status_code == 422
    assert client.get("/api/products?minPrice=-1").status_code == 422
    assert client.get("/api/products?maxPrice=-0.01").status_code == 422
    assert client.get("/api/products?sortBy=rating").status_code == 422
    assert client.get("/api/products?sortOrder=random").status_code == 422

    bad_range = client.get("/api/products?minPrice=500&maxPrice=100")
    assert bad_range.status_code == 400


def test_admin_orders_and_stats_query_bounds(db, admin, client_as):
    admin_client = client_as(admin)

    assert admin_client.get("/api/admin/orders?page=1&limit=100&status=pending").status_code == 200
    assert admin_client.get("/api/admin/orders?page=0").status_code == 422
    assert admin_client.get("/api/admin/orders?limit=0").status_code == 422
    assert admin_client.get("/api/admin/orders?limit=101").status_code == 422
    assert admin_client.get("/api/admin/orders?status=bogus").status_code == 422

    for valid_range in ("today", "last7days", "last30days", "thisyear"):
        assert admin_client.get(f"/api/admin/stats?rangeType={valid_range}").status_code == 200

    assert admin_client.get("/api/admin/stats?rangeType=alltime").status_code == 422
    assert admin_client.get("/api/admin/stats?rangeType=custom").status_code == 400
