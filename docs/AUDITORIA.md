# Cierre de auditoría local · E4-R1

**Corte:** 2026-12-08 · **Método:** reconstrucción offline y revisión de
artefactos locales. Este resumen reemplaza las métricas históricas de auditoría
de noviembre; no es certificación externa.

- Oro diario: 3,312 filas; Oro mensual: 111.
- Linaje: 13,248 de 13,248 valores trazables; 0 fallos.
- Dataset curado: 3,312 × 29; 0 nulos; fechas 2023-11-23 a 2026-11-30.
- Captura: 57/60 intentos exitosos (95 %); no mide uptime continuo.
- Tests: 78 aprobadas, 3 omitidas; cobertura 74.59 %.
- `pip-audit`: sin vulnerabilidades conocidas.
- Gitleaks: configurado en CI, sin resultado verificado en esta revisión.
- E2: observacional, no experimento factorial aleatorizado.
- E3: PCA/biplot generado; MANOVA numéricamente inválida, sin inferencia.
- Fuente meteorológica persistida: Open-Meteo Archive; sin captura SMN/CONAGUA
  ni OSM en Bronce.
- Auditoría cruzada y evidencia de aceptación/consentimiento de entrevista:
  pendientes.

Detalle: [Entrega E4](E4/ENTREGA.md) ·
[Evaluación SQA](E4/evaluacion-calidad-sello.md) ·
[Reporte de Inteligencia](E4/reporte-inteligencia.md).
