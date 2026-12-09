# Demo Day · Observatorio Climático y Agrícola

**Duración:** pitch de 7 minutos + 5 minutos de preguntas  
**Base:** referencia E4-R1 reconstruida offline el 2026-12-08T19:14:14.

## Guion de 7 minutos

### 0:00–1:00 · Problema y límites

“Productores e instituciones necesitan entender el clima local sin confundir
una estimación de malla con una medición en parcela. El Observatorio organiza
series de Colima, Tecomán y Manzanillo y permite explorar contexto climático.
No certifica compradores ni sustituye asesoría agronómica.”

“La entrevista incluida en la propuesta es una transcripción anonimizada
declarada por el equipo. No tenemos consentimiento ni aceptación verificable
del cliente; no la presentamos como estudio de campo independiente.”

### 1:00–2:20 · Datos y arquitectura

“La referencia E4-R1 procesó 3,600 filas climáticas locales de Open-Meteo
Archive: 288 duplicados se apartaron, 3,312 pasaron la puerta y 203 filas
atípicas se conservaron para revisión. El Oro tiene 3,312 filas diarias, 111
mensuales y 13,248 valores con linaje comprobado; no hubo fallos de linaje.”

“No hay capturas climáticas SMN/CONAGUA ni capturas OSM en Bronce. FAOSTAT se
procesa separadamente y contiene precios anuales al productor; no es una
cotización mayorista ni una segunda fuente meteorológica. Open-Meteo gratuito
requiere atribución y uso no comercial.”

### 2:20–4:20 · Demostración

1. Abrir la interfaz React y seleccionar municipio. Aclarar que el clima es de
   una celda/modelo, no de una estación en cada parcela.
2. Abrir Fuentes y API; distinguir clima de Open-Meteo, precios históricos
   FAOSTAT y ubicaciones mapeadas. No presentar puntos OSM como compradores.
3. Mostrar el Oro y su reporte de linaje. Los valores publicados se rastrean a
   archivos locales; la ejecución E4-R1 no hizo peticiones externas.
4. Si una API en vivo no responde, usar la salida local e identificarla como
   tal, sin inventar ni completar cifras.

### 4:20–5:40 · Análisis y resultados

“E1 compara Simple, Holt, Holt-Winters y ARIMA para precipitación mensual. En
la partición temporal utilizada, Holt-Winters tuvo el menor RMSE en los tres
municipios. La serie es corta, el error porcentual es sensible a meses secos,
y las bandas residuales no están calibradas como intervalos predictivos. No
hay pronóstico propio de temperatura máxima.”

“E2 es una comparación observacional municipio por temporada, no un factorial
aleatorizado. El diagnóstico de residuos rechaza normalidad; no afirmamos
causalidad ni que exista una corrida confirmatoria.”

“E3 contiene PCA de cinco variables y biplot; los dos primeros componentes
explican 56.54 por ciento de la varianza. La salida MANOVA fue numéricamente
inválida y no la usamos para afirmar diferencias entre municipios.”

### 5:40–6:30 · Calidad

“La bitácora registra 57 éxitos y 3 respuestas HTTP 429 de 60 intentos, es
decir 95 por ciento por intentos; no mide disponibilidad continua. La suite
local registró 78 aprobadas, 3 omitidas y 74.59 por ciento de cobertura del
pipeline. `pip-audit` no encontró vulnerabilidades conocidas. Gitleaks está
configurado en CI, pero no se obtuvo un resultado local ni de Actions en este
cierre.”

### 6:30–7:00 · Cierre

“El producto es hoy una base académica reproducible para explorar datos y sus
límites. Antes de decisiones agrícolas o uso comercial hacen falta validación
con estaciones y usuarios, permisos compatibles, un experimento real y una
MANOVA válida. Gracias.”

## Preguntas · 5 minutos

1. **¿El porcentaje de captura prueba disponibilidad del servicio?** No; es
   éxito por intento registrado, no uptime continuo.
2. **¿El pronóstico recomienda riego o fumigación?** No; es una comparación
   exploratoria de precipitación y no una predicción validada en parcelas.
3. **¿Hubo experimento factorial?** No. Solo se ejecutó ANOVA observacional
   sobre municipio y temporada; aleatorización, réplicas y confirmación siguen
   pendientes.
4. **¿Qué concluye la MANOVA?** Nada en esta versión: Wilks/Pillai no pasaron
   validaciones numéricas y el resultado se marca no interpretable.
5. **¿Los precios son ofertas locales?** No; FAOSTAT son precios anuales al
   productor. Los puntos del mapa tampoco acreditan un comprador.
6. **¿Se puede comercializar?** No con el plan gratuito de Open-Meteo; se
   requieren permisos, costos y validación comercial antes de cobrar.

## Evidencia para el jurado

- [Entrega E4](E4/ENTREGA.md)
- [Reporte de Inteligencia](E4/reporte-inteligencia.md)
- [Evaluación SQA y Sello](E4/evaluacion-calidad-sello.md)
- [Reporte técnico final](reporte-final.md)
