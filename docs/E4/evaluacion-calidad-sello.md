# Evaluación de Calidad, modelos de proceso y Sello TDL

**Corte:** E4-R1, 2026-12-08. Es una autoevaluación de evidencia local; no es
certificación ni auditoría externa.

## ISO/IEC 25010 · calidad del producto

| Aspecto | Evidencia local | Estado |
|---|---|---|
| Adecuación funcional | Pipeline por capas, puerta de datos y flujos de captura documentados | Parcial; no hay aceptación verificable de usuarios |
| Fiabilidad | 57/60 respuestas exitosas en la bitácora de captura | Umbral por intentos (95 %) alcanzado; no prueba uptime continuo |
| Eficiencia de desempeño | Benchmark E3 histórico de replay offline | Medido para su dataset de E3, no repetido como umbral en E4-R1 |
| Seguridad | `pip-audit` sin vulnerabilidades conocidas; Gitleaks configurado en CI | Parcial; no se ejecutó Gitleaks local ni se verificó un resultado de Actions |
| Mantenibilidad | Ruff y pruebas en el workflow; suite local ejecutada | Parcial; `ruff check pipeline tests scripts` encontró RUF046 en `scripts/export_frontend_data.py:230` |
| Compatibilidad/portabilidad | CI Ubuntu/Python 3.11; pruebas locales Windows/Python 3.14 | Parcial; no equivale a matriz de compatibilidad completa |
| Usabilidad/interacción | Interfaz React y guion de demo | Sin prueba documentada con usuarios |
| Robustez estadística | Resultados guardados y supuestos reportados | Parcial; E2 es observacional y MANOVA E3 inválida |

## ISO/IEC 25012 · calidad de datos

| Dimensión | Evidencia de E4-R1 | Estado |
|---|---|---|
| Completitud | 0 nulos críticos en Plata/dataset curado; 0 imputaciones | Cumple para las variables/campos publicados; no hay humedad ni segunda fuente meteorológica |
| Consistencia | 3,312 registros aprobados; 0 rechazos de puerta; duplicados apartados | Evidencia de reglas implementadas y aplicadas |
| Trazabilidad | 13,248/13,248 valores trazables; 0 fallos | Cumple en esta corrida |
| Exactitud/credibilidad | Valores comparados con archivos Bronce | Trazabilidad comprobada, no exactitud frente a estaciones independientes |
| Actualidad | Datos diarios hasta 2026-11-30; captura local registrada hasta 2026-12-02 | Corte explícito; no se afirma actualidad en tiempo real |
| Conformidad | Atribución y términos documentados | Revisión documental; no es dictamen legal ni permiso comercial |
| Disponibilidad/accesibilidad | Bitácora de intentos y archivos CSV/Parquet | No mide disponibilidad continua ni accesibilidad pública |

## Comparación de modelos de proceso

| Modelo | Enfoque | Evidencia/estado en el proyecto |
|---|---|---|
| ISO 9001 | Sistema de gestión de calidad y mejora de procesos | Hay plan SQA y controles técnicos; no hay QMS certificado ni auditoría ISO 9001 |
| MoProSoft | Procesos de desarrollo/mantenimiento de software contextualizados para organizaciones | No existe mapeo de procesos ni evaluación de capacidad documentada |
| SPICE / ISO/IEC 33000 | Evaluación de capacidad y madurez de procesos | No se realizó una evaluación formal |
| CMMI | Capacidad y mejora de procesos organizacionales | No se realizó appraisal ni se declara nivel de madurez |
| PSP/TSP | Medición personal y coordinación de equipo | Hay CSV individuales, pero son incompletos; horas y defectos no permiten una retrospectiva de equipo completa |

La mera mención de una norma o modelo no demuestra conformidad. La auditoría
cruzada sigue pendiente: no se encontró acta con auditores, hallazgos,
responsables, fechas y cierre verificado.

## Umbrales internos usados por el plan SQA

Estos son objetivos documentados del proyecto, no una rúbrica oficial completa
del Sello TDL.

| Criterio | Umbral interno | Evidencia E4-R1 | Estado |
|---|---:|---|---|
| Linaje | 100 % | 13,248/13,248; 0 fallos | Cumple en esta corrida |
| Cobertura de pruebas | ≥60 % | 74.59 % local | Cumple en esta ejecución |
| Captura | ≥95 % de intentos | 57/60 = 95 % | Cumple por intentos del periodo; no es uptime |
| Disponibilidad continua | ≥95 % durante 14 días | La bitácora registra intentos puntuales | No verificado |
| Reprocesamiento | <180 s | Benchmark histórico E3; no se midió tiempo E4-R1 | Parcial, no se acredita para E4-R1 |
| Secretos | 0 hallazgos | No se corrió Gitleaks local; CI solo lo configura | No verificado |
| Completitud | <2 % de nulos | 0 nulos críticos en salida Plata/curada | Cumple en campos publicados; la medición Bronze no se calculó como ese porcentaje |
| Seguridad de dependencias | Sin vulnerabilidades conocidas | `pip-audit -r requirements.txt`: ninguna conocida | Cumple en esta auditoría; no sustituye escaneo de secretos |
| Fuente meteorológica independiente | Segunda fuente real | No hay captura SMN/CONAGUA u OSM | No cumple |
| Auditoría cruzada/cierre | Acta y hallazgos cerrados | Sin acta localizada | No cumple |

## Retrospectiva PSP y calidad de los registros

- El cálculo de captura usa toda la bitácora: 60 intentos, 57 éxitos, 3 fallos
  HTTP 429, 95 %, MTTR aproximado 6.40 s y MTBF aproximado 22.70 h. La
  metodología y limitación están en [psp_metricas.json](../../calidad/psp_metricas.json).
- Los tiempos personales existen, pero contienen registros pendientes o cero
  minutos y no reconstruyen el esfuerzo total individual. Los registros de
  defectos incluyen entradas de “sin defecto”/“pendiente”; no constituyen una
  muestra completa de defectos PSP.
- Retrospectiva: la puerta y el linaje son reproducibles; la gestión de 429
  requiere seguimiento; las horas y defectos no permiten comparar productividad
  ni estimar tendencias de calidad. No se atribuyen resultados a una persona
  sin registro verificable.

## Seguridad y validaciones locales

- `pytest tests --cov=pipeline --cov-report=term-missing --cov-fail-under=60`:
  78 passed, 3 skipped; cobertura 74.59 %.
- `pip-audit -r requirements.txt`: no known vulnerabilities found.
- Gitleaks: no disponible como comando local. La acción está configurada en
  [ci.yml](../../.github/workflows/ci.yml); no hay resultado de Actions
  comprobado en esta revisión.
- `ruff check pipeline tests`: pasó después de los cambios.
- `ruff check pipeline tests scripts` reportó un RUF046 en
  `scripts/export_frontend_data.py:230`, fuera del alcance de CI y ajeno a este
  cierre.

No se declara ausencia de secretos, cumplimiento normativo, certificación ISO,
madurez CMMI ni concesión del Sello TDL sin evidencia correspondiente.
