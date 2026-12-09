# Reporte técnico final · Observatorio Climático y Agrícola

**Referencia E4-R1:** pipeline offline del 2026-12-08T19:14:14, a partir de
los archivos locales de Bronce.

## Resumen ejecutivo

El proyecto implementa una cadena reproducible Bronce → Plata → Oro con puerta
de calidad, cuarentena y linaje por valor, y publica un dataset curado. El
alcance meteorológico persistido se limita a Open-Meteo Archive en Colima,
Tecomán y Manzanillo. Los resultados son exploratorios y no sustituyen
mediciones locales ni asesoría agronómica.

## Resultado de la referencia

Se leyeron 3,600 filas climáticas de Bronce; 288 duplicados se apartaron y
3,312 registros pasaron la puerta. El Oro diario contiene 3,312 filas y el
mensual 111. Se marcaron 203 filas atípicas para revisión, conservadas en
Plata. No hubo nulos críticos sin resolver ni imputaciones. Se verificaron
13,248 valores de linaje, todos trazables y sin fallos. El dataset curado tiene
3,312 filas y 29 columnas, del 2023-11-23 al 2026-11-30.

No hay captura climática persistida de SMN/CONAGUA ni captura OSM. FAOSTAT se
conserva como una fuente separada de precios anuales al productor; no representa
una cotización local ni una fuente de clima.

## Hallazgos estadísticos y cautelas

- La comparación temporal de cuatro modelos se ejecutó solo para
  precipitación. Holt-Winters tuvo el menor RMSE en los tres municipios dentro
  de la partición de prueba disponible; no es validación externa. MAPE es alto
  y sensible a precipitación cero. Las bandas residuales no están calibradas
  para toma de decisiones, y no existe pronóstico propio de tmax.
- E2 es un ANOVA observacional de municipio por temporada. No hubo
  aleatorización, diseño 2^k, réplica controlada ni confirmación; además, el
  diagnóstico de normalidad residual es desfavorable.
- E3 produjo PCA de cinco variables y biplot. La MANOVA resultó numéricamente
  inválida y no admite conclusión inferencial. La repetición diaria y la
  variable de elevación asociada a municipio requieren una unidad de análisis
  y supuestos mejor justificados.

## Calidad, seguridad y operación

La bitácora contiene 57 éxitos de 60 intentos de captura (95 %) entre el
13 de noviembre y el 2 de diciembre de 2026; es una proporción por intentos,
no disponibilidad continua. Las pruebas locales registraron 78 aprobadas, 3
omitidas y cobertura de 74.59 % para `pipeline/`. `pip-audit` no encontró
vulnerabilidades conocidas. Gitleaks está configurado en CI, pero no se
verificó una corrida local ni un resultado de Actions; no se declara cero
secretos. La auditoría cruzada no tiene acta de cierre.

## Recomendación

Mantener el uso como exploración académica. Antes de una recomendación agrícola
o despliegue comercial, validar pronósticos con datos independientes, obtener
aceptación/consentimiento verificable, ejecutar el experimento factorial
propuesto y resolver permisos y costos. La API gratuita de Open-Meteo tiene
restricción de uso no comercial; la licencia del proyecto no amplía los
derechos sobre la fuente.

## Entregables relacionados

- [Ficha de entrega E4](E4/ENTREGA.md)
- [Reporte de Inteligencia](E4/reporte-inteligencia.md)
- [Evaluación de calidad y Sello TDL](E4/evaluacion-calidad-sello.md)
- [Datasheet del dataset](E3/datasheet.md)
- [Guion Demo Day](pitch-demo-day.md)
