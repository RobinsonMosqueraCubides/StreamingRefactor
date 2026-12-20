from datetime import date, timedelta
from decimal import Decimal
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from main import app
from api.deps import get_current_user
from db.database import Base, get_db
from db.models import (
    Plataforma,
    Proveedor,
    Credencial,
    Cliente,
    CuentaMadre,
    Perfil,
    Venta,
    DetalleVenta,
    EstadoCuenta,
    EstadoPago,
    TipoCliente,
    EstadoCliente,
)


def _create_memory_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
    return engine, session_factory


@pytest.mark.asyncio
async def test_cuentas_madre_perfiles_venta_info_and_perfiles_endpoint(client: AsyncClient):
    engine, TestSession = _create_memory_session()

    async def override_get_db():
        async with TestSession() as session:
            yield session

    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        today = date.today()
        corte_pagado_old = today - timedelta(days=5)
        corte_pagado = today + timedelta(days=12)
        corte_pendiente = today + timedelta(days=2)

        async with TestSession() as session:
            plat = Plataforma(nombre="Netflix")
            prov = Proveedor(nombre="Proveedor Test", telefono="+573001112233", saldo_a_favor=Decimal("0.00"))
            cred = Credencial(email="cuenta1@test.com", password="secret")
            cli_pagado = Cliente(
                nombre="Ana Perez",
                telefono="+573001110001",
                tipo=TipoCliente.FINAL,
                estado=EstadoCliente.ACTIVO,
                dias_gracia_max=3,
            )
            cli_pendiente = Cliente(
                nombre="Luis Gomez",
                telefono="+573001110002",
                tipo=TipoCliente.FINAL,
                estado=EstadoCliente.ACTIVO,
                dias_gracia_max=3,
            )
            session.add_all([plat, prov, cred, cli_pagado, cli_pendiente])
            await session.flush()

            cuenta = CuentaMadre(
                proveedor_id=prov.id,
                credencial_id=cred.id,
                plataforma_id=plat.id,
                max_perfiles=3,
                precio_compra=Decimal("30000.00"),
                fecha_compra=today - timedelta(days=10),
                fecha_vencimiento=today + timedelta(days=20),
                estado=EstadoCuenta.ACTIVA,
            )
            session.add(cuenta)
            await session.flush()

            p1 = Perfil(cuenta_madre_id=cuenta.id, nombre_perfil="Perfil 1", pin="1111", asignado=True)
            p2 = Perfil(cuenta_madre_id=cuenta.id, nombre_perfil="Perfil 2", pin="2222", asignado=True)
            p3 = Perfil(cuenta_madre_id=cuenta.id, nombre_perfil="Perfil 3", pin=None, asignado=False)
            session.add_all([p1, p2, p3])
            await session.flush()

            # Older sale on p1 (should be superseded by newer sale detail with higher id)
            venta_old = Venta(
                cliente_id=cli_pendiente.id,
                fecha_inicio=today - timedelta(days=35),
                fecha_corte=corte_pagado_old,
                monto_total=Decimal("10000.00"),
                estado_pago=EstadoPago.PENDIENTE,
                tipo_venta="PANTALLA",
            )
            venta_pagada = Venta(
                cliente_id=cli_pagado.id,
                fecha_inicio=today - timedelta(days=18),
                fecha_corte=corte_pagado,
                monto_total=Decimal("15000.00"),
                estado_pago=EstadoPago.PAGADO,
                tipo_venta="PANTALLA",
            )
            venta_pendiente = Venta(
                cliente_id=cli_pendiente.id,
                fecha_inicio=today - timedelta(days=28),
                fecha_corte=corte_pendiente,
                monto_total=Decimal("15000.00"),
                estado_pago=EstadoPago.PENDIENTE,
                tipo_venta="PANTALLA",
            )
            session.add_all([venta_old, venta_pagada, venta_pendiente])
            await session.flush()

            det_old = DetalleVenta(
                venta_id=venta_old.id,
                cuenta_madre_id=cuenta.id,
                perfil_id=p1.id,
                tipo_unidad="PANTALLA",
                precio_aplicado=Decimal("10000.00"),
            )
            session.add(det_old)
            await session.flush()

            det_pagado = DetalleVenta(
                venta_id=venta_pagada.id,
                cuenta_madre_id=cuenta.id,
                perfil_id=p1.id,
                tipo_unidad="PANTALLA",
                precio_aplicado=Decimal("15000.00"),
            )
            det_pendiente = DetalleVenta(
                venta_id=venta_pendiente.id,
                cuenta_madre_id=cuenta.id,
                perfil_id=p2.id,
                tipo_unidad="PANTALLA",
                precio_aplicado=Decimal("15000.00"),
            )
            session.add_all([det_pagado, det_pendiente])
            await session.commit()

            cuenta_id = cuenta.id
            venta_pagada_id = venta_pagada.id
            venta_pendiente_id = venta_pendiente.id

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = lambda: {"id": 1, "username": "admin"}

        # 1. Verify GET /api/v1/cuentas_madre/ and GET /api/v1/cuentas_madre/{id}
        res_list = await client.get("/api/v1/cuentas_madre/")
        assert res_list.status_code == 200
        list_data = res_list.json()
        assert len(list_data) == 1

        res_detail = await client.get(f"/api/v1/cuentas_madre/{cuenta_id}")
        assert res_detail.status_code == 200
        detail_data = res_detail.json()

        for payload in (list_data[0], detail_data):
            by_name = {p["nombre_perfil"]: p for p in payload["perfiles"]}

            assert by_name["Perfil 1"]["fecha_corte"] == corte_pagado.isoformat()
            assert by_name["Perfil 1"]["estado_pago"] == "PAGADO"
            assert by_name["Perfil 1"]["cliente_nombre"] == "Ana Perez"
            assert by_name["Perfil 1"]["venta_id"] == venta_pagada_id

            assert by_name["Perfil 2"]["fecha_corte"] == corte_pendiente.isoformat()
            assert by_name["Perfil 2"]["estado_pago"] == "PENDIENTE"
            assert by_name["Perfil 2"]["cliente_nombre"] == "Luis Gomez"
            assert by_name["Perfil 2"]["venta_id"] == venta_pendiente_id

            assert by_name["Perfil 3"]["fecha_corte"] is None
            assert by_name["Perfil 3"]["estado_pago"] is None
            assert by_name["Perfil 3"]["cliente_nombre"] is None
            assert by_name["Perfil 3"]["venta_id"] is None

        # 2. Verify GET /api/v1/perfiles/ does not trigger MissingGreenlet
        res_perfiles = await client.get("/api/v1/perfiles/")
        assert res_perfiles.status_code == 200
        perfiles_data = res_perfiles.json()
        assert len(perfiles_data) == 3
        for p in perfiles_data:
            assert p["fecha_corte"] is None
            assert p["estado_pago"] is None
            assert p["cliente_nombre"] is None
            assert p["venta_id"] is None
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


@pytest.mark.asyncio
async def test_legacy_whole_account_sale_fallback(client: AsyncClient):
    engine, TestSession = _create_memory_session()

    async def override_get_db():
        async with TestSession() as session:
            yield session

    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        today = date.today()
        corte_legacy = today + timedelta(days=15)

        async with TestSession() as session:
            plat = Plataforma(nombre="Max")
            prov = Proveedor(nombre="Proveedor Legacy", telefono="+573009998877", saldo_a_favor=Decimal("0.00"))
            cred = Credencial(email="legacy@test.com", password="secret")
            cli = Cliente(
                nombre="Carlos Legacy",
                telefono="+573009990001",
                tipo=TipoCliente.REVENDEDOR,
                estado=EstadoCliente.ACTIVO,
                dias_gracia_max=3,
            )
            session.add_all([plat, prov, cred, cli])
            await session.flush()

            cuenta = CuentaMadre(
                proveedor_id=prov.id,
                credencial_id=cred.id,
                plataforma_id=plat.id,
                max_perfiles=3,
                precio_compra=Decimal("25000.00"),
                fecha_compra=today - timedelta(days=15),
                fecha_vencimiento=today + timedelta(days=15),
                estado=EstadoCuenta.ACTIVA,
            )
            session.add(cuenta)
            await session.flush()

            p1 = Perfil(cuenta_madre_id=cuenta.id, nombre_perfil="Perfil 1", pin="1010", asignado=True)
            p2 = Perfil(cuenta_madre_id=cuenta.id, nombre_perfil="Perfil 2", pin="2020", asignado=True)
            p3 = Perfil(cuenta_madre_id=cuenta.id, nombre_perfil="Perfil 3", pin=None, asignado=False)
            session.add_all([p1, p2, p3])
            await session.flush()

            venta_legacy = Venta(
                cliente_id=cli.id,
                fecha_inicio=today - timedelta(days=15),
                fecha_corte=corte_legacy,
                monto_total=Decimal("40000.00"),
                estado_pago=EstadoPago.PAGO_PARCIAL,
                tipo_venta="CUENTA",
            )
            session.add(venta_legacy)
            await session.flush()

            det_legacy = DetalleVenta(
                venta_id=venta_legacy.id,
                cuenta_madre_id=cuenta.id,
                perfil_id=None,
                tipo_unidad="CUENTA",
                precio_aplicado=Decimal("40000.00"),
            )
            session.add(det_legacy)
            await session.commit()

            cuenta_id = cuenta.id
            venta_legacy_id = venta_legacy.id

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_user] = lambda: {"id": 1, "username": "admin"}

        res_list = await client.get("/api/v1/cuentas_madre/")
        assert res_list.status_code == 200
        res_detail = await client.get(f"/api/v1/cuentas_madre/{cuenta_id}")
        assert res_detail.status_code == 200

        for payload in (res_list.json()[0], res_detail.json()):
            by_name = {p["nombre_perfil"]: p for p in payload["perfiles"]}
            for nombre in ("Perfil 1", "Perfil 2"):
                assert by_name[nombre]["fecha_corte"] == corte_legacy.isoformat()
                assert by_name[nombre]["estado_pago"] == "PAGO_PARCIAL"
                assert by_name[nombre]["cliente_nombre"] == "Carlos Legacy"
                assert by_name[nombre]["venta_id"] == venta_legacy_id

            assert by_name["Perfil 3"]["fecha_corte"] is None
            assert by_name["Perfil 3"]["estado_pago"] is None
            assert by_name["Perfil 3"]["cliente_nombre"] is None
            assert by_name["Perfil 3"]["venta_id"] is None
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()
