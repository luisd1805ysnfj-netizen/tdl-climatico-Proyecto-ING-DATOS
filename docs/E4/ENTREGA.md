# ENTREGA E4 · Trusted Data Lab

**Referencia de cierre:** `E4-R1`, reconstrucción local offline ejecutada el
2026-12-08T19:14:14. Los resultados estadísticos E1 y E3 se regeneraron desde
el Oro de esa corrida. El inventario de datos de referencia no incluye una
captura climática posterior al 2026-12-02.

## Evidencia reproducible de referencia

Comandos ejecutados:

```powershell
python -c "from pipeline.run_pipeline import ejecutar; ejecutar(offline=True)"
python scripts\curate_e3.py
python scripts\calcular_psp.py
python laboratorio\e1_series.py
python laboratorio\e2_factorial.py
python laboratorio\e3_multivariado.py
```

La opción offline impidió solicitar una descarga a FAOSTAT; se reprocesó la
copia local existente. El pipeline no encontró capturas OSM en Bronce.

| Métrica de E4-R1 | Resultado |
|---|---:|
| Registros climáticos de Bronce leídos | 3,600 |
| Duplicados de captura en cuarentena | 288 |
| Filas recibidas y aprobadas por la puerta | 3,312 / 3,312 |
| Rechazos de esquema/calidad | 0 |
| Filas de Plata y Oro diario | 3,312 |
| Oro mensual | 111 filas |
| Atípicos separados para revisión y conservados en Plata | 203 |
| Nulos críticos sin resolver / imputaciones | 0 / 0 |
| Linaje | 13,248 revisados; 13,248 trazables; 0 fallos |
| Dataset curado | 3,312 × 29; 0 nulos; 2023-11-23 a 2026-11-30 |

El reporte cuenta 491 filas en cuarentena/revisión: 288 duplicados de captura
y 203 filas de revisión estadística. Estas últimas no son rechazos de Pandera y
se conservan en Plata. La fuente meteorológica persistida es Open-Meteo Archive;
no hay archivos climáticos SMN/CONAGUA ni capturas OSM en Bronce. FAOSTAT se
procesa separadamente como precios al productor: 9,818 registros, sin convertir
ese conjunto en una segunda fuente meteorológica.

Huellas SHA-256 del dataset publicado:

- CSV: `94DF8E2EBDBF35F45ED2E3A1DE3E3740D4775972424065533F92286C338E8245`
- Parquet: `76DC83E39E70A2E03B436B5078A75DA1E1C59D24FBACC5B728956814F566F256`

## Estado por materia

### Ingeniería de Datos

**Implementado y reproducido:** flujo Bronce → Plata → Oro; puerta Pandera;
cuarentena; escalado y agregación; linaje comprobado por archivo, huella y
posición; CSV/Parquet curados y fichas de datos.

**Parcial:** solo hay una fuente meteorológica persistida. El adaptador de
SMN/CONAGUA y el extractor OSM tienen evidencia de código/pruebas offline, no
una captura de esos proveedores. `extractors/captura_diaria.py` existe y
coincide con la invocación `python -m extractors.captura_diaria` de
`.github/workflows/captura.yml`; esto verifica rutas y configuración, no una
corrida exitosa de GitHub Actions. Open-Meteo gratuito se limita a uso no
comercial según los términos documentados.

Evidencias: [pipeline](../../pipeline/),
[reporte de puerta](../../data/plata/reporte_puerta_calidad.json),
[reporte de linaje](../../data/oro/reporte_linaje.json),
[dataset curado](../../data/curated/),
[datasheet actual](../E3/datasheet.md),
[ética de datos](../etica-datos.md).

### Análisis Estadístico

- **E1:** se ejecutaron Simple, Holt, Holt-Winters y ARIMA para precipitación
  mensual, con 37 meses por municipio, partición temporal, MAE/RMSE/MAPE,
  ADF/ACF/PACF, Ljung-Box y bandas residuales exploratorias de seis meses.
  Holt-Winters obtuvo el menor RMSE en esa partición: Colima 89.180, Manzanillo
  121.463 y Tecomán 106.507. MAPE es alto y sensible a meses con lluvia cero.
  No se generó pronóstico propio de temperatura máxima. Las bandas no son
  intervalos predictivos validados; el límite inferior se restringe a 0 mm por
  el dominio físico.
- **E2:** el resultado es un ANOVA observacional municipio × temporada, no un
  experimento aleatorizado. El Shapiro aplicado a 500 residuos da p<0.001; no
  se cumplen los supuestos para una interpretación confirmatoria. No hay diseño
  2^k/fraccionado, aleatorización, réplicas controladas ni corrida de
  confirmación.
- **E3:** PCA estandarizado de cinco variables y biplot generados. PC1–PC2
  explican 56.54 % de la varianza y PC1–PC3 78.52 %. La aproximación de Mardia
  no es una prueba formal de normalidad. La ejecución emitió una advertencia
  numérica y Wilks/Pillai resultaron inválidos; por tanto, no se extrae una
  conclusión MANOVA. Elevación es propia de la ubicación y las observaciones
  diarias son repetidas en el tiempo: la independencia requiere tratamiento
  explícito antes de inferir diferencias entre municipios.

Evidencias: [laboratorio](../../laboratorio/),
[resultados E1](../../laboratorio/resultados_e1.json),
[resultados E2](../../laboratorio/resultados_e2.json),
[resultados E3](../../laboratorio/resultados_e3.json),
[biplot](../../laboratorio/pca_biplot.png).

### Calidad en los Sistemas de Información

La evaluación de producto, datos, modelos de proceso, PSP y umbrales SQA está
consolidada en [evaluacion-calidad-sello.md](evaluacion-calidad-sello.md).
Resultado destacado: 57/60 intentos de captura (95 %) en la bitácora hasta el
2 de diciembre. Es disponibilidad por intentos, no uptime continuo.

Evidencias: [bitácora de captura](../../calidad/bitacora_captura.csv),
[métricas PSP](../../calidad/psp_metricas.json),
[registros individuales](../../calidad/),
[CI](../../.github/workflows/ci.yml).

## Entregables y observaciones de cierre

- E0–E3: fichas en [docs/E0](../E0/ENTREGA.md), [docs/E1](../E1/ENTREGA.md),
  [docs/E2](../E2/ENTREGA.md) y [docs/E3](../E3/ENTREGA.md).
- Propuesta: [docs/E0/propuesta.md](../E0/propuesta.md).
- Relatoría final: [docs/relatoria-final.md](../relatoria-final.md).
- Reporte de Inteligencia independiente:
  [reporte-inteligencia.md](reporte-inteligencia.md).
- Reporte técnico: [reporte-final.md](../reporte-final.md) y PDF en
  [docs/reporte-final.pdf](../reporte-final.pdf).
- Pitch 7 min + preguntas 5 min:
  [docs/pitch-demo-day.md](../pitch-demo-day.md) y carpeta
  [entrega final](../../entrega%20final/pitch-demo-day.md).
- Correspondencia `captura.yml` ↔ `extractors.captura_diaria`: verificada.
- Auditoría cruzada: pendiente de acta, responsables, evidencias y cierre.
- Issues del tracker: no se consultó el tracker; no se declara cerrado ningún
  issue externo ni docente por número.
- Entrevista: transcripción anonimizada declarada por el equipo; no se encontró
  consentimiento, aceptación verificable del cliente ni evidencia independiente.
- Sello TDL: no se localizó una rúbrica oficial completa ni evidencia de
  certificación. El estado de los umbrales internos se informa como medición,
  pendiente o no verificado, no como concesión del sello.

## Validaciones locales registradas

- `pytest tests --cov=pipeline --cov-report=term-missing --cov-fail-under=60`:
  78 aprobadas, 3 omitidas; cobertura medida 74.59 %.
- `ruff check pipeline tests`: pasó después de los cambios.
- `ruff check pipeline tests scripts`: detectó una regla RUF046 preexistente en
  `scripts/export_frontend_data.py:230`; no se cambió ese código ajeno al cierre.
- `pip-audit -r requirements.txt`: no encontró vulnerabilidades conocidas.
- Gitleaks: no instalado localmente; el workflow configura la acción, pero no se
  comprobó un resultado de Actions. No se afirma “cero secretos”.
- E3 multivariado: el comando terminó con una advertencia de `statsmodels`;
  la salida MANOVA quedó marcada como no interpretable.
