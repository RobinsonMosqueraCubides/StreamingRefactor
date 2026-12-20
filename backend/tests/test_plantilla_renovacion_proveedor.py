import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from main import app
from api.deps import get_current_user
from db.database import Base, get_db


@pytest.mark.asyncio
async def test_plantilla_renovacion_proveedor_autocreate_and_update(client: AsyncClient):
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

        # 1. GET auto-creates renovacion_proveedor template in future tense
        res_list = await client.get("/api/v1/plantillas/")
        assert res_list.status_code == 200
        plantillas = res_list.json()
        renov = next((p for p in plantillas if p["nombre"] == "renovacion_proveedor"), None)
        assert renov is not None
        assert "voy a renovar" in renov["mensaje"]
        assert "{proveedor}" in renov["mensaje"]
        assert "{plataforma}" in renov["mensaje"]
        assert "{usuario}" in renov["mensaje"]
        assert "{fecha_pago}" in renov["mensaje"]
        assert "{fecha_corte}" in renov["mensaje"]

        # 2. PUT updates content and persists on subsequent GET
        updated_msg = "Hola {proveedor}, mañana voy a renovar {plataforma} ({usuario}) el {fecha_pago}. Corte: {fecha_corte}."
        res_put = await client.put(
            f"/api/v1/plantillas/{renov['id']}",
            json={"nombre": "renovacion_proveedor", "mensaje": updated_msg},
        )
        assert res_put.status_code == 200
        assert res_put.json()["mensaje"] == updated_msg

        res_list_after = await client.get("/api/v1/plantillas/")
        assert res_list_after.status_code == 200
        renov_after = next(
            (p for p in res_list_after.json() if p["nombre"] == "renovacion_proveedor"),
            None,
        )
        assert renov_after is not None
        assert renov_after["mensaje"] == updated_msg
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()
