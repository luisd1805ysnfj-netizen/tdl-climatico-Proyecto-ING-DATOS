# Plan SQA · Observatorio Climático y Agrícola

## Alcance y responsables

Este plan cubre la captura meteorológica, la transformación Bronce → Plata →
Oro, la curación E3 y la aplicación web. Los responsables operativos son los
roles del equipo (captura, revisión de datos y publicación); la bitácora del
repositorio no permite asignar cada actividad ni sus horas a una persona.

## Objetivos medibles y controles

| Objetivo | Umbral | Medición y control | Evidencia actual |
|---|---:|---|---|
| Integridad del linaje | 100 % de valores climáticos trazables o con origen imputado declarado | Verificación automática en el pipeline; falla ante una referencia rota | E4-R1: 13,248/13,248 valores, 0 fallos |
| Contabilización de datos | 100 % de filas de entrada explicadas como aceptadas o en cuarentena/revisión | Reportes de calidad y cuarentena por ejecución | E4-R1: 3,600 leídas; 288 duplicados; 3,312 aprobadas; 203 atípicos para revisión y conservados |
| Disponibilidad de captura | ≥95 % de intentos por periodo de reporte | Calcular éxitos/intentos desde `calidad/bitacora_captura.csv`; investigar 429 y reintentar conforme a la política del proveedor | E4-R1: 57/60 = 95 % por intentos; no equivale a uptime continuo |
| Cobertura de pruebas | ≥60 % | Medición pytest sobre `pipeline/` | E4-R1: 78 aprobadas, 3 omitidas; cobertura medida: 74.59 % |
| MTBF aproximado | Registrar y justificar | Intervalos entre intentos fallidos desde la bitácora | 22.70 h aproximadas; no equivale a SLA continuo |
| MTTR aproximado | Registrar y justificar | Duración media de registros fallidos | 6.40 s aproximados; no equivale a restauración de servicio |
| Ventana de disponibilidad | ≥95 % durante 14 días | Evaluación continua mediante Actions | No demostrado: los intentos hasta el 2026-12-02 no son medición de uptime continuo |
| Tiempo de reprocesamiento local | <180 s por ejecución | Medir el pipeline offline con entradas idénticas | Benchmark E3: mediana histórica optimizada 4.378 s; no medido como umbral E4-R1 ni equivale a latencia de captura |
| Secretos publicados | 0 hallazgos | Gitleaks en CI y revisión antes de publicar | Gitleaks no está instalado localmente; el workflow configura la acción, sin resultado de Actions verificado |

## Flujo de verificación

1. Ejecutar `ruff check pipeline tests` (mismo alcance que CI).
2. Ejecutar `pytest --cov=pipeline --cov-report=term-missing --cov-fail-under=60`.
3. Ejecutar `python -m pipeline.run_pipeline` y revisar los reportes de puerta,
   cuarentena y linaje.
4. Para E3, ejecutar el benchmark offline y la validación del dataset.
5. Revisar los fallos de captura por separado; no contabilizar el replay local
   como disponibilidad de una API.
6. Antes de publicar, revisar fuentes, licencias, atribuciones y secretos.
7. Ejecutar `pip-audit -r requirements.txt`; en la revisión E4-R1 no reportó
   vulnerabilidades conocidas.

## Defectos, incidentes y límites

Registrar cada defecto con fecha, tipo, descripción, tiempo de corrección y
evidencia en los archivos PSP individuales de `calidad/`. La bitácora registra
60 intentos entre 2026-11-13 y 2026-12-02: 57 éxitos y 3 fallos HTTP 429
(95 %); MTTR aproximado 6.40 s y MTBF aproximado 22.70 h según
`calidad/psp_metricas.json`. Son métricas derivadas de intentos, no incidentes
de servicio continuo.

Los registros PSP personales contienen entradas pendientes y no representan
el tiempo total de desarrollo. No permiten comparar productividad individual
ni atribuir cada cambio técnico.
