"""Validación de precios de cultivos para el flujo Bronce -> Plata -> Oro."""
import io
import json
import os
import time
import unicodedata
import zipfile
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.robotparser import RobotFileParser

import pandas as pd

from . import config as cfg

CATALOG = Path(__file__).resolve().parents[1] / "frontend" / "src" / "data" / "referenceCatalog.json"
REQUIRED = {
    "fecha", "cultivo", "region", "precio", "moneda", "unidad",
    "fuente", "fuente_url", "licencia", "periodicidad",
}
FAOSTAT_URL = "https://bulks-faostat.fao.org/production/Prices_E_All_Data_(Normalized).zip"
FAOSTAT_ROBOTS_URL = "https://bulks-faostat.fao.org/robots.txt"
USER_AGENT = "TrustedDataLab-Clima/1.0 (academic data integration)"
REQUEST_PAUSE_SECONDS = 1
REQUEST_RETRIES = 2
FAOSTAT_LICENSE = "CC BY 4.0 · FAO statistical database terms; attribution required; no commercial promotion"
CROP_ITEMS = {
    "Zanahoria": [("Carrots and turnips", "grupo combinado")],
    "Cebolla": [("Onions and shallots, dry (excluding dehydrated)", "grupo combinado")],
    "Zarzamora": [],
    "Maíz": [("Maize (corn)", "categoría FAOSTAT")],
    "Tomate": [("Tomatoes", "categoría FAOSTAT")],
    "Aguacate": [("Avocados", "categoría FAOSTAT")],
    "Limón": [("Lemons and limes", "grupo combinado")],
    "Fresa": [("Strawberries", "categoría FAOSTAT")],
    "Chile Jalapeño": [("Chillies and peppers, green (Capsicum spp. and Pimenta spp.)", "proxy: chile verde genérico")],
    "Papa": [("Potatoes", "categoría FAOSTAT")],
    "Pepino": [("Cucumbers and gherkins", "grupo combinado")],
    "Brócoli": [("Cauliflowers and broccoli", "grupo combinado")],
    "Mango": [("Mangoes, guavas and mangosteens", "grupo combinado")],
    "Plátano": [
        ("Plantains", "categoría FAOSTAT"),
        ("Plantains and cooking bananas", "proxy: plátanos y bananas de cocción"),
    ],
    "Calabacita": [("Pumpkins, squash and gourds", "proxy: calabazas y cucurbitáceas")],
    "Uva": [("Grapes", "categoría FAOSTAT")],
    "Coco": [("Coconuts, in shell", "categoría FAOSTAT")],
    "Papaya": [("Papayas", "categoría FAOSTAT")],
    "Sandía": [("Watermelons", "categoría FAOSTAT")],
    "Melón": [("Cantaloupes and other melons", "grupo combinado")],
    "Chile verde": [("Chillies and peppers, green (Capsicum spp. and Pimenta spp.)", "categoría genérica; no identifica variedad")],
}


def _normalizar(valor):
    return unicodedata.normalize("NFD", str(valor)).encode("ascii", "ignore").decode("ascii").lower().strip()


def _region_americana(valor):
    region = _normalizar(valor)
    if "colima" in region:
        return "Colima"
    if region in {"mexico", "mexico, mx"} or region.endswith(", mexico"):
        return "México"
    paises = {
        "antigua and barbuda", "argentina", "bahamas", "barbados", "belize", "belice",
        "bolivia", "bolivia (plurinational state of)", "brasil", "brazil", "canada",
        "chile", "colombia", "costa rica", "cuba", "dominica", "dominican republic",
        "ecuador", "el salvador", "grenada", "guatemala", "guyana", "haiti", "honduras",
        "jamaica", "mexico", "nicaragua", "panama", "paraguay", "peru",
        "saint kitts and nevis", "saint lucia", "saint vincent and the grenadines",
        "suriname", "trinidad and tobago", "uruguay",
        "united states of america", "venezuela", "venezuela (bolivarian republic of)",
    }
    return "América" if region in paises else None


def _urlopen_with_retry(request, timeout):
    for attempt in range(REQUEST_RETRIES + 1):
        try:
            return urlopen(request, timeout=timeout)
        except HTTPError as error:
            retry_after = error.headers.get("Retry-After", "")
            retryable = error.code in {500, 502, 503, 504} or (
                error.code == 429 and retry_after.isdigit()
            )
            if not retryable or attempt == REQUEST_RETRIES:
                raise
            time.sleep(max(1, int(retry_after)) if error.code == 429 else 2 ** attempt)
        except (URLError, TimeoutError):
            if attempt == REQUEST_RETRIES:
                raise
            time.sleep(2 ** attempt)


def capturar_faostat(dir_bronce):
    robots = RobotFileParser()
    robots.set_url(FAOSTAT_ROBOTS_URL)
    robots_request = Request(FAOSTAT_ROBOTS_URL, headers={"User-Agent": USER_AGENT})
    with _urlopen_with_retry(robots_request, timeout=15) as response:
        robots.parse(response.read().decode("utf-8", errors="replace").splitlines())
    if not robots.can_fetch(USER_AGENT, FAOSTAT_URL):
        raise PermissionError(f"robots.txt no permite descargar {FAOSTAT_URL}")
    time.sleep(REQUEST_PAUSE_SECONDS)
    request = Request(
        FAOSTAT_URL,
        headers={"User-Agent": USER_AGENT, "Accept": "application/zip"},
    )
    with _urlopen_with_retry(request, timeout=60) as response:
        archive_bytes = response.read()
    capture_date = datetime.now()
    raw_dir = Path(dir_bronce) / "faostat" / capture_date.strftime("%Y") / capture_date.strftime("%m")
    raw_dir.mkdir(parents=True, exist_ok=True)
    raw_path = raw_dir / f"Prices_E_All_Data_Normalized_{capture_date:%Y%m%d}.zip"
    raw_path.write_bytes(archive_bytes)

    item_to_crops = {}
    for crop, mappings in CROP_ITEMS.items():
        for rank, (item, match_type) in enumerate(mappings):
            item_to_crops.setdefault(item, []).append((crop, match_type, rank))

    selected = []
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        csv_name = next((name for name in archive.namelist() if name.endswith(".csv")), None)
        if not csv_name:
            raise ValueError("El archivo FAOSTAT no contiene CSV")
        with archive.open(csv_name) as stream:
            chunks = pd.read_csv(
                stream,
                usecols=["Area", "Item", "Element", "Year", "Unit", "Value", "Flag"],
                chunksize=200_000,
                low_memory=False,
            )
            for chunk in chunks:
                eligible = chunk[
                    chunk["Element"].eq("Producer Price (USD/tonne)")
                    & chunk["Item"].isin(item_to_crops)
                    & chunk["Area"].map(_region_americana).notna()
                    & chunk["Value"].notna()
                ]
                if eligible.empty:
                    continue
                for row in eligible.itertuples(index=False):
                    for crop, match_type, rank in item_to_crops[row.Item]:
                        selected.append({
                            "area": row.Area,
                            "year": int(row.Year),
                            "item": row.Item,
                            "rank": rank,
                            "cultivo": crop,
                            "tipo_coincidencia": match_type,
                            "precio": row.Value,
                            "bandera_fao": row.Flag,
                        })

    if not selected:
        raise ValueError("FAOSTAT no devolvió observaciones Producer Price (USD/tonne) para los cultivos mapeados")
    data = pd.DataFrame(selected).sort_values(["rank", "area", "cultivo", "year"])
    data = data.drop_duplicates(["area", "cultivo", "year"], keep="first")
    normalized = pd.DataFrame({
        "fecha": data["year"].astype(str) + "-01-01",
        "cultivo": data["cultivo"],
        "region": data["area"],
        "precio": pd.to_numeric(data["precio"], errors="coerce"),
        "moneda": "USD",
        "unidad": "tonne",
        "fuente": "FAOSTAT · Producer Prices",
        "fuente_url": FAOSTAT_URL,
        "licencia": FAOSTAT_LICENSE,
        "periodicidad": "anual",
        "item_fuente": data["item"],
        "tipo_coincidencia": data["tipo_coincidencia"],
        "bandera_fao": data["bandera_fao"],
        "fecha_ingesta": capture_date.isoformat(timespec="seconds"),
    })
    bronze_path = Path(dir_bronce) / "precios_agricolas.csv"
    normalized.to_csv(bronze_path, index=False, encoding="utf-8")
    return {
        "estado": "capturado",
        "archivo_bruto": str(raw_path),
        "archivo_normalizado": str(bronze_path),
        "registros": len(normalized),
        "periodo": [int(data["year"].min()), int(data["year"].max())],
    }


def procesar(dir_bronce=None, dir_plata=None, dir_oro=None, dir_cuarentena=None, log=print, offline=False):
    bronze_dir = Path(dir_bronce or cfg.DIR_BRONCE)
    bronce = bronze_dir / "precios_agricolas.csv"
    capture = None
    refresh = os.environ.get("FAOSTAT_REFRESH") == "1"
    expired = bronce.exists() and (datetime.now().timestamp() - bronce.stat().st_mtime) > 30 * 24 * 60 * 60
    if offline and not bronce.exists():
        log("[precios] modo offline: sin Bronze local; captura FAOSTAT omitida")
        return {"estado": "omitido_offline", "registros": 0}
    if not offline and (refresh or not bronce.exists() or expired):
        try:
            capture = capturar_faostat(bronze_dir)
            log(f"[precios] FAOSTAT capturado: {capture['registros']} filas · {capture['periodo']}")
        except (URLError, TimeoutError, OSError, PermissionError) as error:
            if not bronce.exists():
                log(f"[precios] FAOSTAT no disponible; precios pendientes: {error}")
                return {"estado": "error", "registros": 0, "error": str(error)}
            capture = {"estado": "cache_local", "error": str(error)}
            log(f"[precios] FAOSTAT no disponible; se conserva Bronze local: {error}")

    data = pd.read_csv(bronce)
    missing = REQUIRED - set(data.columns)
    if missing:
        raise ValueError(f"Esquema de precios Bronze incompleto: faltan {sorted(missing)}")
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    valid_crops = set(catalog["crops"])
    data["fecha"] = pd.to_datetime(data["fecha"], errors="coerce")
    data["precio"] = pd.to_numeric(data["precio"], errors="coerce")
    data["region_key"] = data["region"].map(_region_americana)

    reasons = [[] for _ in range(len(data))]
    for column in ("cultivo", "moneda", "unidad", "fuente", "fuente_url", "licencia"):
        empty = data[column].isna() | data[column].astype(str).str.strip().eq("")
        for index in data.index[empty]:
            reasons[index].append(f"{column}: faltante")
    for index, row in data.iterrows():
        if row["cultivo"] not in valid_crops:
            reasons[index].append("cultivo: fuera del catálogo de 21")
        if row["region_key"] is None:
            reasons[index].append("region: fuera de América/México/Colima")
        if pd.isna(row["fecha"]) or row["fecha"] > pd.Timestamp.now():
            reasons[index].append("fecha: inválida o futura")
        if pd.isna(row["precio"]) or row["precio"] < 0:
            reasons[index].append("precio: debe ser numérico y no negativo")
        if row["moneda"] != "USD":
            reasons[index].append("moneda: solo series comparables USD")
        if row["periodicidad"] not in {"anual", "mensual"}:
            reasons[index].append("periodicidad: debe ser anual o mensual")
        if not str(row["fuente_url"]).startswith("https://"):
            reasons[index].append("fuente_url: se requiere HTTPS")
        if "dias_cosecha_estimados" in data.columns:
            days = pd.to_numeric(row["dias_cosecha_estimados"], errors="coerce")
            source = row.get("fuente_cosecha")
            if pd.notna(days) and (days <= 0 or pd.isna(source) or not str(source).strip()):
                reasons[index].append("cosecha: estimación requiere días positivos y fuente")

    invalid_mask = pd.Series([bool(item) for item in reasons], index=data.index)
    quarantine = data.loc[invalid_mask].copy()
    quarantine["motivo_rechazo"] = [" | ".join(reasons[index]) for index in quarantine.index]
    quarantine["fecha_rechazo"] = datetime.now().isoformat(timespec="seconds")
    if not quarantine.empty:
        quarantine_dir = Path(dir_cuarentena or cfg.DIR_CUARENTENA)
        quarantine_dir.mkdir(parents=True, exist_ok=True)
        quarantine.to_csv(
            quarantine_dir / f"precios_{datetime.now():%Y%m%d_%H%M%S}.csv",
            index=False,
            encoding="utf-8",
        )

    approved = data.loc[~invalid_mask].copy()
    approved["fecha"] = approved["fecha"].dt.strftime("%Y-%m-%d")
    plata_path = Path(dir_plata or cfg.DIR_PLATA) / "precios_agricolas.csv"
    oro_path = Path(dir_oro or cfg.DIR_ORO) / "precios_agricolas.csv"
    plata_path.parent.mkdir(parents=True, exist_ok=True)
    oro_path.parent.mkdir(parents=True, exist_ok=True)
    approved.to_csv(plata_path, index=False, encoding="utf-8")
    approved.to_csv(oro_path, index=False, encoding="utf-8")
    report = {
        "estado": "disponible" if not approved.empty else "sin_registros_validos",
        "captura": capture,
        "registros_bronce": len(data),
        "registros_plata_oro": len(approved),
        "registros_cuarentena": len(quarantine),
        "catalogo": [
            {
                "cultivo": crop,
                "mapeos": [
                    {"item_faostat": item, "tipo_coincidencia": match_type}
                    for item, match_type in mappings
                ],
                "sin_item_directo": not mappings,
                "paises_con_datos": sorted(
                    approved.loc[approved["cultivo"].eq(crop), "region"].dropna().unique().tolist()
                ),
            }
            for crop, mappings in CROP_ITEMS.items()
        ],
        "periodo_faostat": [int(approved["fecha"].str.slice(0, 4).min()), int(approved["fecha"].str.slice(0, 4).max())] if not approved.empty else None,
    }
    (plata_path.parent / "reporte_precios.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8",
    )
    log(
        f"[precios] Bronze={len(data)} · Plata/Oro={len(approved)} · "
        f"cuarentena={len(quarantine)}"
    )
    return report
