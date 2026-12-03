import json
import shutil
import unicodedata
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parents[1]
DIARIO = RAIZ / "data" / "oro" / "clima_oro_diario.csv"
MENSUAL = RAIZ / "data" / "oro" / "clima_oro_mensual.csv"
LINaje = RAIZ / "data" / "oro" / "reporte_linaje.json"
PLATA = RAIZ / "data" / "plata" / "reporte_puerta_calidad.json"
PSP = RAIZ / "calidad" / "psp_metricas.json"
DESTINO = RAIZ / "frontend" / "public" / "data" / "observatorio.json"
CATALOGO = RAIZ / "frontend" / "src" / "data" / "referenceCatalog.json"
PRECIOS_ORO = RAIZ / "data" / "oro" / "precios_agricolas.csv"
REPORTE_PRECIOS = RAIZ / "data" / "plata" / "reporte_precios.json"


def _normalizar(valor):
    return unicodedata.normalize("NFD", str(valor)).encode("ascii", "ignore").decode("ascii").lower().strip()


def _region_americana(valor):
    region = _normalizar(valor)
    if "colima" in region:
        return "Colima"
    if region in {"mexico", "mexico, mx"} or region.endswith(", mexico"):
        return "México"
    paises = {
        "argentina", "belice", "bolivia", "brasil", "canada", "chile", "colombia",
        "costa rica", "cuba", "ecuador", "el salvador", "estados unidos", "guatemala",
        "guyana", "haiti", "honduras", "jamaica", "mexico", "nicaragua", "panama",
        "paraguay", "peru", "republica dominicana", "surinam", "uruguay", "venezuela",
        "america", "america del norte", "america central", "america del sur",
    }
    return "América" if region in paises else None


def _proyeccion_estacional(historial, dias, fecha_base):
    if len(historial) < 60:
        return None
    y = np.asarray([item["precio"] for item in historial], dtype=float)
    x = np.arange(len(y), dtype=float)
    slope, intercept = np.polyfit(x, y, 1)
    trend = intercept + slope * x
    months = np.asarray([int(item["periodo"][5:7]) for item in historial])
    residuals = y - trend
    seasonal = {month: float(residuals[months == month].mean()) for month in range(1, 13)}
    seasonal_mean = float(np.mean(list(seasonal.values())))
    seasonal = {month: value - seasonal_mean for month, value in seasonal.items()}
    errors = y - (trend + np.asarray([seasonal[month] for month in months]))
    sigma = float(np.std(errors, ddof=1)) if len(errors) > 1 else 0.0
    sxx = float(np.sum((x - x.mean()) ** 2))
    target_date = fecha_base + timedelta(days=dias)
    last_period = pd.Period(historial[-1]["periodo"], freq="M")
    target_period = pd.Period(target_date.strftime("%Y-%m"), freq="M")
    month_offset = max(0, target_period.ordinal - last_period.ordinal)
    prediction = intercept + slope * (len(y) - 1 + month_offset) + seasonal[target_date.month]
    if not np.isfinite(prediction) or prediction < 0:
        return None
    leverage = 1 + (1 / len(y)) + ((len(y) - 1 + month_offset - x.mean()) ** 2 / sxx if sxx else 0)
    margin = 1.96 * sigma * np.sqrt(leverage)
    return {
        "fecha_objetivo": target_date.isoformat(),
        "dias": int(dias),
        "estimado": round(float(prediction), 4),
        "limite_inferior_95": round(max(0.0, float(prediction - margin)), 4),
        "limite_superior_95": round(float(prediction + margin), 4),
    }


def _proyeccion_anual(historial, target_year):
    if len(historial) < 5:
        return None
    fitted = historial[-10:]
    years = np.asarray([int(item["periodo"]) for item in fitted], dtype=float)
    values = np.asarray([item["precio"] for item in fitted], dtype=float)
    x = years - years[0]
    slope, intercept = np.polyfit(x, values, 1)
    residuals = values - (intercept + slope * x)
    sigma = float(np.std(residuals, ddof=1)) if len(values) > 1 else 0.0
    target_x = target_year - years[0]
    estimate = intercept + slope * target_x
    if not np.isfinite(estimate) or estimate < 0:
        return None
    sxx = float(np.sum((x - x.mean()) ** 2))
    leverage = 1 + (1 / len(values)) + ((target_x - x.mean()) ** 2 / sxx if sxx else 0)
    margin = 1.96 * sigma * np.sqrt(leverage)
    return {
        "fecha_objetivo": str(int(target_year)),
        "dias": None,
        "estimado": round(float(estimate), 4),
        "limite_inferior_95": round(max(0.0, float(estimate - margin)), 4),
        "limite_superior_95": round(float(estimate + margin), 4),
        "tipo": "proyeccion",
    }


def _puente_y_proyeccion_anual(historial, target_year):
    observados = [
        item for item in historial
        if 2016 <= int(item["periodo"]) <= 2026
    ]
    if len(observados) < 5:
        return [], None

    ultimo_anio = max(int(item["periodo"]) for item in observados)
    puente = []
    for year in range(ultimo_anio + 1, 2027):
        estimate = _proyeccion_anual(observados, year)
        if estimate:
            estimate["tipo"] = "puente_estimado"
            puente.append(estimate)
    forecast = _proyeccion_anual(observados, target_year)
    if forecast:
        forecast["tipo"] = "proyeccion"
    return puente, forecast


def exportar_precios_cultivos():
    price_report = json.loads(REPORTE_PRECIOS.read_text(encoding="utf-8")) if REPORTE_PRECIOS.exists() else {}
    catalog = json.loads(CATALOGO.read_text(encoding="utf-8"))
    commercial_references = {
        crop: {
            "commercialPresentation": values.get("commercialPresentation"),
            "minimumOrderKg": values.get("minimumOrderKg"),
            "minimumOrderLabel": "Referencia orientativa · No oficial",
        }
        for crop, values in catalog["crops"].items()
    }
    if not PRECIOS_ORO.exists():
        return {
            "estado": "pendiente",
            "origen": "data/oro/precios_agricolas.csv",
            "series": [],
            "catalogo": price_report.get("catalogo", []),
            "directorio_mercados": catalog["marketCenters"],
            "referencias_comerciales": commercial_references,
            "nota": "No hay series de precios en Capa Oro; no se calculan históricos ni proyecciones.",
        }

    required = {
        "fecha", "cultivo", "region", "precio", "moneda", "unidad",
        "fuente", "fuente_url", "licencia", "periodicidad",
    }
    crops = set(catalog["crops"])
    data = pd.read_csv(PRECIOS_ORO)
    missing_columns = required - set(data.columns)
    if missing_columns:
        raise ValueError(f"Faltan columnas requeridas en {PRECIOS_ORO}: {sorted(missing_columns)}")

    data["fecha"] = pd.to_datetime(data["fecha"], errors="coerce")
    data["precio"] = pd.to_numeric(data["precio"], errors="coerce")
    if "region_key" not in data.columns:
        data["region_key"] = data["region"].map(_region_americana)
    for column in ("item_fuente", "tipo_coincidencia"):
        if column not in data.columns:
            data[column] = ""
    in_scope = data["cultivo"].isin(crops) & data["region_key"].notna()
    scoped = data.loc[in_scope].copy()
    invalid = (
        scoped["fecha"].isna()
        | ~np.isfinite(scoped["precio"])
        | scoped["precio"].lt(0)
        | ~scoped["moneda"].isin(["MXN", "USD"])
        | scoped["unidad"].isna()
        | scoped["fuente"].isna()
        | scoped["fuente_url"].isna()
        | scoped["licencia"].isna()
        | ~scoped["periodicidad"].isin(["anual", "mensual"])
    )
    if invalid.any():
        raise ValueError(f"{int(invalid.sum())} registros de precios en Oro tienen campos inválidos")
    scoped["periodo"] = scoped.apply(
        lambda row: row["fecha"].strftime("%Y") if row["periodicidad"] == "anual"
        else row["fecha"].strftime("%Y-%m"),
        axis=1,
    )
    group_columns = [
        "cultivo", "region_key", "region", "moneda", "unidad", "fuente",
        "fuente_url", "licencia", "periodicidad", "item_fuente", "tipo_coincidencia",
    ]
    series = []
    today = date.today()
    for keys, group in scoped.groupby(group_columns, sort=True):
        (
            crop, region_key, region_detail, currency, unit, source, source_url,
            license_name, frequency, source_item, match_type,
        ) = keys
        observations = (
            group.groupby("periodo", as_index=False)
            .agg(precio=("precio", "mean"), observaciones=("precio", "size"))
            .sort_values("periodo")
        )
        history = [
            {"periodo": row.periodo, "precio": round(float(row.precio), 4), "observaciones": int(row.observaciones)}
            for row in observations.itertuples(index=False)
        ]
        if frequency == "anual":
            latest_period = int(history[-1]["periodo"])
            expected = set(range(latest_period - 4, latest_period + 1))
            available_periods = {int(item["periodo"]) for item in history}
            required_periods = 5
        else:
            latest_period = pd.Period(history[-1]["periodo"], freq="M")
            expected = set(pd.period_range(end=latest_period, periods=60, freq="M"))
            available_periods = {pd.Period(item["periodo"], freq="M") for item in history}
            required_periods = 60
        complete = all(period in available_periods for period in expected)
        forecasts = {}
        bridge = []
        if frequency == "anual":
            bridge, year_ahead = _puente_y_proyeccion_anual(history, today.year + 1)
            has_forecast_basis = len([
                item for item in history
                if 2016 <= int(item["periodo"]) <= 2026
            ]) >= 5
        else:
            year_ahead = None
            has_forecast_basis = complete
        if has_forecast_basis:
            harvest_days = None
            harvest_source = None
            if "dias_cosecha_estimados" in group.columns:
                values = pd.to_numeric(group["dias_cosecha_estimados"], errors="coerce").dropna()
                if not values.empty and values.gt(0).all():
                    harvest_days = int(round(float(values.median())))
                    harvest_source = (
                        str(group["fuente_cosecha"].dropna().iloc[0])
                        if "fuente_cosecha" in group.columns and group["fuente_cosecha"].notna().any()
                        else None
                    )
            if frequency == "anual":
                forecasts["hoy"] = {
                    "fecha_objetivo": history[-1]["periodo"],
                    "estimado": history[-1]["precio"],
                    "limite_inferior_95": None,
                    "limite_superior_95": None,
                    "tipo": "ultimo_dato_observado",
                }
                forecasts["una_semana"] = None
                forecasts["un_mes"] = None
                forecasts["un_anio"] = year_ahead
                forecasts["a_cosecha"] = (
                    _proyeccion_anual(history, today.year + max(1, int(np.ceil(harvest_days / 365))))
                    if harvest_days is not None and harvest_source
                    else None
                )
            else:
                for horizon, days in {"hoy": 0, "una_semana": 7, "un_mes": 30, "un_anio": 365}.items():
                    forecasts[horizon] = _proyeccion_estacional(history[-60:], days, today)
                forecasts["a_cosecha"] = (
                    _proyeccion_estacional(history[-60:], harvest_days, today)
                    if harvest_days is not None and harvest_source
                    else None
                )
        else:
            harvest_days = None
            harvest_source = None
        series.append({
            "cultivo": crop,
            "region": region_key,
            "detalle_region": region_detail,
            "moneda": currency,
            "unidad": unit,
            "fuente": source,
            "fuente_url": source_url,
            "licencia": license_name,
            "frecuencia": frequency,
            "item_fuente": source_item,
            "tipo_coincidencia": match_type,
            "historial": history,
            "puente_hasta_2026": bridge,
            "cobertura": {
                "periodos_disponibles": len(history),
                "periodos_requeridos": required_periods,
                "cinco_anios_completos": complete,
                "inicio": history[0]["periodo"],
                "fin": history[-1]["periodo"],
            },
            "dias_cosecha_estimados": harvest_days,
            "fuente_estimacion_cosecha": harvest_source,
            "proyecciones": forecasts,
            "modelo": "Regresión lineal anual (sin estacionalidad); intervalo predictivo aproximado del 95%."
            if frequency == "anual"
            else "Tendencia lineal + estacionalidad mensual; banda predictiva aproximada del 95%.",
            "etiqueta": "No oficial; estimación estadística, no cotización ni oferta de compra.",
        })

    regional = {}
    for item in series:
        if item["frecuencia"] != "anual" or item["region"] not in {"América", "México"}:
            continue
        key = (
            item["cultivo"], item["moneda"], item["unidad"], item["fuente"],
            item["fuente_url"], item["licencia"], item["item_fuente"],
            item["tipo_coincidencia"],
        )
        bucket = regional.setdefault(key, {})
        for point in item["historial"]:
            bucket.setdefault(point["periodo"], []).append(
                (point["precio"], item["detalle_region"])
            )

    for key, years in regional.items():
        crop, currency, unit, source, source_url, license_name, source_item, match_type = key
        history = [
            {
                "periodo": year,
                "precio": round(float(np.mean([value for value, _ in points])), 4),
                "observaciones": len(points),
                "paises_contribuyentes": sorted(country for _, country in points),
            }
            for year, points in sorted(years.items())
        ]
        bridge, year_ahead = _puente_y_proyeccion_anual(history, today.year + 1)
        latest_year = int(history[-1]["periodo"])
        available_years = {int(item["periodo"]) for item in history}
        complete = all(year in available_years for year in range(latest_year - 4, latest_year + 1))
        forecasts = {}
        if len([item for item in history if 2016 <= int(item["periodo"]) <= 2026]) >= 5:
            forecasts = {
                "hoy": {
                    "fecha_objetivo": history[-1]["periodo"],
                    "estimado": history[-1]["precio"],
                    "limite_inferior_95": None,
                    "limite_superior_95": None,
                    "tipo": "ultimo_dato_observado",
                },
                "una_semana": None,
                "un_mes": None,
                "un_anio": year_ahead,
                "a_cosecha": None,
            }
        series.append({
            "cultivo": crop,
            "region": "América",
            "detalle_region": "Promedio regional América (promedio simple)",
            "moneda": currency,
            "unidad": unit,
            "fuente": source,
            "fuente_url": source_url,
            "licencia": license_name,
            "frecuencia": "anual",
            "item_fuente": source_item,
            "tipo_coincidencia": match_type,
            "metodo_agregacion": "Promedio simple de precios nacionales disponibles por año; sin ponderación.",
            "historial": history,
            "puente_hasta_2026": bridge,
            "cobertura": {
                "periodos_disponibles": len(history),
                "periodos_requeridos": 5,
                "cinco_anios_completos": complete,
                "inicio": history[0]["periodo"],
                "fin": history[-1]["periodo"],
            },
            "dias_cosecha_estimados": None,
            "fuente_estimacion_cosecha": None,
            "proyecciones": forecasts,
            "modelo": "Promedio simple regional; regresión lineal anual no oficial con intervalo predictivo aproximado del 95%.",
            "etiqueta": "No oficial; agregado estadístico de precios nacionales, no cotización ni oferta de compra.",
        })

    return {
        "estado": "disponible" if series else "sin_datos_en_alcance",
        "origen": "data/oro/precios_agricolas.csv",
        "series": series,
        "catalogo": price_report.get("catalogo", []),
        "directorio_mercados": catalog["marketCenters"],
        "referencias_comerciales": commercial_references,
        "nota": "FAOSTAT contiene precios anuales al productor, no cotizaciones mayoristas ni datos de Colima. FAOSTAT: CC BY 4.0, atribución requerida y restricciones de promoción comercial. Proyección anual no oficial; requiere 5 años consecutivos.",
    }


def ejecutar():
    diario = pd.read_csv(DIARIO, parse_dates=["fecha"])
    mensual = pd.read_csv(MENSUAL)
    linaje = json.loads(LINaje.read_text(encoding="utf-8")) if LINaje.exists() else {}
    puerta = json.loads(PLATA.read_text(encoding="utf-8")) if PLATA.exists() else {}
    psp = json.loads(PSP.read_text(encoding="utf-8")) if PSP.exists() else {}
    precios_cultivos = exportar_precios_cultivos()
    resumen = []
    for municipio, grupo in diario.groupby("municipio"):
        resumen.append({
            "municipio": municipio,
            "filas": len(grupo),
            "tmax_media": round(float(grupo["tmax_c"].mean()), 2),
            "tmin_media": round(float(grupo["tmin_c"].mean()), 2),
            "precip_total_mm": round(float(grupo["precip_mm"].sum()), 2),
            "viento_max_kmh": round(float(grupo["viento_max_kmh"].max()), 2),
        })
    comparativa = []
    mensual["anio"] = mensual["anio_mes"].str.slice(0, 4).astype(int)
    for municipio, grupo in mensual.groupby("municipio"):
        prior_years = {}
        for year, year_group in grupo.sort_values("anio").groupby("anio"):
            available_months = int(year_group["n_dias"].gt(0).sum())
            tmax_mean = float(year_group["tmax_media"].mean())
            tmin_mean = float(year_group["tmin_media"].mean())
            precip_total = float(year_group["precip_total_mm"].sum())
            wind_mean = float(year_group["viento_medio"].mean())
            historical = [item for item in prior_years.values()]
            history_tmax = (
                sum(item["promedio_historico_tmax_c"] for item in historical) / len(historical)
                if historical else None
            )
            history_tmin = (
                sum(item["promedio_historico_tmin_c"] for item in historical) / len(historical)
                if historical else None
            )
            history_precip = (
                sum(item["promedio_historico_precip_anual_mm"] for item in historical) / len(historical)
                if historical else None
            )
            history_wind = (
                sum(item["promedio_historico_viento_medio_kmh"] for item in historical) / len(historical)
                if historical else None
            )
            def variation(recent, historical_value):
                if historical_value is None or historical_value == 0:
                    return None
                return round((recent - historical_value) / abs(historical_value) * 100, 2)
            record = {
                "municipio": municipio,
                "anio": int(year),
                "meses_disponibles": available_months,
                "meses_esperados": 12,
                "datos_completos": available_months == 12,
                "tmax_media_c": round(tmax_mean, 2),
                "tmin_media_c": round(tmin_mean, 2),
                "precip_anual_mm": round(precip_total, 2),
                "viento_medio_kmh": round(wind_mean, 2),
                "dispersion_tmax_c": round(float(year_group["tmax_media"].std(ddof=1)), 2) if len(year_group) > 1 else 0.0,
                "dispersion_precip_mm": round(float(year_group["precip_total_mm"].std(ddof=1)), 2) if len(year_group) > 1 else 0.0,
                "promedio_historico_tmax_c": round(history_tmax, 2) if history_tmax is not None else None,
                "promedio_historico_tmin_c": round(history_tmin, 2) if history_tmin is not None else None,
                "promedio_historico_precip_anual_mm": round(history_precip, 2) if history_precip is not None else None,
                "promedio_historico_viento_medio_kmh": round(history_wind, 2) if history_wind is not None else None,
                "variacion_tmax_pct": variation(tmax_mean, history_tmax),
                "variacion_tmin_pct": variation(tmin_mean, history_tmin),
                "variacion_precip_pct": variation(precip_total, history_precip),
                "variacion_viento_pct": variation(wind_mean, history_wind),
            }
            comparativa.append(record)
            prior_years[int(year)] = {
                "promedio_historico_tmax_c": tmax_mean,
                "promedio_historico_tmin_c": tmin_mean,
                "promedio_historico_precip_anual_mm": precip_total,
                "promedio_historico_viento_medio_kmh": wind_mean,
            }
    payload = {
        "generado_desde": "data/oro",
        "periodo": {
            "inicio": diario["fecha"].min().strftime("%Y-%m-%d"),
            "fin": diario["fecha"].max().strftime("%Y-%m-%d"),
        },
        "municipios": resumen,
        "mensual": mensual.to_dict(orient="records"),
        "comparativa_interanual": comparativa,
        "linaje": linaje,
        "calidad": puerta,
        "psp": psp,
        "precios_cultivos": precios_cultivos,
    }
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    DESTINO.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    for nombre in ("resultados_e1.json", "resultados_e2.json", "resultados_e3.json"):
        origen = RAIZ / "laboratorio" / nombre
        if origen.exists():
            (DESTINO.parent / nombre).write_text(origen.read_text(encoding="utf-8"), encoding="utf-8")
    biplot = RAIZ / "laboratorio" / "pca_biplot.png"
    if biplot.exists():
        shutil.copy2(biplot, DESTINO.parent / "pca_biplot.png")
    print(DESTINO)


if __name__ == "__main__":
    ejecutar()
