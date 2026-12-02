"""
Products router — CRUD, variants, images.
"""
import re
import time
from decimal import Decimal
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload, selectinload
from database import get_db
from dependencies import get_current_user, require_admin
from models import Product, ProductVariant, ProductImage, InventoryLog, User
from schemas import (
    ProductCreate, ProductUpdate, ProductOut, ProductListResponse,
    ProductVariantCreate, ProductVariantUpdate, ProductVariantOut,
    ProductImageCreate, ProductImageOut, MessageResponse,
)

router = APIRouter(prefix="/api/products", tags=["Products"])


def _reject_null_fields(update_data: dict, fields: tuple[str, ...]) -> None:
    for field in fields:
        if field in update_data and update_data[field] is None:
            raise HTTPException(status_code=400, detail=f"{field} cannot be null")


def slugify(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"\s+", "-", text)
    text = re.sub(r"[^\w\-]", "", text)
    text = re.sub(r"\-\-+", "-", text)
    text = text.strip("-")
    return text


# ─── List Products ───────────────────────────────────────────────────────────
@router.get("", response_model=ProductListResponse)
def list_products(
    search: Optional[str] = Query(None, max_length=200),
    category_id: Optional[int] = Query(None, alias="categoryId", ge=1),
    min_price: Optional[float] = Query(None, alias="minPrice", ge=0, allow_inf_nan=False),
    max_price: Optional[float] = Query(None, alias="maxPrice", ge=0, allow_inf_nan=False),
    sort_by: Literal["createdAt", "price"] = Query("createdAt", alias="sortBy"),
    sort_order: Literal["asc", "desc"] = Query("desc", alias="sortOrder"),
    page: int = Query(1, ge=1),
    limit: int = Query(12, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(status_code=400, detail="minPrice cannot be greater than maxPrice")

    query = db.query(Product).filter(Product.status == "active")

    cleaned_search = search.strip() if search else None
    if cleaned_search:
        like = f"%{cleaned_search}%"
        query = query.filter(
            (Product.name.ilike(like)) |
            (Product.description.ilike(like)) |
            (Product.brand.ilike(like))
        )

    if category_id:
        query = query.filter(Product.category_id == category_id)

    if min_price is not None:
        query = query.filter(Product.base_price >= min_price)
    if max_price is not None:
        query = query.filter(Product.base_price <= max_price)

    if sort_by == "price":
        order_col = Product.base_price.asc() if sort_order == "asc" else Product.base_price.desc()
    else:
        order_col = Product.created_at.asc() if sort_order == "asc" else Product.created_at.desc()

    total = query.count()
    skip = (page - 1) * limit
    products = (
        query.options(selectinload(Product.images), selectinload(Product.category), selectinload(Product.variants))
        .order_by(order_col)
        .offset(skip)
        .limit(limit)
        .all()
    )

    return ProductListResponse(
        products=products,
        page=page,
        limit=limit,
        total_pages=(total + limit - 1) // limit,
        total_products=total,
    )


# ─── Get Product by Slug ─────────────────────────────────────────────────────
@router.get("/slug/{slug}", response_model=ProductOut)
def get_product_by_slug(slug: str, db: Session = Depends(get_db)):
    """Lookup a product by its URL-friendly slug. Useful for SEO-friendly routing."""
    product = (
        db.query(Product)
        .options(selectinload(Product.images), selectinload(Product.category), selectinload(Product.variants))
        .filter(Product.slug == slug, Product.status == "active")
        .first()
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


# ─── Get Product Detail ─────────────────────────────────────────────────────
@router.get("/{product_id}", response_model=ProductOut)
def get_product(product_id: str, db: Session = Depends(get_db)):
    """Lookup a product by numeric ID or slug."""
    try:
        pid = int(product_id)
        product = (
            db.query(Product)
            .options(selectinload(Product.images), selectinload(Product.category), selectinload(Product.variants))
            .filter(Product.id == pid, Product.status == "active")
            .first()
        )
    except ValueError:
        # Treat as slug fallback
        product = (
            db.query(Product)
            .options(selectinload(Product.images), selectinload(Product.category), selectinload(Product.variants))
            .filter(Product.slug == product_id, Product.status == "active")
            .first()
        )

    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    return product



# ─── Create Product ──────────────────────────────────────────────────────────
@router.post("", response_model=ProductOut, status_code=201)
def create_product(
    data: ProductCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    slug = slugify(data.name) or f"product-{int(time.time())}"
    existing = db.query(Product).filter(Product.slug == slug).first()
    final_slug = f"{slug}-{int(time.time())}" if existing else slug

    product = Product(
        name=data.name,
        slug=final_slug,
        description=data.description,
        brand=data.brand,
        base_price=data.base_price,
        discount_price=data.discount_price,
        category_id=data.category_id,
        low_stock_threshold=data.low_stock_threshold,
        weight=data.weight,
        dimensions=data.dimensions,
        status="active",
    )
    db.add(product)
    db.flush()

    if data.images:
        for url in data.images:
            db.add(ProductImage(product_id=product.id, url=url))

    if data.variants:
        for v in data.variants:
            variant = ProductVariant(
                product_id=product.id,
                sku=v.sku,
                price=v.price,
                stock=v.stock,
                size=v.size,
                color=v.color,
                material=v.material,
            )
            db.add(variant)
            db.flush()

            db.add(InventoryLog(
                product_id=product.id,
                variant_id=variant.id,
                previous_quantity=0,
                new_quantity=variant.stock,
                change_amount=variant.stock,
                reason="manual_adjustment",
                updated_by=f"admin_{user.id}",
            ))

    db.commit()
    db.refresh(product)
    return product


# ─── Update Product ──────────────────────────────────────────────────────────
@router.put("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    data: ProductUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    update_data = data.model_dump(exclude_unset=True)
    _reject_null_fields(
        update_data,
        (
            "name", "description", "brand", "base_price",
            "discount_price", "category_id", "low_stock_threshold", "status",
        ),
    )

    new_base_price = Decimal(str(update_data.get("base_price", product.base_price)))
    new_discount_price = Decimal(str(update_data.get("discount_price", product.discount_price)))
    if new_discount_price > new_base_price:
        raise HTTPException(status_code=400, detail="Discount price cannot exceed base price")

    if "name" in update_data:
        new_slug = slugify(update_data["name"]) or f"product-{product_id}-{int(time.time())}"
        # Check slug uniqueness (exclude the current product)
        slug_conflict = db.query(Product).filter(
            Product.slug == new_slug, Product.id != product_id
        ).first()
        if slug_conflict:
            # Append timestamp to make it unique
            new_slug = f"{new_slug}-{int(time.time())}"
        update_data["slug"] = new_slug

    for key, value in update_data.items():
        setattr(product, key, value)

    db.commit()
    db.refresh(product)
    return product


# ─── Delete (Soft) Product ───────────────────────────────────────────────────
@router.delete("/{product_id}", response_model=MessageResponse)
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    product.status = "disabled"
    db.commit()
    return {"message": "Product successfully disabled"}


# ─── Add Variant ─────────────────────────────────────────────────────────────
@router.post("/{product_id}/variants", response_model=ProductVariantOut, status_code=201)
def add_variant(
    product_id: int,
    data: ProductVariantCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    existing = db.query(ProductVariant).filter(ProductVariant.sku == data.sku).first()
    if existing:
        raise HTTPException(status_code=400, detail="SKU code already exists")

    variant = ProductVariant(
        product_id=product_id,
        sku=data.sku,
        price=data.price,
        stock=data.stock,
        size=data.size,
        color=data.color,
        material=data.material,
    )
    db.add(variant)
    db.flush()

    db.add(InventoryLog(
        product_id=product_id,
        variant_id=variant.id,
        previous_quantity=0,
        new_quantity=variant.stock,
        change_amount=variant.stock,
        reason="manual_adjustment",
        updated_by=f"admin_{user.id}",
    ))

    db.commit()
    db.refresh(variant)
    return variant


# ─── Update Variant ──────────────────────────────────────────────────────────
@router.put("/{product_id}/variants/{variant_id}", response_model=ProductVariantOut)
def update_variant(
    product_id: int,
    variant_id: int,
    data: ProductVariantUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    variant = db.query(ProductVariant).filter(
        ProductVariant.id == variant_id, ProductVariant.product_id == product_id
    ).first()
    if not variant:
        raise HTTPException(status_code=404, detail="Variant not found")

    update_data = data.model_dump(exclude_unset=True)
    _reject_null_fields(update_data, ("sku", "stock"))

    if "sku" in update_data and update_data["sku"] != variant.sku:
        sku_exists = db.query(ProductVariant).filter(ProductVariant.sku == update_data["sku"]).first()
        if sku_exists:
            raise HTTPException(status_code=400, detail="SKU already in use")

    if "stock" in update_data and update_data["stock"] != variant.stock:
        db.add(InventoryLog(
            product_id=product_id,
            variant_id=variant_id,
            previous_quantity=variant.stock,
            new_quantity=update_data["stock"],
            change_amount=update_data["stock"] - variant.stock,
            reason="manual_adjustment",
            updated_by=f"admin_{user.id}",
        ))

    for key, value in update_data.items():
        setattr(variant, key, value)

    db.commit()
    db.refresh(variant)
    return variant


# ─── Delete Variant ──────────────────────────────────────────────────────────
@router.delete("/{product_id}/variants/{variant_id}", response_model=MessageResponse)
def delete_variant(
    product_id: int,
    variant_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    variant = db.query(ProductVariant).filter(
        ProductVariant.id == variant_id, ProductVariant.product_id == product_id
    ).first()
    if not variant:
        raise HTTPException(status_code=404, detail="Variant not found")

    db.delete(variant)
    db.commit()
    return {"message": "Variant deleted successfully"}


# ─── Add Image ───────────────────────────────────────────────────────────────
@router.post("/{product_id}/images", response_model=ProductImageOut, status_code=201)
def add_image(
    product_id: int,
    data: ProductImageCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    image = ProductImage(product_id=product_id, url=data.url)
    db.add(image)
    db.commit()
    db.refresh(image)
    return image


# ─── Delete Image ────────────────────────────────────────────────────────────
@router.delete("/{product_id}/images/{image_id}", response_model=MessageResponse)
def delete_image(
    product_id: int,
    image_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    image = db.query(ProductImage).filter(
        ProductImage.id == image_id, ProductImage.product_id == product_id
    ).first()
    if not image:
        raise HTTPException(status_code=404, detail="Image not found")

    db.delete(image)
    db.commit()
    return {"message": "Image deleted successfully"}
