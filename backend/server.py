from contextlib import asynccontextmanager
from fastapi import FastAPI, APIRouter
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List
import uuid
from datetime import datetime


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
from lib.db import client, db


async def _ensure_indexes() -> None:
    """Sistem eskiden e-posta tabanlıydı; o dönemden kalma unique 'email' index'i
    hâlâ veritabanında olabilir. Yeni kullanıcı kayıtlarında email alanı hiç
    yazılmadığı için MongoDB bunların hepsini aynı (boş) değer sayıp ilk kayıttan
    sonraki her kaydı sessizce reddeder. Böyle bir index varsa kaldırıyoruz."""
    try:
        existing = await db.users.index_information()
    except Exception:
        return
    for name, info in existing.items():
        keys = dict(info.get("key", []))
        if "email" in keys:
            try:
                await db.users.drop_index(name)
                logger.info("Eski 'email' index kaldırıldı: %s", name)
            except Exception as exc:  # pragma: no cover
                logger.warning("'email' index kaldırılamadı: %s", exc)

    # Katalog/talep hacmi büyüdükçe sorguların yavaşlamaması için temel index'ler.
    # create_index çağrıları idempotent'tir; her başlangıçta tekrar çalıştırmak güvenlidir.
    try:
        await db.products.create_index("sku", unique=True)
        await db.discount_requests.create_index("staff_id")
        await db.discount_requests.create_index("status")
        await db.discount_requests.create_index([("created_at", -1)])
        await db.users.create_index("name")
        await db.audit_log.create_index([("created_at", -1)])
    except Exception as exc:  # pragma: no cover
        logger.warning("Index oluşturulamadı: %s", exc)


# Startup runs before the yield, shutdown after it. Add your own setup/teardown here.
@asynccontextmanager
async def lifespan(app: FastAPI):
    await _ensure_indexes()
    yield
    client.close()


# Create the main app without a prefix
app = FastAPI(lifespan=lifespan)

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Define Models
class StatusCheck(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class StatusCheckCreate(BaseModel):
    client_name: str

# Add your routes to the router instead of directly to app
@api_router.get("/")
async def root():
    return {"message": "Hello World"}

@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.model_dump()
    status_obj = StatusCheck(**status_dict)
    _ = await db.status_checks.insert_one(status_obj.model_dump())
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    status_checks = await db.status_checks.find().to_list(1000)
    return [StatusCheck(**status_check) for status_check in status_checks]

from routers.auth import router as auth_router
from routers.products import router as products_router
from routers.discounts import router as discounts_router
from routers.reports import router as reports_router
from routers.push import router as push_router

api_router.include_router(auth_router)
api_router.include_router(products_router)
api_router.include_router(discounts_router)
api_router.include_router(reports_router)
api_router.include_router(push_router)

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)
