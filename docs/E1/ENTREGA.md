# Entrega E1 · Observatorio de Inteligencia Climática y Gestión de Riesgos Agrícolas (Colima, Tecomán y Manzanillo)

Equipo registrado en E0: Luis Alfredo Ruiz Fuentes y Ariadna Andrea Muñoz Andrade · Etiqueta: `e1` · Interfaz: React.

> Estado: la capa de Ingeniería de Datos está implementada y reproducible. Hay
> un análisis de series ejecutado en `laboratorio/`; cubre precipitación, no
> temperatura máxima, y sus bandas son aproximaciones exploratorias, no
> intervalos validados para decisión agrícola.

## Resumen en tres líneas
1. La referencia E4-R1 leyó 3,600 filas de Bronce; 288 duplicados se conservaron en cuarentena y 3,312 pasaron la puerta. Oro diario: 3,312 filas, del 2023-11-23 al 2026-11-30.
2. La **puerta de calidad** (Pandera) validó los 3,312 registros, sin rechazos de esquema/calidad; las filas atípicas se separan para revisión y se conservan en Plata.
3. La referencia contiene 203 filas marcadas como atípicas, 0 nulos críticos sin resolver, 0 imputaciones y 111 filas mensuales (reducción 96.65 %).

## Ingeniería de Datos

| Criterio de la rúbrica | Evidencia (enlace) | Nota del equipo |
|---|---|---|
| Valores faltantes (15) | [`limpieza.ipynb` §4](limpieza.ipynb) · [`pipeline/limpieza.py`](../../pipeline/limpieza.py) (`diagnosticar_faltantes`, `evaluar_imputacion`, `imputar`) | Los datos reales no traen faltantes; el diagnóstico MCAR/MAR queda implementado y probado con un caso MAR sintético. La imputación se justificó con un experimento de enmascarado (10 %, huecos de 1 y 5 días). |
| Atípicos y ruido (15) | [`limpieza.ipynb` §5](limpieza.ipynb) · `marcar_atipicos`, `suavizar_ruido` | z robusto sobre anomalía + IQR (k=3) en lluvia + Isolation Forest. En E4-R1 se marcaron 203 de 3,312 días; se conservan para revisión. |
| Normalización, discretización y reducción (15) | [`limpieza.ipynb` §6, §7 y §8](limpieza.ipynb) · `aplicar_escalado`, `discretizar`, `agregar_jerarquias`, `reducir_mensual` | Min-max y z-score con parámetros guardados en `data/oro/params_escalado.json`. Reducción por agregación (96.6 %) y selección de variables (ninguna redundante). |
| Integración de fuentes (20) | [`pipeline/integracion.py`](../../pipeline/integracion.py) · [`limpieza.ipynb` §1-2](limpieza.ipynb) · [`tests/test_pipeline.py`](../../tests/test_pipeline.py) | Open-Meteo es la única fuente meteorológica persistida; no hay captura SMN/CONAGUA en Bronce. El adaptador de segunda fuente está probado con datos sintéticos. |
| Puerta de calidad (25) | [`pipeline/puerta_calidad.py`](../../pipeline/puerta_calidad.py) · [`data/plata/reporte_puerta_calidad.json`](../../data/plata/reporte_puerta_calidad.json) · [`limpieza.ipynb` §3](limpieza.ipynb) · `data/cuarentena/` | Los registros rechazados conservan `motivo_rechazo` y la regla violada. Los duplicados de captura también se registran, no se descartan en silencio. |

Capas pobladas automáticamente: [`data/plata/`](../../data/plata) y [`data/oro/`](../../data/oro). Diccionario de datos: [`diccionario_datos.md`](diccionario_datos.md) y `data/oro/diccionario_datos.csv`.

## Análisis Estadístico

| Criterio de la rúbrica | Evidencia (enlace) | Nota del equipo |
|---|---|---|
| Caracterización y descomposición (15) | [`laboratorio/e1_series.py`](../../laboratorio/e1_series.py) · [`resultados_e1.json`](../../laboratorio/resultados_e1.json) | Serie mensual real de precipitación, 37 meses por municipio; descomposición aditiva y ADF ejecutados. |
| Estacionariedad y autocorrelación (15) | [`laboratorio/e1_series.py`](../../laboratorio/e1_series.py) | ADF, diferenciación, ACF y PACF exportados por municipio. |
| Cuatro modelos (25) | [`laboratorio/e1_series.py`](../../laboratorio/e1_series.py) | Simple, Holt, Holt-Winters y ARIMA comparados en una partición temporal. |
| Selección por error (20) | [`resultados_e1.json`](../../laboratorio/resultados_e1.json) | MAE, RMSE y MAPE calculados; Holt-Winters obtuvo el menor RMSE en los tres municipios en esta partición, no es validación externa. |
| Residuos y comunicación (15) | [`resultados_e1.json`](../../laboratorio/resultados_e1.json) | Ljung-Box y resumen residual; pronóstico a seis meses solo para precipitación. Las bandas usan una aproximación residual con límite inferior físico 0; no se validan como intervalos predictivos. No hay pronóstico propio de tmax. |

## Calidad en los Sistemas de Información

| Criterio de la rúbrica | Evidencia (enlace) | Nota del equipo |
|---|---|---|
| Fiabilidad y disponibilidad (25) | [`calidad/bitacora_captura.csv`](../../calidad/bitacora_captura.csv) · [`calidad/psp_metricas.json`](../../calidad/psp_metricas.json) | 57/60 intentos (95 %); objetivo alcanzado para intentos observados. MTTR 6.40 s y MTBF aproximado 22.70 h; no demuestran uptime continuo ni SLA. |
| Seguridad (15) | [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) | `pip-audit` local: sin vulnerabilidades conocidas. Gitleaks está configurado en CI, pero no está instalado localmente; no se afirma un escaneo limpio de secretos. |
| Requerimientos (10) | [`docs/E0/propuesta.md`](../E0/propuesta.md) | Pregunta detonadora y requisitos de captura están documentados; falta evidencia de aceptación del cliente. |
| Plan SQA (25) | [`docs/plan-SQA.md`](../plan-SQA.md) | Objetivos, controles y resultados actuales; incluye umbrales incumplidos sin presentarlos como éxitos. |
| Integración continua (15) | [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) | Linter, pruebas con cobertura mínima de 60 %, `pip-audit`, pipeline sobre Bronce y Gitleaks; la configuración no acredita una corrida de Actions. |

## Relatoría de etapa
Enlace a [`docs/relatoria-E1.md`](../relatoria-E1.md)

## Issues de la entrega anterior
Observaciones del maestro en E0 y cómo se atendieron:

| Observación | Cómo se atendió | Evidencia | Commit que cierra |
|---|---|---|---|
| Configurar el workflow de GitHub Actions para programar la ingesta diaria | El workflow invoca el módulo existente `extractors.captura_diaria`, guarda Bronce y actualiza las capas si la captura funciona. | [`.github/workflows/captura.yml`](../../.github/workflows/captura.yml) · [`extractors/captura_diaria.py`](../../extractors/captura_diaria.py) · [`calidad/bitacora_captura.csv`](../../calidad/bitacora_captura.csv) | Correspondencia de rutas verificada localmente; no hay evidencia de una corrida verde de Actions. |
| Formalizar `tests/` con pruebas unitarias offline que validen las respuestas de Open-Meteo | Suite raíz con fixtures y pruebas offline para respuestas válidas, 429, 500, timeout, JSON inválido y unidades | [`tests/test_open_meteo_offline.py`](../../tests/test_open_meteo_offline.py) · [`tests/conftest.py`](../../tests/conftest.py) · [`tests/fixtures/`](../../tests/fixtures) | Verificación E4-R1: 78 aprobadas, 3 omitidas; cobertura vigente en [docs/E4/ENTREGA.md](../E4/ENTREGA.md). |

No se consultó el tracker de issues del proyecto; no se afirma que no existan otros issues docentes.

## Cómo reproducir
```bash
pip install -r requirements.txt
python -m pipeline.run_pipeline      # bronce -> plata -> oro
pytest tests --cov=pipeline --cov-report=term-missing --cov-fail-under=60
```
