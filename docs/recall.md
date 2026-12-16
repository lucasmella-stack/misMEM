# Cómo busca recall

`recall` pone traits, memories y episodes en un solo ranking: las tres capas compiten por la misma plaza con
RRF. Cada señal aporta `peso / (60 + puesto)` y un recuerdo que encuentran varias señales sube; ninguna capa
conserva un escalón fijo. La saliencia sólo puntúa a las memories: suma `saliencia * 0,0002` a su RRF, por
debajo de un puesto en la cabeza, así que ahí sólo desempata y más abajo puede mover dos o tres plazas; rasgos
y episodios no la llevan. Las constantes están en
`engine/src/recall/` y las variables, en la tabla de [DEPLOY.md](../DEPLOY.md#variables-de-entorno-referencia-única).

## Por palabras (siempre)

FTS5 exige que estén **todas** las palabras de la consulta, sin contar las vacías ("qué", "sobre", "the"...);
si todas son vacías, conserva las largas para no quedarse sin consulta.

### El orden de los candidatos

Las tres capas ordenan por relevancia (`bm25()` de FTS5), y la de memorias pesa el **gist por encima de
los `details`**: una coincidencia en el resumen es mejor prueba que una enterrada en el detalle, y FTS5 las
cuenta igual si no se le dice otra cosa.

El peso se barrió sobre el corpus dorado en modo léxico, con todo lo demás fijo:

| Peso del gist | Aciertos | En la 1.ª | MRR | Ajenas con resultado |
|---|---|---|---|---|
| 1 (sin peso) | 254/432 | 220 | 0,54 | 4/48 |
| 1,5 | 254/432 | 222 | 0,55 | 4/48 |
| **2** | **255/432** | **222** | **0,55** | **4/48** |
| 3 | 255/432 | 222 | 0,55 | 4/48 |
| 5 | 255/432 | 222 | 0,55 | 4/48 |

La ganancia es **una pregunta** y satura en 2, que es el peso más pequeño que la toma entera; subirlo más no
aporta y acerca el ranking a mirar sólo el resumen. Ninguna variante trajo más preguntas ajenas.

Los episodios pendientes ordenan **por fecha**, con el `rank` de FTS5 calculado y descartado. Ordenarlos por
relevancia se probó y se deshizo: sobre el corpus dorado no movía nada (255/432 y 4/48 ajenas con y sin él),
y sobre el banco privado no sumaba un solo acierto en ningún grupo mientras subía los recuerdos devueltos a
preguntas ajenas de 30 a 41. Un episodio pendiente es una nota esperando consolidación, así que la más nueva
es la que vale la pena sacar; el peso del gist de arriba es el que aporta la ganancia, y es independiente.
Lo fija `tests/lexical-order.test.ts`.

### El rescate

Si esa consulta estricta no devuelve nada y las memorias no tienen vectores comparables, `recall` reintenta
con una consulta OR sobre las mismas palabras menos un relleno más amplio: la estricta conserva las palabras de función que un
recuerdo puede contener, y el rescate ignora además verbos y adverbios coloquiales ("puedo", "antes", "cada",
"todo"). La consulta OR conserva las palabras que no aparecen en ninguna memoria de la base ni en ningún
candidato; de la puntuación y del recuento de presencia sí las descarta: en una pregunta larga suelen ser
contexto ("ayer", "oye"), y puntuar por ellas sólo sumaba ruido. No las quita del denominador: el 30 % se mide
sobre las palabras de contenido de la pregunta, contando una vez las que comparten prefijo, aparezcan o no en
la base. La presencia se mide sobre las memorias sin mirar el ámbito y con el prefijo del rescate, así que una
palabra cuenta aunque el candidato luego no la puntúe. Conserva los candidatos que comparten al menos dos
términos, uno de ellos informativo (los que aparecen en el 5 % de memorias más raras, con un mínimo de tres, o
en todas; también el que no aparece en ninguna memoria pero sí en un episodio o rasgo candidato); cuando tras
quitar ese relleno queda una sola palabra de contenido, basta una. Si las palabras presentes no llegan al 30 %
de las palabras de contenido de la consulta entera (sin repetir las que comparten prefijo y como mucho las
primeras 64), no hay rescate: la pregunta habla de otra cosa. Ese tope de 64 acota también los recuentos, para
que el prompt entero de un hook no gaste uno por palabra. Los candidatos
se ordenan por la suma de IDF de los términos que comparten, y después por términos informativos y coincidencias.
Devuelve hasta 3 por capa. El rescate alcanza a rasgos, episodios y memorias, y no altera una búsqueda que ya
encontró algo.

Con capa semántica el rescate apenas suma aciertos, empuja hacia abajo la respuesta buena y trae
memorias de preguntas que no vienen al caso; sin ella es lo que hace aparecer la paráfrasis que la
consulta estricta deja fuera. Por eso sólo se apaga cuando las memorias tienen vectores comparables: un
vector de rasgo o de episodio no puntúa ninguna memoria, y ahí el rescate sigue siendo lo único que trae la
paráfrasis.

La rareza de un término que cuenta para el rescate tiene un suelo de 3 documentos y una fracción del 5 % de
la base, de modo que "pocos" significa lo mismo con 300 memorias que con 3.000. Se calibró con
`mismem-bench --off-topic`: se sube la fracción mientras las preguntas fuera de tema no devuelvan nada, y se
elige la mayor que las deje a cero.

## Por significado (opcional)

Con un servidor de embeddings corriendo, `recall` suma búsqueda por significado: "problemas de plata"
encuentra memorias que dicen "deudas". El modelo por defecto es EmbeddingGemma 2, multilingüe, servido por
`llama-server` en `http://127.0.0.1:8080`. Si ese puerto ya lo ocupa otra cosa, el instalador monta el
servidor en el primero libre y escribe `MISMEM_EMBEDDING_URL`.
Los vectores se guardan como BLOB en la misma SQLite y la búsqueda es coseno en JS, sin extensiones
nativas. Si el servidor no responde, todo degrada silenciosamente a FTS5 puro.

La semántica cubre las tres capas. Las memorias guardan su vector en `memory_embeddings`; los rasgos y los
episodios pendientes, en `layer_embeddings`. Esos vectores se escriben al capturar o cristalizar y en el
backfill, nunca al vuelo en una consulta. En el ranking por significado las tres capas forman una sola lista
ordenada por coseno, con una prima de 0,05 para la memoria consolidada; ninguna capa hereda una posición fija.
Un rasgo exige 0,06 de margen sobre el corte y un episodio pendiente 0,01, porque una regla corta y general se
parece a cualquier pregunta de su tema. Cuando hay vectores, el resultado se queda con el mejor rasgo y como
mucho dos episodios por consulta, elegidos por coseno antes de la fusión: una coincidencia exacta de palabras
no puede adelantar a un rasgo o un episodio que está más cerca por significado. Sin ese tope, los rasgos y los
episodios desplazaban a la memoria concreta que responde. Si la capa semántica está encendida pero ningún
vector de esa capa pasa su margen (porque todavía no los tiene, por ejemplo justo después de actualizar y antes
del primer `mismem-embed`, o porque ninguno se parece lo bastante), el tope se queda con los primeros candidatos
léxicos de la capa. El modo
léxico, sin vectores, no aplica el tope.
Backfill y reindexado: `mismem-embed` (`--status`, `--force`), que recorre memorias, rasgos y episodios
pendientes. Los vectores se normalizan a norma 1
al entrar. Un vector con un componente no finito o con norma cero sólo se pierde a sí mismo: sus
compañeros de lote se guardan igual. En cambio, un vector sin dimensiones o un lote con dimensiones
mezcladas descarta el lote entero a propósito, como si el servidor no hubiera respondido, en vez de
guardar vectores que nunca puntuarían. Una tanda entera de vectores inválidos cuenta como fallida, y
dos seguidas cortan esa pasada (memorias, rasgos o episodios) como si el servidor estuviera caído; la pasada
de la capa siguiente lo vuelve a intentar. El backfill reescribe además los
vectores inválidos que una versión anterior ya había guardado. `--status` cuenta esos vectores
inválidos en `invalid`, sin los marcadores de ruido, que el backfill nunca reescribe.

Habla un solo protocolo, el `/v1/embeddings` de OpenAI, que sirven `llama-server --embedding` y Ollama: otro
servidor u otro modelo se eligen con `MISMEM_EMBEDDING_URL` y `MISMEM_EMBEDDING_MODEL`. Con memorias en
castellano, EmbeddingGemma 2 encontró 34 de 50 paráfrasis frente a 4 de 50 de un modelo pensado para inglés
(medido en la issue #72), y en CPU no gasta VRAM. Con un modelo de la familia EmbeddingGemma van solos sus
prefijos de consulta y documento y un corte de 0,65, el mayor que no pierde aciertos (PR #181); otro modelo
arranca sin prefijos y con 0,5. Un `MISMEM_EMBEDDING_MIN_SCORE` explícito gana siempre.

`scripts/install.sh` lo monta si hay `llama-server` (baja el modelo sólo si se acepta, lo deja como servicio
de systemd de usuario en CPU, y en la GPU con `--embeddings-gpu`); `--embeddings gemma|off` lo elige o apaga
la capa sin preguntas.

Con EmbeddingGemma 2 el corte por defecto también es 0,65: en el golden eval, con 0,5 las 48 preguntas
ajenas traían 5 recuerdos cada una; con 0,65 sólo 11 traen algo y no se pierde ningún acierto, y con 0,66
ya se pierde uno (medido el 2026-10-30, issue #158). Un `MISMEM_EMBEDDING_MIN_SCORE` explícito gana siempre.

La búsqueda sólo compara vectores del modelo configurado. Cada vector guarda además una huella del texto
exacto que se envió al servidor (el prefijo de documento más el texto ya recortado). Cambiar de modelo, de
prefijo de documento o de `MISMEM_EMBEDDING_MAX_CHARS`, o editar el texto de una memoria, un rasgo o un
episodio, reindexa solo en el siguiente backfill (`mismem-embed`): `--status` cuenta en `outdated` los vectores
del modelo activo que ya no coinciden, y `--force` sigue sirviendo para reindexar todo aunque nada haya
cambiado. El prefijo de consulta no entra en la huella: cambiarlo no invalida ningún vector guardado. Todas
las variables, con sus defaults, están en
[DEPLOY.md](../DEPLOY.md#variables-de-entorno-referencia-única).

## Qué devuelve

Cada hit lleva `layer`, `id`, `scope`, su `text`, `created_at` tal cual lo guarda la base y, cuando la
búsqueda los trae, `salience` y `via`. El `recall` por MCP añade además:

- `date`: `created_at` como YYYY-MM-DD en UTC, para que el modelo lea una fecha y no un epoch. Se omite
  cuando el valor no es finito, cae fuera del rango de `Date` o su año no cabe en cuatro cifras (un epoch
  en microsegundos, por ejemplo).
- `details`: el detalle destilado de una memoria. Se omite cuando está vacío.
- `polarity`: la polaridad de un rasgo, `shadow` o `light`. Se omite cuando es `neutral`, porque la
  ausencia ya es el caso neutro.

Dos topes, en puntos de código y con los puntos suspensivos dentro del tope: 2.000 en `text` y 1.200 en
`details`. Cuando alguno se recorta, el hit lleva `truncated: true` sin decir cuál. La copia entera, que no
se recorta, se lee con `mem_get_observation` y el id del hit.

Una búsqueda sin resultados añade dos campos, tanto en `recall` como en el alias `mem_search`,
porque un ámbito mal escrito y una memoria vacía se parecen demasiado:

- `scopes`: los ámbitos que sí tienen memorias, rasgos o episodios pendientes, de más a menos contenido y
  como mucho 20. Los marcadores de ruido no cuentan.
- `hint`: sólo cuando se pidió un `scope`. Dice que ese ámbito no tiene nada que coincida, y que se repita la
  búsqueda sin él o con otro de los de `scopes`; si `scopes` está vacío, dice que la memoria aún no guarda
  contenido.

Con resultados la respuesta no cambia: no lleva `scopes` ni `hint`.

## Medirlo

`mismem-bench` informa la posición del acierto (MRR, 1ª, entre las 3), los recuerdos devueltos por
pregunta y `noiseHits` (marcadores que se escaparon: tiene que ser 0). Se corre antes y después de tocar
`recall/` o `embeddings/`. El banco de preguntas es privado y sale de la propia memoria.
Cómo usarlo en un servidor: [DEPLOY.md](../DEPLOY.md#medir-el-recall).

El eval dorado (`pnpm eval`) mide lo mismo sobre un corpus sintético y público en castellano: una persona ficticia en doce
dominios. Sirve para comparar entre máquinas y para subir el suelo en CI. Desde `engine/`:

```bash
pnpm eval --mode lexico
node dist/eval-cli.js --mode semantico
```

El segundo exige `pnpm build` y las variables `MISMEM_EMBEDDING_*` del servidor de embeddings
([DEPLOY.md](../DEPLOY.md#variables-de-entorno-referencia-única)); `--mode auto` usa el semántico sólo si
ningún lote falló, ni de memorias ni de rasgos o episodios, y hay al menos una memoria con vector; si no,
mide en léxico y la línea `modo:` lo dice. Los datos viven en `engine/eval/golden/`, un `.jsonl` por
dominio; su validación está en `engine/src/recall/golden-corpus.ts` y su carga y medición en
`engine/src/recall/golden.ts`. La puerta de CI
(`engine/tests/golden.test.ts`) exige que el modo léxico no baje del suelo por tipo de `floor.json` ni supere
`lexico_ajenas_max`, y que ningún marcador de ruido llegue al resultado. También comprueba el reparto del
corpus (doce dominios, 40 preguntas por dominio y los tipos esperados) y que `expect` o `evidence` no nombren
un id de pregunta; si el corpus no está, el test falla. Quien mejora el recall sube el suelo en el mismo PR.
El corpus no viaja en el paquete npm (el ejecutor sí, en `dist/`): se corre desde el repositorio.

Línea base del 2026-11-01 (tope 5, aciertos dentro del tope; caduca cuando cambia el corpus):

| Modo | Global | MRR | Paráfrasis | Episodio | Rasgo | Ajenas con algo | Recuerdos por pregunta |
|---|---|---|---|---|---|---|---|
| Léxico | 255/432 | 0,55 | 2/72 | 21/24 | 10/24 | 4/48 | 1,6 |
| Semántico (`embeddinggemma-2`, corte 0,65) | 411/432 | 0,87 | 64/72 | 23/24 | 19/24 | 12/48 | 4,9 |

En el semántico, las tres capas compiten en el mismo ranking: rasgos y episodios pendientes pasan de 0/24 a
19/24 y 23/24. El acierto en primera posición es 355/432 y el de las preguntas que esperan una memoria,
328/384, frente a 329/384 de la línea base sin vectores de capa. El episodio que sigue sin aparecer (`dev-q33`) no es un fallo del ranking: su texto no dice
"Lucía", que está sólo en el ámbito, y otro episodio parecido puntúa algo más alto.

### El corpus dorado

Un objeto JSON por línea, en `engine/eval/golden/<dominio>.jsonl`:

```json
{"type":"memory","key":"dev-01","scope":"lucia/dev","gist":"…","details":"…","days_ago":12,"salience":0.8}
{"type":"trait","key":"dev-t1","scope":"lucia/dev","name":"…","evidence":["dev-01"]}
{"type":"episode","key":"dev-e1","scope":"lucia/dev","body":"…","days_ago":1}
{"type":"query","id":"dev-q01","kind":"parafrasis","query":"…","expect":["dev-01"],"scope":"…"}
```

`details`, `salience` y el `scope` de una pregunta son opcionales. Las claves son únicas entre ficheros;
`expect` nombra cualquiera de ellas y sólo está vacío en `ajena`, una pregunta que no debe traer nada. Un
`gist` que empieza por `[noise] ` o `[pareto:l0] ` es un marcador de ruido: se carga y nunca se devuelve, así que
ninguna pregunta del corpus lo espera (el validador no lo impide: una pregunta así fallaría siempre). Los tipos de pregunta son `literal`, `parafrasis`, `sinonimo`, `coloquial`, `sin_tildes`,
`errata`, `ingles`, `larga`, `clave`, `ambito`, `episodio`, `rasgo` y `ajena`.
