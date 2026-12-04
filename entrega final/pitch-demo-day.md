# Demo Day · Observatorio Climático y Agrícola

**Formato:** pitch de 7 minutos + 5 minutos de preguntas  
**Audiencia:** jurado docente  
**Producto:** aplicación web React 19 con datos exportados del pipeline local

## Guion cronometrado

### 0:00–1:00 · Problema en campo

**Presentador**

“Productores, cooperativas e investigadores necesitan consultar el contexto
climático y agrícola sin confundir una referencia con una medición local o una
cotización. El Observatorio reúne información para Colima, Tecomán y Manzanillo,
y contexto de precios al productor con cobertura regional en América. El
catálogo contempla 21 cultivos. La vista de precios presenta una serie
trimestral de 2016-T1 a 2027-T4, pero no todos sus puntos son observaciones:
FAOSTAT publica los precios al productor con frecuencia anual.

“El objetivo es facilitar la exploración, hacer visible la procedencia y
explicar incertidumbre. No certificamos compradores, no mostramos cotizaciones
mayoristas ni emitimos recomendaciones agronómicas.”

### 1:00–2:30 · Solución y arquitectura

**Presentador**

“El flujo climático empieza con archivos de Open-Meteo y CSV de SMN/CONAGUA en
Bronce. La integración normaliza fuentes y separa duplicados. Después, una
puerta Pandera valida esquema, fechas, catálogos y rangos físicos; los
registros inválidos se conservan en cuarentena con el motivo. Plata incorpora
limpieza, diagnóstico de faltantes y marcas de atípicos; Oro genera salidas
diarias y mensuales con linaje.

“Para precios, el pipeline procesa FAOSTAT Producer Prices, que son precios
anuales al productor. El exportador `scripts/export_frontend_data.py` genera
`frontend/public/data/observatorio.json`. La aplicación está construida con
React 19 y Vite; Recharts presenta gráficas y Leaflet el mapa.

“En el reporte de calidad disponible, Pandera recibió 3.309 registros y aprobó
3.309; la puerta no rechazó registros. El total de 471 en cuarentena/revisión
incluye 270 duplicados de captura y 201 atípicos separados para revisión. Esos
201 se conservaron en Plata. El linaje verificó 13.236 de 13.236 valores, sin
fallos.”

### 2:30–5:30 · Demostración en vivo

**Preparación**

Desde la raíz del proyecto:

```powershell
python -m pipeline.run_pipeline
python scripts\export_frontend_data.py
Set-Location frontend
npm ci
npm run dev
```

Abrir la dirección local indicada por Vite. Si no se cuenta con acceso a red o
una fuente no responde, usar los datos locales ya exportados y aclarar que no
son una consulta en vivo.

#### 2:30–3:20 · Elegir cultivo y municipio

**Acción:** en **Observatorio**, usar **Visualizar producto** para buscar
“Tomate” y seleccionar el cultivo. En **Comparativa rápida**, cambiar entre
Colima, Tecomán y Manzanillo.

**Presentador**

“Aquí seleccionamos un cultivo y cambiamos el municipio de referencia. La
selección permite explorar la interfaz y el contexto disponible; no significa
que exista una medición de estación en cada parcela. Las estimaciones
agroclimáticas dependen de los datos y rangos mostrados.”

#### 3:20–4:20 · Leer la vista y el mapa

**Acción:** señalar la gráfica visible; en móvil, abrir **Mapa** desde la
navegación inferior. En escritorio, usar el mapa del Observatorio y abrir una
ubicación disponible.

**Presentador**

“El mapa y sus puntos son referencias geográficas. Una ubicación no confirma
que el mercado opere, compre este cultivo, tenga inventario o disponga de un
precio. La app muestra esa limitación para no presentar un punto del mapa como
una oferta.”

#### 4:20–5:00 · Revisar precios y fuentes

**Acción:** entrar a **Fuentes y API** y localizar **Precio al productor ·
FAOSTAT**.

**Presentador**

“FAOSTAT informa precios anuales al productor, no cotizaciones de una central
de abasto. La gráfica puede interpolar los trimestres y mostrar proyecciones,
pero se etiquetan como **No oficiales**. Una fuente enlazada o un directorio
no implica que haya un conector activo de precios mayoristas.”

#### 5:00–5:30 · Cierre de la demo

**Presentador**

“La salida web es un JSON exportado después del pipeline. Las métricas que
acabamos de citar corresponden al reporte de calidad fechado
2026-12-02T05:45:11; no son una medición en tiempo real de esta presentación.
Así distinguimos una corrida reproducible de una consulta en vivo.”

### 5:30–6:30 · Rigor estadístico e impacto

**Presentador**

“La calidad se interpreta por etapas: los 270 duplicados se separan de la
puerta; Pandera recibió 3.309 y aprobó 3.309, con cero rechazos por reglas en
esa corrida. Además, 201 registros atípicos se apartaron para revisión y se
conservaron en Plata. No se eliminan automáticamente porque un extremo puede
representar un evento real. El reporte indica cero nulos sin resolver y cero
imputaciones en esa ejecución; 13.236 valores fueron trazables.

“FAOSTAT es anual y al productor. Los puntos trimestrales interpolados o
proyectados son estimaciones no oficiales, no 48 cotizaciones oficiales. Los
nodos del mapa son referencias y Open-Meteo no equivale a una estación local
en cada parcela. El impacto potencial es facilitar consultas y conversaciones
informadas; no afirmamos mejoras de rendimiento o ingresos sin una evaluación
con usuarios.”

### 6:30–7:00 · Sostenibilidad y cierre

**Presentador**

“La propuesta de sostenibilidad es explorar una modalidad freemium local,
reportes o APIs institucionales y consultoría agroclimática. Son vías futuras,
no ingresos comprobados. Las fuentes públicas pueden reducir barreras, pero
sus licencias, atribución, límites y costos de operación deben revisarse antes
de un uso comercial. La aplicación es una interfaz ligera; no afirmamos que
exista ya un despliegue cloud certificado.

“El valor del Observatorio está en unir exploración con trazabilidad y límites
explícitos. El siguiente paso responsable es validar la utilidad con usuarios y
confirmar permisos y costos antes de escalar. Gracias.”

## Defensa ante preguntas cruzadas · 5 minutos

### 1. ¿Qué significa que Pandera aprobó todos los registros si hay cuarentena?

El reporte distingue la puerta de revisión estadística. Pandera recibió 3.309
registros y aprobó 3.309, con cero rechazos en esa puerta. El total de 471 en
cuarentena/revisión se compone de 270 duplicados de captura y 201 filas
atípicas para revisión. Las filas atípicas se conservaron en Plata; no se
eliminaron automáticamente. La ejecución reportó cero nulos sin resolver.

### 2. ¿FAOSTAT muestra el precio de una central de abasto?

No. El dataset usado es FAOSTAT Producer Prices: precio anual al productor.
No representa un precio mayorista de una central ni una oferta vigente. Los
trimestres interpolados y las proyecciones se identifican como **No oficiales**.

### 3. ¿Qué validez tienen las proyecciones trimestrales?

Son estimaciones exploratorias, no pronósticos comerciales validados. La
periodicidad de la fuente es anual; por eso una interpolación trimestral no
crea observaciones nuevas. Deben presentarse con su etiqueta de incertidumbre y
no como cotizaciones oficiales.

### 4. ¿Cómo reproducir la corrida y publicar el JSON?

Instalar las dependencias del repositorio, ejecutar
`python -m pipeline.run_pipeline` y luego
`python scripts\export_frontend_data.py`. Para la interfaz, desde `frontend`,
ejecutar `npm ci` y `npm run dev`. Para ejecutar verificaciones locales:
`ruff check .` y `pytest`. La salida exportada es
`frontend/public/data/observatorio.json`; la corrida depende de los archivos
Bronce disponibles y de las fuentes que requieran red.

### 5. ¿Qué aporta el linaje y qué resultado está medido?

El reporte de esa ejecución muestra 13.236 valores revisados y trazables, cero
fallos, 3.309 filas diarias, 111 mensuales y una reducción mensual reportada de
96,65 %. Es evidencia de esa corrida, no una garantía de que datos futuros
tendrán el mismo resultado. El linaje permite rastrear valores a sus fuentes
según los metadatos procesados.

### 6. ¿Se puede escalar y monetizar ya?

No debe asumirse. El catálogo tiene 21 cultivos, y la cobertura FAOSTAT depende
del cultivo y país; hay categorías agrupadas o proxies. Antes de vender
reportes/APIs o activar freemium se deben revisar términos y licencias,
atribución, costos de hosting, soporte y mantenimiento. Una arquitectura web
ligera y fuentes públicas no hacen que la operación o el uso comercial sean
automáticamente gratuitos.
