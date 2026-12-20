import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.deps import get_current_user
from db.database import Base, get_db
from main import app


@pytest.mark.asyncio
async def test_proveedor_observaciones_crud_and_normalization(client: AsyncClient):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    TestSession = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )

    async def override_get_db():
        async with TestSession() as session:
            yield session

    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = lambda: {"id": 1, "username": "admin"}

        # 1. POST con observaciones multilínea -> HTTP 201
        obs_inicial = "Horario de atención 9am-8pm\nPaga por Nequi"
        res_create = await client.post(
            "/api/v1/proveedores/",
            json={
                "nombre": "Proveedor Obs",
                "telefono": "+573001112233",
                "saldo_a_favor": "0.00",
                "observaciones": obs_inicial,
                "enlaces": [],
            },
        )
        assert res_create.status_code == 201
        created = res_create.json()
        assert created["observaciones"] == obs_inicial
        proveedor_id = created["id"]

        # 2. GET /api/v1/proveedores/ y GET /api/v1/proveedores/{id}
        res_list = await client.get("/api/v1/proveedores/")
        assert res_list.status_code == 200
        items = res_list.json()
        found = next(p for p in items if p["id"] == proveedor_id)
        assert found["observaciones"] == obs_inicial

        res_detail = await client.get(f"/api/v1/proveedores/{proveedor_id}")
        assert res_detail.status_code == 200
        assert res_detail.json()["observaciones"] == obs_inicial

        # 3. PUT actualizando a nuevo texto y luego a "" (normaliza a None)
        obs_actualizada = "Atiende solo por Telegram"
        res_update = await client.put(
            f"/api/v1/proveedores/{proveedor_id}",
            json={
                "nombre": "Proveedor Obs",
                "telefono": "+573001112233",
                "saldo_a_favor": "0.00",
                "observaciones": f"  {obs_actualizada}  ",
                "enlaces": [],
            },
        )
        assert res_update.status_code == 200
        assert res_update.json()["observaciones"] == obs_actualizada

        res_clear = await client.put(
            f"/api/v1/proveedores/{proveedor_id}",
            json={
                "nombre": "Proveedor Obs",
                "telefono": "+573001112233",
                "saldo_a_favor": "0.00",
                "observaciones": "",
                "enlaces": [],
            },
        )
        assert res_clear.status_code == 200
        assert res_clear.json()["observaciones"] is None

        res_detail_cleared = await client.get(f"/api/v1/proveedores/{proveedor_id}")
        assert res_detail_cleared.status_code == 200
        assert res_detail_cleared.json()["observaciones"] is None

        # 4. POST omitiendo observaciones -> HTTP 201 con observaciones is None
        res_compat = await client.post(
            "/api/v1/proveedores/",
            json={
                "nombre": "Proveedor Sin Obs",
                "telefono": "+573009998877",
                "saldo_a_favor": "0.00",
                "enlaces": [],
            },
        )
        assert res_compat.status_code == 201
        compat_data = res_compat.json()
        assert compat_data["observaciones"] is None
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()
