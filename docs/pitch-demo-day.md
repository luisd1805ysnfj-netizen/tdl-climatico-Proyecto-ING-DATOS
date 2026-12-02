# Demo Day · Observatorio Climático y Agrícola

**Duración:** 7 minutos · **Audiencia:** jurado docente  
**Base de datos usada:** puerta de calidad ejecutada el 2026-12-02; consultar el JSON del reporte para la corrida vigente.

## Guion cronometrado

### 0:00–1:00 · Problema en campo

**Presentador:**  
“Para tomar decisiones agrícolas hay que relacionar clima, cultivo y contexto de mercado, pero esos datos suelen consultarse por separado y con escalas distintas. En Colima —Colima, Tecomán y Manzanillo— y en la cobertura regional americana, queremos hacer esa exploración más accesible sin confundir una referencia con una cotización. El reto no es solo reunir datos: también es mostrar su origen, cobertura e incertidumbre.”

“El Observatorio es una herramienta de consulta y comparación; no recomienda por sí mismo qué sembrar, no certifica compradores y no reemplaza asesoría agronómica o comercial.”

### 1:00–2:30 · Solución y arquitectura

**Presentador:**  
“El flujo de clima parte de capturas Open-Meteo y archivos SMN/CONAGUA en Bronce. El pipeline integra fuentes, valida el esquema con Pandera y separa filas inválidas o duplicadas en cuarentena; después limpia y etiqueta datos en Plata, y genera agregados diarios y mensuales en Oro, con linaje por archivo, huella y fila.”

“Para precios, `pipeline/precios.py` descarga el archivo oficial de FAOSTAT cuando corresponde, verifica `robots.txt`, hace pausas y reintentos, y conserva la copia Bronze si la fuente no responde. `scripts/export_frontend_data.py` transforma Oro y los reportes en `frontend/public/data/observatorio.json`. La aplicación usa React 19 y Vite; Recharts presenta series y proyecciones, y Leaflet muestra el mapa.”

“En la corrida del 2 de diciembre: Pandera aprobó 3.309 de 3.309 filas integradas; hubo 270 duplicados de captura y 201 registros atípicos enviados a revisión sin borrarlos de Plata. Quedaron cero nulos sin resolver y cero fallos de linaje. El directorio y las simulaciones se distinguen claramente de datos y precios oficiales.”

### 2:30–5:30 · Demostración en vivo

**Preparación:** iniciar desde la raíz con `python -m pipeline.run_pipeline`, `python scripts\export_frontend_data.py` y, desde `frontend`, `npm run dev`. Abrir la URL local que indique Vite. La aplicación inicia en **Observatorio**.

1. **2:30–3:10 · Seleccionar cultivo.** En el panel lateral, usar **Visualizar producto**, buscar “Tomate” y seleccionar su tarjeta. Señalar que el catálogo contiene 21 cultivos y que una partida genérica de FAOSTAT puede no identificar una variedad concreta.
2. **3:10–3:50 · Comparar municipios.** Pulsar **Colima**, **Tecomán** y **Manzanillo** en **Comparativa rápida**. Mostrar que cambia la ubicación de referencia y el contexto climático; no presentar una estimación climática como observación de una estación local.
3. **3:50–4:35 · Explorar el mapa.** En móvil, pulsar **Mapa** en la navegación inferior; en escritorio, usar el mapa del panel principal. Mostrar un nodo de mercado disponible y abrir su ficha. Leer la nota de referencia: sus coordenadas no prueban inventario, comprador, operación ni disponibilidad.
4. **4:35–5:10 · Revisar el precio.** Abrir **Fuentes y API** y bajar a **Precio al productor · FAOSTAT**. Explicar que los cierres anuales se anclan en T4; la interpolación trimestral y la proyección hacia 2027 aparecen como **No oficial**, no como una cotización de central.
5. **5:10–5:30 · Comprobar procedencia.** En la misma vista, mostrar las fuentes y estados: FAOSTAT es histórico al productor; SNIIM/SIAP, USDA AMS y ODEPA no tienen adaptadores directos activos. El endpoint opcional del directorio entrega ubicaciones, no precios.

**Si una API no responde:** no esperar ni cambiar etiquetas. Explicar que Open-Meteo puede mostrar consulta/caché/no disponible; usar el JSON local si está cargado y decir expresamente que ese dato no es un feed en vivo. No inventar cifras para completar la demostración.

### 5:30–6:30 · Rigor estadístico e impacto

**Presentador:**  
“La serie mostrada cubre 2016-T1 a 2027-T4, pero no contiene 48 cotizaciones oficiales: FAOSTAT publica estos precios con periodicidad anual, así que los cierres reportados se colocan en T4. Los puntos intermedios y la proyección están identificados como no oficiales. La simulación local de cinco años usa la media de cinco observaciones anuales y muestra media más/menos una desviación estándar muestral; no ajusta estacionalidad ni es un pronóstico validado.”

“También hacemos visible lo que falta. Si no hay serie para el cultivo o país, la interfaz indica la ausencia o usa un respaldo explícitamente identificado; una coordenada de mercado no equivale a una oferta. El impacto potencial es facilitar exploración y conversación informada entre productores, cooperativas e investigadores; debe evaluarse con usuarios y no se presenta como resultado medido.”

### 6:30–7:00 · Sostenibilidad y cierre

**Presentador:**  
“La propuesta es mantener el núcleo de consulta con datos públicos y ofrecer, a futuro, reportes institucionales, servicios de integración autorizados y acompañamiento agroclimático. Esas vías son hipótesis, no ingresos actuales. Antes de cualquier uso comercial hay que verificar licencias: el plan gratuito de Open-Meteo mostrado por la app es no comercial, y el uso de FAOSTAT requiere atribución y respetar sus términos.”

“Nuestro cierre es un observatorio reproducible y explícito sobre sus límites: datos con linaje, estimaciones rotuladas y fuentes separadas. El siguiente paso es validar utilidad con usuarios y desplegar solo cuando permisos, calidad y operación estén resueltos.”

## Banco de defensa · 6 preguntas difíciles

### 1. ¿Qué hacen con datos faltantes, duplicados y atípicos?

**Respuesta:** Pandera valida claves, fechas, rangos físicos y reglas de negocio. La puerta de la corrida indicada recibió 3.309 filas y aprobó 3.309; los 270 duplicados se separan antes de esa puerta. La limpieza interpola brechas de clima de hasta tres días y marca imputaciones. Se copiaron 201 filas atípicas a cuarentena de revisión y se conservaron en Plata; cero nulos quedaron sin resolver. No eliminamos extremos estadísticos automáticamente porque pueden ser eventos reales.

### 2. ¿El precio FAOSTAT es el precio de una central de abasto?

**Respuesta:** No. FAOSTAT Producer Prices es precio al productor, anual y nacional; no es una cotización mayorista. En la aplicación no hay feeds directos activos de SNIIM/SIAP, USDA AMS ni ODEPA. Los nodos de mercado son referenciales y no contienen ofertas ni inventario.

### 3. ¿Qué validez tienen las proyecciones?

**Respuesta:** Son exploratorias y no oficiales. El exportador ajusta una recta con hasta diez observaciones anuales recientes, exige al menos cinco y calcula una banda aproximada del 95% a partir de residuos. La interfaz coloca observaciones anuales en T4 e interpola trimestres; no se ha presentado una validación fuera de muestra que permita tratarlas como pronóstico comercial.

### 4. ¿Cómo puede otra persona reproducir el resultado?

**Respuesta:** Con Python 3.11 y las dependencias de `requirements.txt`, ejecutar `python -m pipeline.run_pipeline` y luego `python scripts\export_frontend_data.py`. Con Node compatible con Vite 8, ejecutar `npm ci` y `npm run dev` dentro de `frontend`. El mismo Bronze y las mismas dependencias son necesarios para replicar una salida idéntica; FAOSTAT puede actualizarse si falta la caché o si supera 30 días. El CI automatiza lint, pruebas, auditoría y puerta cuando existe Bronze, pero hoy no ejecuta el exportador ni el build del frontend.

### 5. ¿Qué aporta GitHub Actions y qué falta?

**Respuesta:** `ci.yml` corre en push y pull request: Ruff, pruebas con cobertura mínima del 60%, `pip-audit`, pipeline de calidad condicionado a la existencia de archivos de clima y Gitleaks. `captura.yml` agenda capturas Open-Meteo a las 14:00 UTC y permite ejecución manual; registra fallos y actualiza datos si la captura funciona. No hay paso de `npm ci`/`npm run build` ni regeneración de `observatorio.json` en esos workflows; es una mejora pendiente. Los tags `e0`–`e3` existen; `e4` se crea tras revisar y confirmar el commit final.

### 6. ¿Se puede monetizar con estas fuentes y escalar a toda América?

**Respuesta:** No automáticamente. El frontend actual tiene 475 series exportadas del periodo FAOSTAT 1991–2024 y 21 cultivos catalogados, pero la cobertura varía por cultivo y país; hay proxies genéricos y cultivos sin partida directa. Open-Meteo identifica su plan gratuito como no comercial y el código registra condiciones de atribución/términos para FAOSTAT. Antes de freemium, informes pagados o APIs comerciales se requieren licencias compatibles, adaptadores autorizados en servidor, caché, monitoreo y evaluación de costos. No se exponen llaves en `VITE_*`.
