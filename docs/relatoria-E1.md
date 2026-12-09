# Relatoría E1 · Integración, limpieza y puerta de calidad

## Estado de evidencia

La parte de preparación de datos tiene implementación, artefactos y pruebas
reproducibles. Esta relatoría conserva el corte histórico E1. Para el cierre
E4-R1 se regeneraron las capas y los resultados de series desde Bronce; véase
la [entrega E4](E4/ENTREGA.md). El pronóstico disponible es exploratorio y
cubre precipitación, no temperatura máxima.

El equipo indicado en E0 es Luis Alfredo Ruiz Fuentes y Ariadna Andrea Muñoz
Andrade. Los registros de tiempo siguen siendo incompletos y no permiten
atribuir el esfuerzo total del proyecto.

## 1. Qué se implementó

- Flujo reproducible Bronce → Plata → Oro mediante `python -m
  pipeline.run_pipeline`.
- Diagnóstico de faltantes MCAR/MAR/MNAR, evaluación de imputación por
  enmascarado y métodos de tratamiento; las pruebas sintéticas no se presentan
  como faltantes reales.
- Detección de anomalías mediante z-score robusto, IQR y Isolation Forest. Se
  marcan y conservan; E4-R1 registra 203 filas marcadas.
- Escalado Min-Max y Z-score, discretización, jerarquías y reducción diaria a
  mensual.
- Puerta Pandera y cuarentena con motivo. Los duplicados se conservan en
  cuarentena, no se confunden con rechazos de esquema.
- Linaje verificable en E4-R1: 13,248 valores, 13,248 rastreables y 0 fallos.

## 2. Integración y limitaciones

Open-Meteo Archive es la única fuente meteorológica presente en los datos de
Bronce. El adaptador de SMN/CONAGUA y la resolución de conflictos se probaron
con datos sintéticos; no hay captura SMN real. Por tanto, la regla de prioridad
entre fuentes no se valida contra observaciones de dos proveedores.

La ejecución E4-R1 leyó 3,600 filas; 3,312 quedaron en Plata y 288 duplicados
se enviaron a cuarentena. No hubo rechazos de puerta ni imputaciones climáticas.

## 3. Defectos y correcciones reportados

La bitácora `calidad/defectos-luis.csv` contiene un defecto de sintaxis de cinco
minutos. Un borrador previo de esta relatoría describe tres ajustes adicionales
(detección de lluvia extrema, selección de método de imputación y prueba de
conversión de unidades), pero no los registra en la bitácora con fecha,
responsable o tiempo; se conservan como antecedentes no corroborados, no como
métricas PSP.

La puerta se probó con siete filas dañadas a propósito y las pruebas verifican
que se cuarenten con motivos. En E4-R1 la suite local registró 78 aprobadas y 3
omitidas, con 74.59 % de cobertura. La disponibilidad por intentos es 57/60
(95 %); MTBF/MTTR aproximados se documentan en `calidad/psp_metricas.json` y
no representan uptime continuo.

## 4. Análisis estadístico ejecutable

El proyecto incluye [`laboratorio/e1_series.py`](../laboratorio/e1_series.py):
descomposición aditiva, ADF, diferenciación, ACF/PACF, correlación cruzada,
Simple, Holt, Holt-Winters y ARIMA sobre 37 meses reales por municipio. Exporta
MAE, RMSE, MAPE y Ljung-Box. El pronóstico de seis meses y sus bandas residuales
son exploratorios; el límite inferior se restringe a 0 mm, y no sustituyen
validación con estaciones locales. No hay pronóstico propio de tmax.

## 5. Evidencias

- Notebook de limpieza: [`docs/E1/limpieza.ipynb`](E1/limpieza.ipynb).
- Pipeline: [`pipeline/`](../pipeline/).
- Pruebas: [`tests/`](../tests/); ejecución E4-R1: 78 aprobadas y 3
  omitidas; 74.59 % de cobertura.
- Reporte de calidad: [`data/plata/reporte_puerta_calidad.json`](../data/plata/reporte_puerta_calidad.json).
- Reporte de linaje: [`data/oro/reporte_linaje.json`](../data/oro/reporte_linaje.json).
- Plan SQA: [`docs/plan-SQA.md`](plan-SQA.md).
- Tiempo y defectos: [`calidad/tiempo-luis.csv`](../calidad/tiempo-luis.csv) y
  [`calidad/defectos-luis.csv`](../calidad/defectos-luis.csv).

## 6. Uso de herramientas generativas

La versión anterior de este documento atribuye el borrador del pipeline y del
notebook a Claude. El repositorio no contiene un registro que permita verificar
esa atribución ni los cambios individuales; el equipo debe confirmar o corregir
esa declaración antes de presentar la entrega. La existencia de código y
pruebas no sustituye la revisión y comprensión por parte del equipo.
