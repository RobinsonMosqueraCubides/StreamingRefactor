from decimal import Decimal
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from main import app
from api.deps import get_current_user
from db.database import Base, get_db
from db.models import Cliente, Proveedor, TipoCliente, EstadoCliente


@pytest.mark.asyncio
async def test_list_clientes_returns_all_over_100_and_orders_by_id(client: AsyncClient):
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

        async with TestSession() as session:
            clientes = []
            for i in range(1, 126):
                if i % 3 == 0:
                    telefono = None
                    username = f"cliente_user_{i}"
                elif i % 3 == 1:
                    telefono = f"+57300{i:07d}"
                    username = None
                else:
                    telefono = f"+57300{i:07d}"
                    username = f"cliente_both_{i}"

                clientes.append(
                    Cliente(
                        nombre=f"Cliente {i:03d}",
                        telefono=telefono,
                        username=username,
                        tipo=TipoCliente.FINAL,
                        estado=EstadoCliente.ACTIVO,
                        dias_gracia_max=3,
                    )
                )
            session.add_all(clientes)
            await session.commit()

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = lambda: {"id": 1, "username": "admin"}

        # Default listing returns all 125 clients ordered by ascending id
        res_all = await client.get("/api/v1/clientes/")
        assert res_all.status_code == 200
        data_all = res_all.json()
        assert len(data_all) == 125
        ids = [c["id"] for c in data_all]
        assert ids == sorted(ids)
        assert [c["nombre"] for c in data_all[100:]] == [f"Cliente {i:03d}" for i in range(101, 126)]

        # Explicit pagination still works
        res_page = await client.get("/api/v1/clientes/?skip=100&limit=10")
        assert res_page.status_code == 200
        data_page = res_page.json()
        assert len(data_page) == 10
        assert [c["id"] for c in data_page] == ids[100:110]
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


@pytest.mark.asyncio
async def test_list_proveedores_returns_all_over_100_and_orders_by_id(client: AsyncClient):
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

        async with TestSession() as session:
            proveedores = [
                Proveedor(
                    nombre=f"Proveedor {i:03d}",
                    telefono=f"+57310{i:07d}",
                    saldo_a_favor=Decimal("0.00"),
                )
                for i in range(1, 106)
            ]
            session.add_all(proveedores)
            await session.commit()

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = lambda: {"id": 1, "username": "admin"}

        # Default listing returns all 105 providers ordered by ascending id
        res_all = await client.get("/api/v1/proveedores/")
        assert res_all.status_code == 200
        data_all = res_all.json()
        assert len(data_all) == 105
        ids = [p["id"] for p in data_all]
        assert ids == sorted(ids)
        assert [p["nombre"] for p in data_all[100:]] == [f"Proveedor {i:03d}" for i in range(101, 106)]

        # Explicit pagination still works
        res_page = await client.get("/api/v1/proveedores/?skip=100&limit=5")
        assert res_page.status_code == 200
        data_page = res_page.json()
        assert len(data_page) == 5
        assert [p["id"] for p in data_page] == ids[100:105]
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()
