# Reporte de Inteligencia · Observatorio Climático y Agrícola

**Versión:** E4-R1 · **Corte de datos:** reconstrucción offline del
2026-12-08T19:14:14 · **Ámbito:** Colima, Manzanillo y Tecomán.

## Resumen para decisión

El repositorio demuestra una cadena reproducible para integrar, validar y
rastrear datos meteorológicos históricos de Open-Meteo Archive. No demuestra
que el observatorio sea un pronóstico validado a escala de parcela ni un
servicio listo para recomendar acciones agrícolas o vender datos.

## Hallazgos respaldados

1. **Datos y trazabilidad.** La referencia E4-R1 procesó 3,600 filas climáticas
   de Bronce: 288 eran duplicados de captura, 3,312 pasaron la puerta y sus
   13,248 valores climáticos quedaron trazables sin fallos. El Oro tiene 3,312
   filas diarias y 111 mensuales. Son datos de una celda/modelo de Open-Meteo,
   no mediciones de estaciones en las parcelas.
2. **Pronóstico de precipitación.** En una validación temporal interna, el
   script comparó cuatro modelos sobre 37 meses por municipio. Holt-Winters tuvo
   el menor RMSE de esa comparación, pero los MAPE son altos y sensibles a
   meses secos. Las bandas de seis meses son aproximaciones derivadas de
   residuos, no intervalos predictivos calibrados; no hay pronóstico propio de
   temperatura máxima. No usar estos resultados para decisiones operativas.
3. **Comparaciones entre municipios.** E2 contiene un análisis observacional de
   municipio y temporada; sus residuos no pasan Shapiro (p<0.001), y el diseño
   no es aleatorizado. E3 tiene PCA de cinco variables y biplot: los dos
   primeros componentes explican 56.54 % de varianza. En las cargas guardadas,
   PC1 contrasta principalmente elevación (0.680) con tmin (-0.463), y PC2 se
   asocia sobre todo con tmax (0.701) y tmin (0.642). Esto sugiere gradientes
   exploratorios de ubicación/temperatura, no efectos ni idoneidad de cultivo;
   los signos del PCA son arbitrarios y elevación depende del municipio. La
   salida MANOVA de la versión actual no es numéricamente válida y no permite
   concluir diferencias multivariadas.
4. **Contexto agrícola/comercial.** No hay captura OSM persistida ni datos
   SMN/CONAGUA en el Bronce inspeccionado. Los datos FAOSTAT están separados y
   corresponden a precios anuales al productor, no a cotizaciones de mercados
   locales ni a una segunda fuente de clima.

## Incertidumbre, ética y alcance

- La bitácora registra 57 éxitos y 3 fallos HTTP 429 entre 60 intentos
  (95 %); mide intentos por municipio, no disponibilidad continua.
- La entrevista está anonimizada y transcrita en la propuesta, pero no hay
  consentimiento ni aceptación verificable del cliente. La disposición de
  pago no es evidencia comercial independiente.
- Open-Meteo gratuito requiere atribución y uso no comercial. Una licencia CC
  BY del proyecto no amplía derechos sobre los datos del proveedor.
- La normalidad multivariada se aproximó con métricas tipo Mardia, sin prueba
  formal Henze-Zirkler. La repetición diaria y la elevación municipal limitan
  la independencia de los análisis entre municipios.
- La comparación de modelos es interna a esta serie corta; no acredita
  desempeño futuro ni superioridad estadística.

## Recomendaciones

1. Mantener el producto en modo exploratorio y mostrar fuente, fechas, límites
   e incertidumbre junto a cualquier visualización.
2. Obtener consentimiento y validación de usuarios antes de presentar la
   entrevista como evidencia de campo o afirmar aceptación del cliente.
3. Validar clima con una fuente local autorizada y evaluar el pronóstico en
   observaciones independientes; no completar esa evidencia con datos
   sintéticos.
4. Diseñar el factorial E2 con factores, aleatorización, réplicas, plan de
   análisis y corrida de confirmación antes de inferir efectos.
5. Replantear E3 con unidad temporal justificada, variables independientes,
   diagnóstico de supuestos y salida MANOVA finita antes de comunicar
   significancia.
6. Confirmar licencias comerciales, costos y acuerdos de operación antes de
   cualquier despliegue de pago.

## Evidencias de origen

- [Corte y estado E4](ENTREGA.md).
- [Reporte de calidad de datos](../../data/plata/reporte_puerta_calidad.json).
- [Reporte de linaje](../../data/oro/reporte_linaje.json).
- [Resultados estadísticos E1, E2 y E3](../../laboratorio/).
- [Propuesta y estado de entrevista](../E0/propuesta.md).
- [Ética y licencias](../etica-datos.md).
