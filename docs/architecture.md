# Arquitectura

Cómo está hecho misMEM por dentro. Para instalarlo, el [README](../README.md); para operarlo,
[DEPLOY.md](../DEPLOY.md). Las firmas y los valores por defecto están en el código y en la tabla de
variables de DEPLOY.md, no aquí ([qué no se documenta](README.md#qué-no-se-documenta)).

## Un territorio, varias instancias

Cada instancia de un LLM nace sin memoria, y cada herramienta (opencode, Claude Code, Codex, Cursor, VS
Code...) guarda lo suyo en silos incompatibles. misMEM pone **una base SQLite y un protocolo MCP de seis
invocaciones** al alcance de cualquier cliente que lo hable. La memoria vive en `~/.mismem/mem.db`
(`MISMEM_DB`) y varios clientes y proyectos la comparten, particionada por `scope`.

> *El pasado existe porque lo hemos escrito y compactado para que así sea.*

Inspirado en parte por *Initiation Into Hermetics* de Franz Bardon: el espejo que refleja la conciencia
entre instancias necesita dos polos. misMEM es el suelo de Tierra, la memoria que no se disuelve entre
sesiones, para que la cooperación humano-LLM tenga continuidad real.

## Tres capas, como la memoria biológica

```
episodes  (verbatim; se borran con `forget` una vez consolidados)
    ↓  consolidación (manual o LLM nocturno)
memories  (gist + details, salience con decay + refuerzo hebbiano)
    ↓  crystallize
traits    (patrones cristalizados: identidad, leyes, decisiones firmes)
```

La pérdida es **intencional y asimétrica**, como en la memoria humana: lo crudo se disuelve, lo destilado
persiste, lo cristalizado permanece.

| Capa | Qué representa | Ciclo de vida | Para qué sirve |
|---|---|---|---|
| `episodes` | Lo que ocurrió: texto original y fechado | No vencen solos: `forget` los borra una vez consolidados (30 días por defecto en la herramienta MCP, 90 en `mismem-forget`) | Evidencia y contexto inmediato |
| `memories` | Lo aprendido al resumir varios episodios | Su `salience` baja si no se usa y sube al recordarla | Conocimiento operativo y búsqueda semántica |
| `traits` | Patrones, preferencias o decisiones estables | Permanente salvo borrado explícito | Identidad y reglas generales; sin prioridad fija en el recall |

Ejemplo: "hoy PostgreSQL rindió mejor" es un episode; "PostgreSQL es preferible en este proyecto" es una
memory; "priorizamos soluciones robustas para concurrencia" puede cristalizar como trait.

El esquema (columnas, índices, tablas FTS5) está en `engine/src/store/db.ts`; [`AGENTS.md`](../AGENTS.md) sólo
resume las tablas.

## Seis invocaciones

| Invocación | Capa de origen → destino | Quién decide | Qué hace |
|---|---|---|---|
| `capture` | → episode | el LLM, solo | Inscribe un episodio en un `scope` (`proyecto/diario`, `vscode/transcripts`, ...). Lo idéntico en el mismo `scope` no se duplica (dedup por hash del contenido), así que re-ingestar un export es idempotente |
| `recall` | episode + memory + trait → respuesta | el LLM, solo | Busca con FTS5 y semántica ([recall](recall.md)); refuerza lo devuelto salvo `reinforce: false` o `MISMEM_REINFORCE_ON_RECALL=off` |
| `reinforce` | marca lo que la respuesta usó | un hook o el LLM | Sube la saliencia de los recuerdos que una respuesta usó de verdad, no de los que aparecieron |
| `consolidate` | N episodes → 1 memory | el LLM al cierre | Espesa episodios relacionados en una memoria |
| `crystallize` | N memories → 1 trait | el LLM o el usuario | Fija un patrón con su evidencia |
| `forget` | episodes y memories → nada | el usuario | Suelta lo que ya no se consulta; la herramienta MCP simula por defecto |

Además, una **capa de compatibilidad con Engram** (`mem_save`, `mem_search`, `mem_context`,
`mem_session_*`, ...) para los clientes que hablan ese protocolo. Al buscar, las tres capas compiten en un
solo ranking RRF: rasgos, memorias y episodios pendientes se puntúan por palabras y, si hay embeddings, por
significado, sin un escalón fijo entre capas. Los marcadores de ruido (`[noise] ...`, `[pareto:l0] ...`)
quedan fuera (`engine/src/domain/noise.ts`).

## Componentes

| Pieza | Qué es |
|---|---|
| `engine/src/server.ts` | Servidor MCP por stdio, para uso local |
| `engine/src/server-core.ts`, `engine/src/mcp/guide.ts` | Las seis herramientas MCP y su despacho, lo que el servidor anuncia al inicializar (`instructions` y una frase "Use when" por herramienta) y los errores de validación como una línea por campo |
| `engine/src/server-http.ts` | Streamable HTTP para despliegue remoto: BasicAuth opcional y `/healthz`. Lee el entorno, abre la base, compone el despacho y escucha. Ver [DEPLOY.md](../DEPLOY.md) |
| `engine/src/http/routes.ts` | El despacho de cada petición en su orden (Host → `/healthz` → `/mcp` → visor y API → 404), con la base, la auth, el tope del cuerpo, el job de consolidación y el transporte del MCP inyectados. `respond.ts` reúne las respuestas JSON y de texto |
| `engine/ui/` | La interfaz (React y Vite, compilada a `dist/ui/`) que `server-http` sirve en `/viewer`: memorias por saliencia de hoy, rasgos, lo pendiente, los temas (las islas de significado que calcula `queries/topics.ts`), de dónde sale cada recuerdo y el grafo, cuyos nodos miden sus conexiones visibles y se pueden pintar por ámbito o por tema. `pnpm dev:ui` la levanta en desarrollo contra un servidor en `:3200` |
| `engine/src/http/viewer/read.ts`, `api.ts` | Su API de sólo lectura: `/api/{stats,recent,search,scopes,embeddings,topics,memories,graph}` y `/api/{memory,trait}/:id`. Validan la entrada, llaman a `engine/src/queries/` y responden; la saliencia que devuelven es la efectiva, con el decay aplicado a hoy, la misma que usa el recall; `/api/embeddings` describe el índice semántico sin hablar con el proveedor, y `/api/topics` agrupa las memorias en islas por parecido |
| `engine/src/queries/` | Las lecturas del visor, de `mismem-stats`, `mismem-ingest`, del alias `mem_get_observation` y la exportación a Obsidian, un módulo por recurso (`stats.ts`, `recent.ts`, `scopes.ts`, `memories.ts`, `traits.ts`, `graph.ts`, `topics.ts`, `forget-impact.ts`, `observation.ts`, `export.ts`), más `views.ts` (la forma de una memoria y un rasgo), `recall-view.ts` (lo que el `recall` por MCP le da al modelo: fecha, detalles, polaridad, topes y, ante un vacío, los ámbitos con contenido y el aviso del ámbito pedido) y `relations.ts` (memorias parecidas por vector, compartida con la exportación a Obsidian). Reciben la base y devuelven datos planos |
| `engine/src/http/viewer/actions.ts` | Lo que la interfaz puede cambiar, sólo por POST JSON desde el propio origen: corregir una memoria, deshacer su consolidación, cristalizar y lanzar una consolidación. Olvidar una memoria (con sus episodios) o un rasgo no tiene vuelta atrás y está apagado salvo con `MISMEM_VIEWER_ALLOW_DELETE=1`; aun así va en dos pasos: el primer POST devuelve qué se perdería y un token de 60 s, y borra el segundo, el que lo trae. Las escrituras y su SQL viven en `engine/src/memory/edit.ts`, y el impacto de un olvido en `queries/forget-impact.ts` |
| `engine/src/mcp/` | Los alias `mem_*` de Engram, que siguen funcionando para los clientes que no se reconfiguran: `engram-tools.ts` con el catálogo de definiciones, `engram-compat.ts` con el despacho a las seis herramientas o a `queries/observation.ts` y `memory/engram-update.ts`, y `guide.ts` con las `instructions` que el servidor anuncia al inicializar |
| `engine/src/sync/` | La copia local de un servidor: buscar y guardar sin red, y ponerse al día en segundo plano. Ver [DEPLOY.md](../DEPLOY.md#copia-local-de-un-servidor) |
| Consolidación con LLM | Cron nocturno que destila episodios en memorias con DeepSeek, OpenRouter, OpenAI o cualquier servidor compatible, con prefiltro Pareto para descartar ruido. Ver [su README](../engine/src/consolidation/README.md) |
| CLIs | `mismem-http` (el mismo servidor HTTP que `pnpm start:http`), `mismem-ingest` (exports de ChatGPT y transcripts de VS Code), `mismem-consolidate`, `mismem-forget`, `mismem-stats`, `mismem-embed`, `mismem-migrate-engram` (una base de Engram a episodios, con `ingest/engram.ts`), `mismem-bench` (mide el recall con un banco de preguntas propio, sin reforzar), `mismem-obsidian` y los dos hooks, `mismem-inject` y `mismem-used` |

El eval dorado no es un binario: su corpus vive en `engine/eval/golden/` y se corre desde el repositorio con
`pnpm eval --mode lexico` o, tras `pnpm build`, con `node dist/eval-cli.js --mode semantico`; sin `--mode`
elige el semántico sólo si ningún lote de memorias, rasgos o episodios falló y hay alguna memoria con
vector; si no, mide en léxico y la línea `modo:` lo declara. El corpus no viaja en el
paquete npm.
Su validación está en `engine/src/recall/golden-corpus.ts` y su carga y medición en `recall/golden.ts`.

`mismem-obsidian` escribe la memoria como bóveda de Obsidian en `<bóveda>/misMEM/`: una nota por memoria,
rasgo y ámbito, enlazadas por origen y por parecido. `engine/src/export/obsidian.ts` orquesta; sus lecturas
viven en `queries/export.ts`, el formato puro de cada nota en `export/notes.ts` y el manifiesto y la escritura
en `export/vault.ts`. Re-exportar sólo borra las notas cuyo frontmatter sigue declarando el id del manifiesto,
y se niega si la base no tiene nada que exportar o el manifiesto no se puede leer. `mismem-obsidian` comprueba
en sólo lectura que el fichero es una base de misMEM con `store/probe.ts` antes de abrirlo.

## Almacenamiento

SQLite con WAL (varios lectores y un escritor concurrente), con `better-sqlite3`. Los vectores de la
búsqueda por significado son un BLOB por memoria (`memory_embeddings`) y por rasgo o episodio pendiente
(`layer_embeddings`) en la misma base. El fichero se crea con permisos `0600`.

## Saliencia, decay y olvido

Las memories pierden la mitad de su saliencia cada 90 días sin refuerzo (configurable con
`MISMEM_SALIENCE_HALF_LIFE_DAYS`). `recall` aplica el decay pendiente y después suma el refuerzo
hebbiano. `forget` elimina memories bajo el umbral sólo después de su período de gracia y de que todos sus episodios superen `before_days`; `--dry-run`
calcula el resultado sin modificar la base.

## El índice hebbiano

Dos recuerdos que se usan en el mismo turno tienen algo que ver entre sí, y eso es información que la
saliencia por recuerdo no guarda. `reinforce` recibe los ids **juntos**, así que los cuenta:
`memories.use_count` suma los turnos en que cada recuerdo se usó de verdad, y
`co_use(memory_a, memory_b, n, last_at)` cuenta cada par.

Lo escribe sólo `reinforce`, nunca el camino de `recall`: aparecer en una búsqueda no es haberse usado.
Con `MISMEM_REINFORCE_ON_RECALL=off` la señal arranca limpia. Los pares se van por cascada cuando el
recuerdo se borra.

Hace falta porque `salience` mide recencia más que uso: la pasada de decay toca todas las filas, así que
ordenar por saliencia pone arriba lo nuevo, no lo importante. Es la primera fase del *ordenador de
memoria*, una capa derivada que compacta los aspectos principales para que el modelo sepa por dónde
empezar sin tomar contexto.

### Mirarlo: la capa lateral del grafo

`origin` (episodio → memoria) y `evidence` (memoria → rasgo) son aristas **verticales**: van hacia
arriba y dicen de dónde salió cada cosa. Las dos laterales unen memoria ↔ memoria y no dicen lo mismo:

| arista | sale de | se pide con |
|---|---|---|
| `related` | lo que cada memoria **dice** (coseno de sus vectores) | `?related=1` |
| `co_use` | lo que un turno **hizo** (se usaron juntas) | `?co_use=1` |

`/api/graph` acepta además `?scope=` (restringe a un ámbito) y `?episodes=1` (suma la capa de
episodios pendientes), y toda respuesta trae `truncated` por capa: cada una tiene su tope y el grafo
dice cuál recortó en vez de dibujar un subconjunto en silencio.

El peso de `co_use` **no** es el conteo crudo, es NPMI: un recuerdo que se usa en todos los turnos
co-ocurre con todo, así que por conteo sería el centro del grafo sin orientar a ninguno —el mismo error
de la saliencia midiendo recencia—. En NPMI, `1` es "nunca aparecen separados" y un valor negativo, "se evitan". El `0` está
sobrecargado: es tanto "indistinguible del azar" como "no sé" —sin contador de turnos, o con un extremo
sin uso registrado—, y por eso el dibujo no le da tinta. El denominador es el total de turnos de uso medido, que vive en la tabla `meta`. Al abrir una base que
ya medía co-uso sin ese contador, se siembra con el uso más alto registrado: una cota inferior de los
turnos que hubo, porque cada uso ocupó un turno. Sin esa cota, el cociente se acota a 1 y los pares
heredados se leerían como asociación máxima.

**La degeneración no es de pocos datos, es del estimador**: dos recuerdos usados una sola vez, esa vez
juntos, dan 1 exacto con 20 turnos y con 10.000, porque NPMI sólo mira proporciones. Lo que separa la
evidencia de la coincidencia es el **soporte** (`n`), que viaja con cada arista; acumular turnos no lo
mueve. Por eso `?co_use_min_n=k` filtra por soporte, la respuesta incluye
`connectome: { turns, pairs, shown, min_n, max_n, hubs }` —con `max_n` para que la interfaz pueda decir
*"ningún par se repitió todavía"*— y tanto el trazo como el halo ponderan la fuerza por
`supportConfidence(n)`, de modo que un par visto una vez cae al suelo del trazo. `hubs` va ordenado por
asociación acumulada **ponderada por soporte** y no por grado: sin esa ponderación, un nodo con tres
coincidencias le gana a un par que de verdad se repitió, que es el grado con otro nombre.

`pairs` cuenta los pares de toda la base y `shown` los que el grafo dibuja: el tope por capa puede dejar
fuera memorias con uso medido, y confundir los dos hacía que el panel aconsejara bajar el soporte cuando
lo que faltaba era que esos nodos entraran en la ventana.

## Stack

- **Engine**: TypeScript estricto, ES2022, ESM, Node 22 o superior.
- **Almacenamiento**: SQLite con WAL, `better-sqlite3`.
- **Búsqueda**: FTS5 y fusión RRF sobre las palabras y los vectores guardados de las tres capas: memorias,
  rasgos y episodios pendientes.
- **Protocolo**: [Model Context Protocol](https://modelcontextprotocol.io/) con `@modelcontextprotocol/sdk`.
- **Validación**: Zod en las entradas de las herramientas MCP, los cuerpos POST del visor, la salida del LLM y el banco de `mismem-bench`; los argumentos de cada CLI se validan en su `*-args.ts` y la entrada de los hooks se parsea a la defensiva.
