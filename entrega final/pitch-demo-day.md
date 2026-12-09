# Presentación Demo Day · Observatorio Climático y Agrícola

**Pitch:** 7 minutos · **Preguntas:** 5 minutos  
**Referencia:** E4-R1, pipeline local offline del 2026-12-08T19:14:14.

## Mensaje central

El Observatorio convierte capturas climáticas históricas en capas validadas y
rastreables para tres municipios de Colima. Es una herramienta exploratoria,
no una estación local, recomendación agronómica ni pronóstico validado.

## Guion de presentación

1. **Problema (1 min):** separar estimaciones climáticas de mediciones en
   parcela; la entrevista está declarada, sin consentimiento/aceptación
   verificable.
2. **Arquitectura (1 min 20 s):** 3,600 filas de Bronce, 288 duplicados,
   3,312 aprobadas, 203 atípicos en revisión, 111 meses y 13,248 valores
   trazables. Open-Meteo es la única fuente meteorológica persistida. No hay
   archivos SMN/CONAGUA ni capturas OSM reales.
3. **Demo (2 min):** cambiar municipio; mostrar Fuentes y API; abrir la capa
   Oro y el reporte de linaje. Si se usan datos locales, decirlo expresamente.
4. **Estadística (1 min 20 s):** cuatro modelos comparados para precipitación;
   Holt-Winters obtuvo el menor RMSE en la partición de prueba, sin validación
   externa. E2 es observacional. E3 muestra PCA/biplot, pero MANOVA quedó
   invalidada numéricamente.
5. **Calidad (50 s):** 57/60 intentos (95 %), no uptime continuo; suite local
   78 aprobadas, 3 omitidas, 74.59 % cobertura; `pip-audit` sin vulnerabilidades
   conocidas. Gitleaks no tiene resultado verificado en este cierre.
6. **Cierre (30 s):** validar con usuarios y estaciones, obtener permisos y
   completar análisis estadístico antes de recomendar o comercializar.

## Preguntas de defensa

- **¿El factorial fue aleatorizado?** No; el análisis disponible es
  observacional y no permite inferencia causal.
- **¿Qué demuestra el linaje?** Que en E4-R1 los 13,248 valores climáticos
  revisados apuntan a su origen registrado; no prueba exactitud frente a una
  estación externa.
- **¿Las bandas del pronóstico son intervalos calibrados?** No; son
  aproximaciones residuales exploratorias.
- **¿Qué significa 95 % de disponibilidad?** 57 éxitos de 60 intentos en la
  bitácora, no continuidad del servicio.
- **¿Son precios de central de abasto?** No; FAOSTAT son precios anuales al
  productor.
- **¿Se puede cobrar?** No debe asumirse: el plan gratuito de Open-Meteo es no
  comercial y faltan permisos/costos comerciales.

Consulta el [guion detallado](../docs/pitch-demo-day.md) y el
[cierre E4](../docs/E4/ENTREGA.md).
