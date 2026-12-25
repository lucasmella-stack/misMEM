# Changelog

## Sin publicar

### Una copia local que sigue a un servidor

- Cada `recall` viajaba hasta el servidor, y sin red no había memoria. Con `MISMEM_SYNC_URL`, `mismem-http`
  mantiene una copia local: busca y guarda en ella, sube lo nuevo y baja lo que cambió. El servidor no
  necesita ningún cambio. Ver `DEPLOY.md`, «Copia local de un servidor».
- Las bases viejas tienen alguna fecha guardada como texto: se entiende, y una fila ilegible se salta y se avisa
  en vez de frenar la copia entera.
- `GET /api/sync` dice si la primera copia terminó, si ya busca por significado, cuántos episodios faltan subir y el último error.

## 0.9.5 — 2026-12-18

### 179 descripciones de tests estaban en inglés

- `AGENTS.md` pide las descripciones de `it()` y `describe()` en castellano neutro, y 179 de las 1246 (el
  14 %) seguían en inglés, repartidas por 24 ficheros. Nada lo vigilaba: `comments.test.ts` sólo mira el
  idioma de los comentarios, que es el contrario.
- Traducidas las 179, sin tocar una sola línea de código: el diff son 179 cadenas y nada más.
- Y lo que impide que vuelva a pasar: `engine/tests/test-language.test.ts` es el espejo de la regla `lang`
  de `comments.test.ts`. Busca inglés en vez de castellano, porque exigir castellano marcaba como error los
  180 `describe()` que sólo nombran una función (`describe("recallHybrid")`). Un verbo inglés en tercera
  persona basta —ninguno en castellano acaba en `-s`—; las palabras funcionales necesitan dos, porque un
  título puede citar un nombre inglés.

### CI se queda sin imágenes cuando Docker Hub corta las descargas anónimas

- Cinco jobs arrancan una herramienta que vive en Docker Hub (hadolint, actionlint, gitleaks y la base
  `node:22-alpine`). Se bajaban **sin cuenta**, por el cupo anónimo que se reparte entre los runners de la
  misma IP: el 16 de diciembre de 2026 Docker Hub empezó a contestar `authentication required`, los cuatro
  jobs murieron con código 125 **antes de revisar nada** y, como el ruleset de `main` los exige, bloquearon
  los merges durante horas.
- Ahora antes de cada descarga va `.github/actions/login-dockerhub`, con los secretos `DOCKERHUB_USER` y
  `DOCKERHUB_TOKEN` (un token de sólo lectura). Sin secretos el login se salta y se baja como antes, así
  que una PR desde un fork, que no recibe secretos, sigue funcionando igual.
- `docker.yml` le pasa los dos secretos a `ci.yml` uno por uno: un workflow llamado no los hereda, y
  `secrets: inherit` lo rechaza zizmor.

### La tabla de variables de `DEPLOY.md` mentía en dos defaults

- `MISMEM_HOOK_MAX_MEMORIES` decía `3` y el código usa **5** (`docs/hooks.md` ya explicaba por qué es 5);
  `MISMEM_HOOK_MIN_SHARED` decía `3` y el código usa **2**.
- Faltaba `MISMEM_INSTALL_GEMMA_PORT`, que `scripts/install.sh` sí lee, cuando `AGENTS.md` dice que esa
  tabla es la lista completa.
- `CONTRIBUTING.md` decía que el agente propio corre los tests con `--testTimeout=20000`; son **180000**.
- Y lo que impide que vuelva a pasar: `engine/tests/deploy-env.test.ts` compara los defaults de los hooks
  que están en la tabla con las constantes del código, y comprueba que toda `MISMEM_INSTALL_*` que lea el
  instalador esté documentada.
### `crystallize` aceptaba por MCP evidencias que el visor rechazaba

- La comprobación de que las memorias de la evidencia **existan** y sean **del mismo ámbito** vivía sólo en
  el visor (`crystallizeFromUi`). Por MCP, `crystallize` sólo pasaba Zod: un modelo podía dejar un rasgo
  apoyado en memorias inexistentes o de otro ámbito, que nadie puede leer desde ahí.
- La regla baja a `engine/src/memory/crystallize.ts`, así que la usan los dos caminos y hay una sola copia.
  El visor sigue respondiendo **400** con el mismo mensaje; por MCP sale como error de la herramienta.
- De paso, la evidencia repetida **deja de contar dos veces**: la misma memoria citada dos veces es una
  sola prueba, y antes sumaba 2 a la fuerza del rasgo por MCP (el visor ya la deduplicaba).
- `memoryScopes` (en `queries/memories.ts`) se queda sin consumidor y se retira.
### El visor dejaba la página con 72.512 px de scroll vacío

- Una memoria importada de ChatGPT deja **un ámbito por conversación**: la barra lateral pintaba
  **1818 filas** y estiraba el documento a 72.512 px sobre una ventana de 905, así que la página scrolleaba
  al vacío. Medido en producción: la lista sola ocupaba 72.754 px.
- Ahora la barra pinta **50 ámbitos como mucho**, con un filtro para llegar al resto y un aviso de cuántos
  quedan fuera. El ámbito elegido se muestra siempre, aunque el tope o el filtro lo dejen afuera.
- Comprobado sobre la pantalla con 1819 ámbitos: la lista pasa de 72.754 px a **2.034 px** y el documento
  se queda en el alto de la ventana.
- **No reproducido en local**: con el mismo bundle, el mismo navegador, el mismo tamaño de ventana, 1819
  ámbitos, 4429 memorias y hasta con la latencia de la API imitada, el documento no crecía. En producción el
  salto ocurre a los 690 ms, cuando llegan los 1818 hijos, **con el `nav` ya en `overflow-y: auto` y la
  grilla en `overflow: hidden`**: los contenedores están puestos y el documento crece igual, y después no
  encoge aunque el contenido encoja. El arreglo quita la condición (no pintar 1818 nodos), no el mecanismo
  del navegador, que sigue sin explicación.

## 0.9.4 — 2026-12-16

### La imagen arm64 se construye en un runner arm64, sin emular

- **Publicar dependía de qué emulador le tocara al runner.** El `linux/arm64` iba emulado con QEMU y el
  `pnpm install` moría con SIGILL (exit 132) de forma intermitente: **4 fallos de 8 corridas**, todos resueltos
  relanzando el mismo job sin tocar una línea. Costó la imagen de la 0.9.2, que quedó tageada sin publicar.
- Tres explicaciones se probaron y cayeron: el digest de Node (falla también con el viejo),
  `setup-qemu-action` (relanzado con ella puesta, pasa) y cuál emulador toca (con el de buildkit falló 2 de 2,
  pero con el del host pasó 4 y falló 2). Fijar la versión de QEMU tampoco habría servido: `tonistiigi/binfmt:latest`
  es hoy la 10.2.3, y los dos fallos del tag fueron con ésa.
- **Así que se deja de emular.** `docker.yml` construye cada arquitectura en su runner nativo —`ubuntu-latest`
  y `ubuntu-24.04-arm`, gratis en repos públicos—, cada job publica sólo por digest y un job `merge` arma la
  lista de manifiestos con los tags, comprobando que traiga las dos arquitecturas. `setup-qemu-action`
  desaparece de los dos workflows.
- El gate hace lo mismo: `docker-build` vuelve a `linux/amd64` y nace `docker-build-arm64`, nativo, en las
  ramas `chore/release-*` y en los PR con la etiqueta `needs-arm64`. Al ser nativo **además arranca la imagen
  y espera a `/healthz`**, cosa que el build emulado no podía hacer.
- `DEPLOY.md`, [`docs/standards/releases.md`](docs/standards/releases.md) y
  [`docs/standards/security.md`](docs/standards/security.md) quedan al día: el `packages: write` ahora está en
  dos jobs.
- **Probado con un tag `v0.9.4-rc1` de verdad**, porque un `workflow_dispatch` sobre un tag corre el workflow
  tal como está *en ese tag*: los dos builds nativos pasaron y la imagen se publicó con las dos arquitecturas.
  El tag y su imagen se borraron después.
- La comprobación del manifiesto **compara el campo con `jq`, no la cadena**: el índice viene indentado
  (`"architecture": "amd64"`), así que buscar el texto sin espacio no encontraba nunca nada y daba por mala
  una imagen correcta. Lo cazó esa prueba con el `rc1`. Exige además `os == "linux"`, porque las entradas de
  atestación van como `unknown/unknown`.


### Los scripts no vuelven a mentir por `pipefail`

- **El instalador reportaba mudo a un servidor MCP que respondía.** La comprobación final canalizaba el
  servidor hacia `grep -q`, que deja de leer con la coincidencia: el servidor moría por SIGPIPE y
  `set -euo pipefail` daba el pipeline por fallido. Es el mismo fallo que ya se arregló en `port_taken`, en
  el mismo script. Ahora se juzga por lo que respondió, con `case`, y no por el código de salida de la
  tubería.
- **Un test estático lo impide de ahora en más**: `engine/tests/shell-scripts.test.ts` falla si un script con
  `pipefail` canaliza hacia `grep -q`, `head` o `read`. `shellcheck --severity=error`, que es lo que corre en
  CI, no conoce esta familia de bug.
- Por prevención, el paso del gate que comprueba que el tarball lleve la interfaz deja de usar una tubería.
  Hoy no falla —los `run` de los workflows van con `bash -e`, sin `pipefail`— pero se rompería en silencio en
  cuanto alguien les ponga `shell: bash`.
- El porqué queda en [`docs/standards/code-style.md`](docs/standards/code-style.md#shell) y la trampa en la
  lista de `AGENTS.md`.


### El instalador veía libre un puerto ocupado

- `port_taken` canalizaba `ss -ltn` hacia `grep -qE`, y con `set -euo pipefail` eso tiene una carrera:
  `grep -q` sale con la primera coincidencia y cierra la tubería, `ss` muere por SIGPIPE con 141 y el
  pipeline entero se da por fallido, así que **un puerto ocupado se reportaba libre**. Depende de cuánto
  tarde `ss` en volcar, o sea de cuántos sockets haya en la máquina.
- La consecuencia es la que el propio comentario del bloque quería evitar: en una máquina cargada el
  instalador deja `llama-server` configurado en un puerto que no va a poder abrir, **sin avisar**, porque
  tampoco se imprime la línea de mudanza. Y si los veinte puertos siguientes se ven ocupados, se queda en el
  pedido igual de callado.
- Ahora el volcado se guarda y se filtra con un here-string, sin tubería. Lo cubre un caso nuevo con un `ss`
  de mentira que imprime el socket y después 200.000 líneas: es determinista y no necesita puerto real.

### El test del instalador ya no toca el checkout

- `tests/installer.test.ts` ejecutaba `scripts/install.sh` con el `$REPO` **real**, y el instalador hace
  `cd "$REPO/engine"` y corre ahí `pnpm install --frozen-lockfile` y `pnpm build`
  (`scripts/install.sh:151`-`158`): los tests le reinstalaban y le recompilaban el checkout a quien los
  corría. En una máquina de desarrollo pnpm llegó a querer purgar el `node_modules` del repo y, sin TTY,
  abortó con `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`, tumbando la suite y con ella un `pnpm publish`.
  Con TTY, o con `CI=true`, lo habría borrado.
- Ahora cada caso corre el instalador contra una **copia** con lo único que mira (`scripts/install.sh`,
  `engine/package.json` y `engine/dist/server.js`) y con un `pnpm` que no hace nada, en un directorio propio
  detrás del `bin` del sandbox para que los dos casos que gobiernan pnpm sigan mandando. El paso 1 queda sin
  nada que hacer y es el paso 2 —la elección del puerto— el que esos casos prueban. El fichero baja de ~9,4 s
  a ~3,3 s.
- Un caso nuevo vigila la hermeticidad: afirma que el `dist` y el `node_modules` del checkout no cambian al
  instalar, tratando «ausente» como estado válido porque en CI los tests corren antes del build.
- Se aprieta un assert que no probaba nada: «sin pnpm» se conformaba con que la salida contuviera `pnpm`, y
  eso lo cumple también `pnpm: command not found`, que es justo lo que sale cuando se cae la guarda.

## 0.9.3 — 2026-12-16

### El gate construye la imagen para arm64 antes de publicarla

- La 0.9.2 se tageó pero **su imagen no se publicó**: `build-push` murió con SIGILL (exit 132) construyendo
  `linux/arm64`, que va emulado con QEMU (`qemu: uncaught target signal 4` durante `pnpm install`).
- La causa **no es el repositorio**: el mismo commit falla o pasa, y relanzar el job sin tocar una línea
  alcanza. Sobre ocho corridas no se encontró qué lo decide. Se probaron y cayeron dos explicaciones: el
  digest de la imagen base de Node, que había subido de 22.23.4 a 22.23.5 (el build también falla con el
  viejo), y `setup-qemu-action`, que sólo tiene el workflow del tag (relanzado con ella puesta, pasa). La
  pista del emulador tampoco se sostiene: con el de buildkit (`/dev/.buildkit_qemu_emulator`) falló 2 de 2,
  pero con el del host pasó 4 veces y falló 2, la segunda en el tag de esta misma versión. El digest se queda
  en 22.23.4 porque es el que tiene una publicación detrás, **no porque se haya demostrado que el otro rompa**.
- Lo que sí cambia es cuándo se entera uno: el `docker-build` del gate construía **sólo `linux/amd64`**, así
  que el arm64 no se tocaba hasta que existía un tag. Ahora construye las dos arquitecturas en las ramas
  `chore/release-*` y en cualquier PR con la etiqueta `needs-arm64`: paga el build lento quien va a publicar,
  y un tag ya no es el primero en enterarse. Si falla por el emulador, se relanza el job.

## 0.9.2 — 2026-12-16

> **Esta versión no tiene imagen publicada.** Su `build-push` murió con SIGILL construyendo `linux/arm64`
> bajo QEMU —un fallo del emulador, no del código: el mismo commit pasa al relanzarlo— y nadie relanzó el
> job a tiempo, así que `ghcr.io/lucasmella-stack/mismem-brain` se quedó en la 0.9.1. El código de la 0.9.2
> está en la 0.9.3, que sí publica; quien use la imagen pasa de 0.9.1 a 0.9.3.

### El error de un banco roto ya no imprime parte del banco

- `mismem-bench` llevaba el mensaje de `JSON.parse` tal cual, y Node mete en algunos de esos mensajes una
  ventana del texto que falló (`Unexpected token 'c', ..."literal":cuanto le "...`). El banco es privado y
  sale de la memoria de cada persona, así que ese fragmento podía acabar pegado en un issue o en una PR
  pública. Ahora el error dice la línea y qué campos fallaron, nunca su contenido.
### El escapado de FTS5 tiene test

- `escapeFts` no lo nombraba ningún test y ninguna consulta de la suite llevaba sintaxis de FTS5. Ahora hay
  nueve casos que fijan la invariante medida: ninguna consulta de una persona llega a FTS5 como expresión,
  porque la tokenización parte por todo lo que no sea letra o número y descarta `AND`, `OR` y `NOT` por
  cortos; `NEAR` es el único operador que sobrevive, y el entrecomillado lo convierte en palabra. El test de
  `escapeFts` se verificó rompiendo `quoteFts` a propósito.

### El install de CI aguanta un enlace flojo

- El agente de Woodpecker vive en un servidor de casa con el enlace por WiFi, y `pnpm install`
  murió dos veces con `The operation was aborted due to timeout` **sin llegar a correr un test**.
  El paso baja la concurrencia de red a 4 —el default de 16 es lo que satura un enlace débil— y
  añade `npm_config_fetch_retries` y `npm_config_fetch_timeout`, para que un corte de segundos no
  tire una corrida de diez minutos.

### Los topes de reloj de los tests se adaptan a una máquina lenta

- El job de Woodpecker, que corre en un servidor de casa con las dos versiones de Node a la vez,
  fallaba por **timeout** en `ingest-engram` e `installer` con el código en verde: un test que lanza
  un proceso tarda ahí entre 8 y 17 veces lo que en una portátil (el CLI de `mismem-migrate-engram`
  corre en 1,2 s y se cortaba a los 20 s). Los topes pasan por `wallClock()`
  (`engine/tests/support/wall-clock.ts`), que los multiplica por `MISMEM_TEST_SLOWNESS`: en una
  portátil no cambia nada —los 3 s de socket de `server-http` siguen siendo 3 s, que es a propósito,
  porque un hijo colgado tiene que fallar rápido— y el pipeline pone `6`. Serializar la matriz no es
  alternativa: los dos pasos compartirían un workspace entre dos ABI de Node y rompería
  `better-sqlite3`.

### Un mismo turno se contaba dos veces en el conectoma

- El servidor MCP le pide al modelo que llame a `reinforce` tras responder, y el hook `mismem-used` lo
  llama en el `Stop` por el mismo turno. `reinforce` registra un turno en cada llamada, así que en una
  instalación con hooks —la que deja el instalador— el turno, cada `use_count` y cada par se contaban
  **dos veces**. Ese contador es el denominador del NPMI del conectoma, de modo que la asociación de
  todos los pares salía desviada, y un denominador ya inflado no se puede recomponer hacia atrás.
- Lo resuelve el hook y no el servidor: el servidor no sabe si el cliente tiene hooks, y el hook sí ve lo
  que hizo el modelo. Si el último turno ya trae una llamada a `reinforce`, `mismem-used` se aparta y se
  queda con los ids del modelo, que además son mejor señal. Un cliente sin hooks no pierde nada, porque
  allí el modelo es el único que llama (#274).

### El gist pesa más que el detalle en la búsqueda

- `memories_fts` indexaba `gist` y `details` **sin pesos**, así que una palabra enterrada en el detalle
  puntuaba como la misma palabra en el resumen. Pasa a `bm25(memories_fts, 2, 1)`, barrido sobre el corpus
  dorado: la ganancia es de una pregunta (254/432 a 255/432, MRR 0,54 a 0,55) y satura en 2, sin traer más
  preguntas ajenas. El barrido está en [docs/recall.md](docs/recall.md) (#273).
- Los **episodios pendientes siguen saliendo por fecha**. Ordenarlos por relevancia se probó en esta misma
  versión y se deshizo antes de publicarla (#272, revertido en #279): sobre el corpus dorado no movía nada
  (255/432 y 4/48 ajenas con y sin él) y sobre el banco privado no sumaba un acierto en ningún grupo
  —literal 75/80, paráfrasis 25/80— mientras subía los recuerdos devueltos a preguntas ajenas de 30 a 41, un
  37 % más de material para consultas que no deberían devolver nada. Eso pesa porque el hook de inyección
  mete ese resultado en cada prompt.

### El job de tests corre también en Woodpecker

- **El test del instalador "sin pnpm" perdía `node`** en la imagen `node:*-bookworm`, donde `node` y el
  shim de `pnpm` de corepack comparten `/usr/local/bin`: al quitar esa carpeta del PATH desaparecían los
  dos. Ahora `node` va en una carpeta propia, y un test lo comprueba con los dos en el mismo sitio (#260).
- **Cada instalación del test volvía a descargar pnpm**: el sandbox cambia `HOME` y corepack guarda allí
  su caché. Una descarga cortada a medias hizo fallar una ejecución. Ahora usa la caché real (`COREPACK_HOME`).
- **`.woodpecker/test.yaml`** repite el job `test` de `ci.yml` en el agente propio, con menos workers y
  un límite por test de 20 s: cuatro tests tardaban entre 5,1 y 8,4 s con las dos versiones de Node a la vez.

### La consulta larga dejaba el recall sin parte semántica

- **La consulta del `recall` no se recortaba antes de embeberla**, a diferencia de los documentos. Un
  prompt largo (el hook de inyección manda el mensaje entero) superaba el contexto de EmbeddingGemma 2
  (2048 tokens), el servidor rechazaba la petición y el `recall` seguía solo con la búsqueda léxica, sin
  avisar. Ahora la consulta se corta al menor de 2000 caracteres y `MISMEM_EMBEDDING_MAX_CHARS`: medido
  contra el servidor real, 2000 caracteres de JSON o base64 dan unos 1480 tokens, mientras que 4000 ya
  pasaban de 2048. Tests en `tests/embeddings-provider.test.ts`.

## 0.9.1 — 2026-11-02

### Siete limpiezas del visor: cada decisión en un solo sitio

- **La paleta por ámbito se calculaba dos veces**, en `GraphView` y otra vez en `GraphPanel` sobre la
  misma entrada. Ahora la deriva quien dibuja y el panel la recibe, como ya pasaba con los temas.
- **El ranking de temas por miembros dibujados estaba escrito dos veces**, y la copia del componente
  no la cubría ningún test aunque su comentario declarara el invariante. Sale a `rankTopicsByDrawn`,
  que consumen el reparto de colores y la leyenda.
- **El grosor fijo de una arista `related` era un literal** en `paint.ts` mientras la calibración de
  `lib/graph.ts` citaba la cifra en prosa: ajustar uno dejaba el otro mintiendo en silencio. Pasa a
  ser `RELATED_EDGE_WIDTH`.
- **Dos JSDoc estaban desplazados** y documentaban la función de al lado: `neighborsOf` y
  `scopePalette` se habían quedado sin cabecera y otras dos tenían dos.
- **El recorte de la profundidad era un ternario anidado dentro de una prop JSX**, con su rama del
  medio inalcanzable desde el panel. Sale a `asDepth`, con su test.
- **El único trazo de lienzo que vivía en el componente** pasa a `paint.ts`, que es el dueño del
  dibujo, y queda probado como el resto.
- El JSDoc de `accumulateCoUse` citaba el fichero equivocado: el test que lo ata a `hubs()` está en
  `tests/support.test.ts`.

### Salir del visor puede fallar y decirlo, y el grafo oculto no se vuelve a pedir

- El botón de salir navegaba al formulario de entrada **pasara lo que pasara**: iba con `.finally()`,
  así que una salida que falló se veía exactamente igual que una que funcionó, con la cookie todavía
  viva. Ahora sólo navega si el servidor confirmó, y si no lo dice. Sus dos rutas pasan a ser
  relativas, como las de `api.ts`, para que misMEM siga funcionando montado en otra ruta.
- La pestaña del grafo está `forceMount`, así que sus dos consultas seguían activas con la pestaña
  oculta: editar una memoria desde otra pestaña volvía a pedir `/api/graph` y, con el color por tema,
  `/api/topics`, que son las dos lecturas más caras del visor (un coseno por par cada una). Quedan
  condicionadas a que la pestaña esté a la vista; el dibujo sigue en la caché y se refresca al volver.

### La cámara del grafo vuelve a encuadrar al cambiar de ámbito

- El encuadre se hacía una sola vez por montaje y la pestaña del grafo está `forceMount`, así que
  nunca se desmonta: sólo el **primer** grafo de la sesión quedaba encuadrado. Pasar de un ámbito de
  cuatrocientos nodos a uno de tres dejaba la cámara en el encuadre viejo, con el dibujo nuevo fuera
  de vista. El ref pasa a guardar **qué** ámbito se encuadró, en vez de que se encuadró algo.

### El visor vuelve a avisar de un vector que ya no coincide con su texto

- El motor cuenta en `outdated` los vectores del modelo y el ancho activos cuya huella dejó de
  coincidir con el texto, que es lo que pasa al editar el gist de una memoria. El tipo que declara la
  interfaz no tenía ese campo, así que `embeddingWarning` sólo miraba `missing`, `stale_model` y
  `stale_dims`: los tres quedaban en cero y **el visor decía que el índice estaba al día** mientras
  `mismem-embed --status` sí lo contaba.
- Un contador que el servidor dejara de mandar producía «El índice semántico no está al día: .», con la
  lista vacía. Ahora, sin nada que enumerar, no hay aviso.

### Tres tests que el visor no tenía, y uno que no probaba lo que decía

- **El filtro por ámbito de los temas no lo ejercitaba nadie.** `queries/topics.ts` enciende una rama
  del `WHERE` cuando se le pasa `scope`, y ninguno de sus ocho tests se lo pasaba: borrarla dejaba la
  suite entera verde y la pestaña Temas ignorando el ámbito por el que navega el resto del visor.
- **`respeta el orden en que el motor rankeó los hubs`**: el test que decía «ordena la entrada por
  asociación» tenía un solo hub en su `summary`, así que con un orden invertido seguía pasando. Pasa a
  llamarse por lo que comprueba y el orden se prueba aparte, con dos.
- **El conjunto de claves de `/api/embeddings`** queda fijado: que la URL del proveedor no salga ya
  estaba probado, pero un campo nuevo en el estado entraba a la respuesta sin que nadie lo decidiera.
- Los temporizadores falsos se restauran en un `afterEach` y no dentro del cuerpo del test: si ese test
  fallaba antes de llegar a su última línea, se filtraban al siguiente y lo colgaban por una razón
  ajena.

### El instalador dice por qué falló, y sus tests dejan de llenar /tmp

- `scripts/install.sh` corría `pnpm install --frozen-lockfile >/dev/null` y `pnpm build >/dev/null`.
  **pnpm escribe sus errores en stdout**, así que una instalación que abortaba por un lockfile que no
  cuadra moría sin imprimir una sola línea útil. La salida se guarda y se imprime sólo si el comando
  falla.
- `tests/installer.test.ts` creaba un directorio temporal por sandbox y no borraba ninguno: había 248
  acumulados, 380 MB. Se borran en el `afterEach`, como pide
  [docs/standards/tests.md](docs/standards/tests.md).

### El log de la consolidación deja de llevar el texto de una memoria

- Al descartar una memoria destilada por quedarse sin evidencia, el log imprimía sesenta caracteres
  de su `gist`. Ese log sale por `console.log` desde el CLI y es el `job.log` que el visor pinta, así
  que era dato del usuario en un log, que `AGENTS.md` prohíbe sin matices. Ahora lleva el ámbito y
  cuántos episodios había citado, que es lo que hace falta para distinguir un descarte de un fallo.

### El README dice lo mismo con menos palabras

- El párrafo del instalador eran ciento setenta palabras en un bloque, con detalles que ya están en su
  `--help` (`REPLACE_EXISTING`, qué respeta de cada cliente). Baja a dos párrafos cortos y el resto se
  consulta donde vive.
- Las celdas más largas de la tabla y el pie de las capturas se recortan sin perder qué hace cada cosa.
- «Qué es y por qué» y «Privacidad» quedan como estaban: una es el argumento y la otra dice qué sale de
  la máquina. Recortarlas sería quitar sustancia.

## 0.9.0 — 2026-11-01

### El README y la arquitectura cuentan lo que el motor hace hoy

- La tabla del README no mencionaba los temas, el eval dorado, el estado del índice semántico, el
  formulario de entrada del visor ni lo que el servidor MCP le anuncia al modelo. Todo eso entró en las
  últimas versiones y no estaba contado donde primero se mira.
- `docs/architecture.md` describía la interfaz sin su pestaña de temas ni el grafo por tema o por
  conexiones.
- El logo, las dos capturas del grafo y la configuración de Dependabot quedan como estaban.

### El grafo se puede pintar por tema, no sólo por ámbito

- *Ajustes del grafo* cambia **Color por ámbito** por una elección de tres: **ámbito, tema o ninguno**.
  Por tema, cada nodo toma el color de la isla semántica a la que pertenece, y la leyenda los nombra
  con la memoria más saliente de cada una.
- La paleta se reparte entre **los temas que están dibujados**, no entre los más grandes del total.
  Es la misma regla que ya seguía la de ámbitos: la paleta es corta y gastarla en temas que casi no
  salen en pantalla deja un dibujo donde no se pinta casi nada. Medido sobre una base real, pasa de
  74 a 85 nodos pintados de los 600 que se dibujan.
- Los temas se piden sólo cuando pintan, y con la misma clave de consulta que la pestaña *Temas*:
  llegando desde ahí, los colores ya están en mano.
- Un rasgo conserva su color de marca pinte quien pinte: es la capa que organiza a las demás.
- Las filas del panel (interruptores, deslizadores, secciones y la elección nueva) pasan a
  `components/graph/PanelRows.tsx`: el panel se había comido el trinquete de 400 líneas.

### Los marcadores de ruido dejan de ocupar un vector

- Un marcador (`[noise] ...`, `[pareto:l0] ...`) no compite en el recall ni gasta un embedding, pero
  las bases anteriores a esa regla todavía arrastraban los suyos. Al abrir, se borran: son dato
  derivado y no cuesta nada regenerar lo que haga falta.
- Medido en una base real: **235 de 3.887 vectores (el 6 %) eran marcadores**. Ensuciaban cualquier
  lectura que fuera a la tabla de vectores directamente — agrupando las memorias por parecido, la
  segunda isla más grande eran 235 avisos de «episodios sin señal» pareciéndose entre sí.
- El camino que escribe vectores ya los excluía, así que no vuelven a aparecer.

### Una pestaña de temas: qué recuerdos hablan de lo mismo, aunque vivan en ámbitos distintos

- El conectoma mide **qué se usó junto**, y hace falta uso acumulado para que diga algo. Encima de las
  mismas memorias hay un segundo grafo que ya está lleno: **el de los vectores**, que mide qué se
  parece a qué. *Temas* lo muestra como islas.
- Cada isla trae su tamaño, **de qué ámbitos sale** y la memoria más saliente como puerta de entrada.
  Lo que no se ve navegando por ámbito es justo eso: un tema que cruza tres.
- El corte es **0,85**, medido sobre 3.652 memorias reales: a 0,80 un solo bloque se come el 66 % de
  todo y a 0,88 la isla mayor baja a 17. A 0,85 se parten en 409 islas con la mayor al 6 %.
- El coste es un coseno por par, o sea cuadrático, así que mira **las 1.500 memorias más salientes**:
  1,8 s sobre una base real. Sin tope, una petición se quedaría colgada calculando un mapa que nadie
  pidió exhaustivo.
- `GET /api/topics`, con `scope` y `min_score` opcionales; un `min_score` ilegible o fuera de (0,1)
  cae al valor por defecto en vez de devolver una lista vacía sin explicación.

### El tamaño de un nodo dice cuántas conexiones tiene, no cuántos días lleva (#217)

- El radio salía de la saliencia, que nace en la confianza del LLM y decae con una vida media de 90
  días: en la práctica el dibujo decía sobre todo la antigüedad, y entre 2,2 px y 4,1 px todos los
  nodos medían casi lo mismo. Ahora sale del **número de aristas visibles** de cada nodo, contadas en
  el cliente con los filtros puestos, así que apagar una capa redimensiona el grafo con ella.
- El radio no pasa de **tres veces el mínimo**: el peso crece hasta 9× y los píxeles salen de su raíz
  cuadrada, así que un nodo muy conectado destaca sin tapar a sus vecinos. Como el peso también
  alimenta la simulación, los centros ganan espacio, que es lo que se busca.
- Por conexiones todas las capas miden igual: un rasgo fijo en 5 y un episodio en una saliencia de 0,5
  no decían nada de cuál organiza a los demás.
- **El área para pinchar** deja de ser siempre de 7 px: ese es su mínimo y crece con el nodo.
- *Ajustes del grafo* trae el selector: **Tamaño por conexiones**, encendido por defecto; apagándolo
  vuelve el dibujo por saliencia de antes.

### El instalador ya no se queda sin búsqueda semántica porque el 8080 esté ocupado

- El puerto de `llama-server` estaba fijo en 8080, donde viven igual de a menudo un panel de Traefik, un
  Jenkins o un Tomcat. Con el puerto tomado por algo que no sirve embeddings, el instalador bajaba 296 MB de
  modelo, escribía `MISMEM_EMBEDDING_URL` apuntando ahí y dejaba la búsqueda sólo por palabras. Ahora se
  mueve al primer puerto libre y lo dice; un servidor de embeddings que ya responda en el puerto se sigue
  reutilizando, y el puerto que escribió una instalación anterior manda, así que re-ejecutarlo no mueve un
  servidor que ya anda. `MISMEM_INSTALL_GEMMA_PORT` fija el puerto preferido.
- **`install.sh` desde el repo exige pnpm** y lo dice en una línea: el repo sólo trae `pnpm-lock.yaml`, así
  que la alternativa `npm ci` no podía funcionar nunca y fallaba con un volcado de npm de veinte líneas.
- `engine/tests/installer.test.ts` corre el instalador de verdad contra un `HOME` temporal, con
  `llama-server` y `systemctl` simulados: es lo único que prueba sus decisiones, porque hasta ahora de
  `scripts/` sólo se comprobaban la sintaxis y shellcheck.

### El conectoma deja de ser un panel aparte que tapaba los ajustes (#209)

- **Los dos paneles del grafo se tapaban por debajo de 34rem.** A 375 px el del conectoma cubría
  entero el de ajustes, y entre lo que tapaba estaba el único interruptor que apaga la capa: desde el
  teléfono se entraba y no se salía. La lectura del conectoma pasa a ser el cuerpo de su propia
  sección dentro de *Ajustes del grafo*, así que el solapamiento desaparece por construcción.
- **El deslizador de soporte mínimo pedía el grafo entero en cada paso**, y cada petición recalcula el
  NPMI de toda la tabla `co_use`: cinco pulsaciones de flecha eran cinco `GET /api/graph`, cuatro
  abortadas. Ahora el número se mueve al instante y el valor viaja una sola vez, cuando se deja de
  mover.
- **El halo tiene su propio token** (`--color-graph-halo`) en los dos temas: el rosa de marca
  resplandece sobre una superficie oscura, pero en claro el mismo tono a baja opacidad leía como un
  cerco gris sucio.
- **Los deslizadores no tenían nombre accesible**: `aria-labelledby` iba al contenedor y el
  `role="slider"` lo tiene el pulgar, así que ninguno se anunciaba. La etiqueta llega ahora al pulgar.
- Los tests de interfaz pueden renderizar componentes (`jsdom` y testing-library, con versión exacta):
  hasta ahora sólo probaban lógica pura, y nada de esto se puede ver sin montar el panel.

### `consolidate` ya no le roba episodios a otra memoria ni crea memorias sin origen (#233)

- La herramienta MCP marcaba sus episodios con `UPDATE episodes SET consolidated_into = ?` **sin
  comprobar que estuvieran pendientes**, así que un episodio que ya pertenecía a otra memoria pasaba a
  la nueva y dejaba a la anterior con un `source_episode_ids` que ya no apuntaba a nada. Y si ninguno de
  los ids existía o era de otro ámbito, la memoria se insertaba igual, sin un solo episodio detrás.
- Ahora sólo toma episodios pendientes del ámbito pedido, como la consolidación nocturna, y si no queda
  ninguno falla con un error que dice qué pasó en vez de insertar una memoria huérfana. La excepción
  deshace el `INSERT` porque todo ocurre en la misma transacción.
- **La consolidación nocturna**, que llama a esa misma herramienta, habría empezado a fallar la corrida
  entera cuando el LLM cita el mismo episodio en dos memorias. Un episodio pertenece a una sola memoria
  —`consolidated_into` guarda un id—, así que la primera se lo queda y la segunda busca otra evidencia;
  sin ninguna, se salta con su línea de log y la corrida sigue.

### El servidor MCP dice cuándo usar cada herramienta y cómo recuperarse de un fallo

- El servidor MCP le dice al modelo cuándo usar cada herramienta y qué hacer cuando algo falla. Al inicializar anuncia unas `instructions` de menos de 1.500 caracteres con las tres capas, el formato del ámbito (`<persona o equipo>/<proyecto>`, el mismo al guardar y al buscar), cuándo capturar (una decisión con su porqué, la causa raíz de un fallo, una corrección del usuario, una idea por llamada, nunca secretos ni datos de terceros), buscar antes de preguntar al usuario algo que quizá ya esté guardado, reforzar con los ids que de verdad se usaron y leer entero con `mem_get_observation` un hit `truncated`. Las seis descripciones dicen en una frase "Use when"; un `recall` o un `mem_search` sin resultados añaden `scopes` (los ámbitos que tienen contenido, 20 como mucho) y, si se pidió un `scope`, un `hint` que lo nombra; y un `ZodError` llega como una línea por campo (`Error en capture: body: se esperaba un texto`) en vez del JSON de Zod, con el entero dicho como entero y el mínimo exclusivo como "tiene que ser mayor que 0".

### `recall` por MCP le da al modelo la fecha, los detalles y la polaridad (#153)

- Cada resultado trae `date` legible en UTC, los `details` de una memoria, la `polarity` de un rasgo cuando
  no es neutra y `truncated` si un texto se recortó (2.000 caracteres de `text`, 1.200 de `details`). Las
  respuestas MCP van sin indentación. Los alias `mem_*` conservan sus campos y también van sin indentación (salvo `mem_search`, que ante un vacío añade `scopes` y `hint`, como `recall`); el visor y su API no cambian.

### La búsqueda avisa del tope y la lista de rasgos pagina (#180)

- El visor ya no esconde resultados sin decirlo: la búsqueda avisa cuando se queda en el tope de 50 («N resultados, puede haber más: afina la consulta o elige un ámbito») y la lista de rasgos pagina con «cargar más» y su total real, en vez de cortar en 200 con un «N de M» que no se podía completar.

### El visor enseña el estado del índice semántico (#159)

- El visor avisa cuando el índice semántico tiene memorias sin vector, con vectores de otro modelo o con
  vectores de otras dimensiones, con las cifras y la orden que lo resuelve (`mismem-embed` para lo
  pendiente y `mismem-embed --force` para reindexar al ancho actual). `GET /api/embeddings` lo lee de la
  base, sin hablar con el proveedor. Sólo avisa si algo se indexó alguna vez: con el servidor de
  embeddings sin usar nunca, no hay nada que arreglar y el aviso sobra.
- El detalle de cada memoria enseña sus usos, su modelo y sus dimensiones, marca como obsoleto el vector que
  la búsqueda no usa y muestra las fechas absolutas junto a las relativas.
- El ancho activo del índice sale del que produjo el embedder en la última pasada (`active_dims`), no de la
  mayoría de los vectores guardados: tras un cambio de ancho del proveedor, la mayoría son justo los vectores
  que la búsqueda ya no lee. Sin ancho registrado, el estado sigue usando la mayoría.
- `mismem-embed --status` cambia de significado: ya no cuenta los marcadores de ruido como memorias, sólo
  cuenta como `compatible` los vectores del modelo activo con su ancho activo (`active_dims`) y añade `stale_dims` para
  los del modelo activo con otro ancho, de modo que `stale_model` queda para los de otro modelo.
- Sin servidor de embeddings, el recall léxico pasa de 222/432 a 254/432 en el eval dorado (MRR de 0,49 a 0,54),
  con las preguntas largas de 5/36 a 17/36 y las coloquiales de 24/36 a 26/36; ningún tipo baja y las ajenas
  se quedan en 4/48 (5 recuerdos frente a 6). El rescate ya no exige el 30 % de todas las palabras: mide la
  puerta sobre las palabras de contenido de la pregunta, contando una vez las que comparten prefijo, y de la puntuación y del recuento de presencia (la consulta OR las sigue llevando, sin efecto) descarta las que no aparecen en ninguna memoria de la base ni en ningún candidato;
  ordena por IDF y pide dos coincidencias con al menos una informativa, así que una pregunta llena de contexto
  ("oye", "ayer") puede rescatar su memoria.
  Ignora además un relleno
  coloquial propio ("podemos", "antes", "cada", "todo"...), en una lista aparte de la compartida: esa sigue
  mandando en la consulta estricta y en la medida de sustancia del prefiltro Pareto, que con las palabras nuevas
  descartaba hechos cortos como ruido. La puerta del 30 % se mide sobre la pregunta entera y no sobre las
  palabras que caben en el tope de doce, y el suelo de dos coincidencias ya no finge crecer con la pregunta. La
  puerta lee como mucho las primeras 64 palabras de contenido y prepara su recuento una vez, así que un prompt
  entero no dispara un recuento por palabra. El suelo de `engine/eval/golden/floor.json` sube por tipo (rasgo,
  de 9/24 a 10/24).
  Tests nuevos en `engine/tests/recall-relaxed.test.ts` (pregunta larga, formas de una misma palabra y puerta del
  30 % a ambos lados, y tope de 64), `engine/tests/terms.test.ts` y `engine/tests/pareto.test.ts`; la línea base
  nueva está en `docs/recall.md`.
- Con EmbeddingGemma 2 y sin `MISMEM_EMBEDDING_MIN_SCORE`, el corte por defecto pasa de 0,5 a 0,65: en el
  golden eval, las preguntas ajenas que traen algo bajan de 48/48 a 12/48 sin perder ningún acierto (#158).
  Vale para cualquier id de la familia (`google/embeddinggemma-300m`, una ruta GGUF). Tests en
  `engine/tests/embeddings-provider.test.ts`; `DEPLOY.md` y `docs/recall.md` recogen el valor nuevo.

### El índice semántico detecta cambios de texto y de prefijo (#156)

- Cada vector guarda ahora una huella (`fingerprint`) del texto exacto que se envió al servidor: el prefijo de
  documento más el texto ya recortado por `MISMEM_EMBEDDING_MAX_CHARS`. El backfill trata como pendiente toda
  fila cuya huella no coincida con el texto y la configuración actuales, además de las que ya trataba (sin
  vector, otro modelo, otras dimensiones). Cambiar `MISMEM_EMBEDDING_DOC_PREFIX` o `MISMEM_EMBEDDING_MAX_CHARS`,
  o editar el texto de una memoria, un rasgo o un episodio por un camino que no borre su vector, ya no deja
  vectores que describen otro texto: se reembeben solos en el siguiente `mismem-embed`, sin `--force`. Las filas
  anteriores a la columna se reembeben una sola vez, así que conviene correr `mismem-embed` una vez tras
  actualizar. Los backfills que se disparan solos (la herramienta `consolidate`, una edición desde el visor y la
  consolidación nocturna) procesan como mucho 64 filas por llamada y dejan el resto para la siguiente pasada.
  Dentro de ese tope reservan hasta una cuarta parte para rasgos y episodios pendientes, de modo que un backlog
  de memorias no los deje nunca sin vector; si no hay capas pendientes, las memorias gastan el tope entero.
  `mismem-embed` no tiene tope. Cambiar `MISMEM_EMBEDDING_QUERY_PREFIX` no invalida ningún vector guardado.
- Una edición desde el visor embebe su memoria antes que el resto del backlog, dentro del mismo tope de 64
  filas, y sólo responde `reembedded: true` si el vector existe al terminar. Antes la respuesta daba `true`
  sin comprobarlo, también con el embedder caído o sin configurar, cuando no se había guardado ningún vector.
  Tests en `engine/tests/viewer-actions.test.ts` y `engine/tests/embeddings.test.ts`.
- El backfill que sigue a la herramienta `consolidate` también embebe primero la memoria recién destilada: con
  un backlog mayor que el tope de 64 filas, antes la memoria nueva se quedaba sin vector pasada tras pasada.
  Test en `engine/tests/server-core.test.ts`.
- `getEmbeddingIndexStatus` y `mismem-embed --status` cuentan en `outdated`, para memorias y para cada capa, las
  filas del modelo activo con huella distinta o nula. El conteo de memorias excluye los marcadores de ruido, igual
  que el backfill.
- La migración es aditiva y repetible: `migrate()` añade la columna a `memory_embeddings` y a
  `layer_embeddings` si falta, sin borrar nada. Tests en `engine/tests/embeddings.test.ts` (prefijo, edición de
  `details`, fila sin huella, migración sobre una base anterior repetida dos veces) y
  `engine/tests/hybrid-layers.test.ts` (renombrado de un rasgo y `outdated` por capa).

### Recall híbrido: las tres capas compiten en un solo ranking (#154)

- **Cambia lo que un cliente recibe**: con embeddings, `recall` devolvía sólo memorias; ahora el mismo
  tope se reparte entre las tres capas. Quien diera por hecho que todo lo devuelto era una memoria tiene
  que mirar el campo `layer`, que ya venía en cada resultado.
- Con embeddings, `recall` devolvía cero episodios pendientes y cero rasgos: las memorias llenaban el tope y
  el rescate léxico se apagaba. Ahora rasgos, memorias y episodios pendientes se fusionan en un único ranking
  RRF, y rasgos y episodios se puntúan también por coseno. El resultado se queda con el mejor rasgo y como
  mucho dos episodios, elegidos por coseno antes de la fusión: una coincidencia exacta de palabras no puede
  adelantar a un rasgo o un episodio más cercano por significado. Sin ese tope, los rasgos y los episodios
  desplazaban a la memoria concreta. En
  el eval dorado (tope 5) el modo semántico pasa de 368/432 a 411/432, con episodio de 0/24 a 23/24 y rasgo
  de 0/24 a 19/24; el acierto en primera posición sube de 329 a 355, el MRR de 0,796 a 0,871 y las preguntas
  ajenas quedan en 12/48 con 33 recuerdos. Las preguntas que esperan una memoria aciertan en primera 328/384
  frente a 329/384 de la línea base, y ningún tipo de pregunta pierde más de un acierto frente a ella.
- Los vectores de rasgos y episodios pendientes viven en la tabla aditiva `layer_embeddings`, con borrado por
  disparador al consolidar o borrar el item. `mismem-embed`, `consolidate` y el backfill los reindexan igual
  que las memorias; `capture`, `crystallize`, los aliases `mem_save`, `mem_session_summary` y `mem_update`, y
  `/api/crystallize` del visor los embeben en el acto, sin romper la escritura si el embedder falla. Renombrar
  un rasgo por `mem_update` borra su vector viejo y embebe el nombre nuevo en el acto; con el mismo nombre no
  toca el vector. Guardar un vector de capa comprueba, dentro de la misma transacción, que el item sigue vivo,
  que el episodio sigue pendiente y que el texto es el que se embebió, así que una carrera con un renombrado o
  una consolidación no deja un vector obsoleto.
- `docs/recall.md` y `docs/architecture.md` describen el ranking nuevo y la línea base del 2026-11-01. El test
  de `fin-q35` recorre las capas reales por `recallHybrid` y comprueba que el hook recibe `fin-t1`. Tests en
  `engine/tests/hybrid-layers.test.ts`, `engine/tests/inject.test.ts` y `engine/tests/recall-relaxed.test.ts`.
- Corrige los hallazgos de revisión del PR: `mismem-embed` cuenta también los fallos del backfill de rasgos
  y episodios y sale con 1 sólo cuando algo falló y no se embebió nada, igual que con las memorias (un fallo
  parcial sigue saliendo con 0); la consolidación los registra en su log, sin cambiar su código de salida; el tope de un segundo de la escritura cubre
  también un `embedFn` inyectado, así que un embedder que no responde no retiene `capture`, `crystallize` ni el
  visor; `mem_update` con el mismo nombre de rasgo conserva el vector pero avanza `updated_at`, que el visor usa
  para desempatar dos rasgos de la misma fuerza, porque ordena primero por `strength`; el test de una base
  anterior a `layer_embeddings` borra también sus disparadores, y otro comprueba que borrar un episodio
  pendiente retira su vector por disparador, igual que consolidarlo; y `docs/recall.md` describe la saliencia
  como lo que hace el código, un peso pequeño sobre las memorias y no un desempate sólo entre ellas. Tests en
  `engine/tests/embed-cli.test.ts`, `engine/tests/hybrid-layers.test.ts` y `engine/tests/engram-compat.test.ts`.
- Cierra los hallazgos de la séptima revisión: renombrar un rasgo o cambiar el cuerpo de un episodio
  borra su vector por disparador cuando el texto cambia de verdad, no sólo al borrar o consolidar el item;
  `docs/recall.md` ya no afirma que el rescate sólo entre cuando no hay nada que puntuar, porque sigue
  entrando mientras las memorias no tengan vectores comparables; y hay tests que comprueban que la
  escritura descarta un vector no finito del embedder y que `recall` por MCP puntúa con el embedder
  inyectado. Tests en `engine/tests/hybrid-layers.test.ts` y `engine/tests/server-core.test.ts`.

### Un eval dorado público en castellano, con suelo en CI

- `pnpm eval` mide el recall sobre un corpus sintético de doce dominios con preguntas literales, paráfrasis,
  erratas y ajenas, y `engine/tests/golden.test.ts` impide que el modo léxico baje del suelo de
  `engine/eval/golden/floor.json`, supere las ajenas permitidas o devuelva marcadores de ruido. El test también
  comprueba el reparto del corpus (doce dominios, 40 preguntas por dominio y los tipos esperados), rechaza que
  `expect` o `evidence` nombren un id de pregunta y falla si el corpus no está. El corpus es público y
  reproducible, no viaja en el paquete npm, y quien mejora el recall sube el suelo en el mismo PR. La línea
  base y los comandos están en `docs/recall.md`.

## 0.8.0 — 2026-11-01

### El README describe el sistema: sin modelos concretos y sin una lista cerrada de clientes

- La búsqueda por significado funciona con cualquier modelo detrás de un servidor de embeddings, y la
  consolidación con cualquier LLM de API compatible con OpenAI: el README deja de presentar modelos concretos
  como si fueran parte del sistema.
- misMEM sirve a cualquier cliente MCP: los ejemplos pasan a ser las herramientas de código (opencode,
  Claude Code, Codex, Cursor, VS Code), y la lista de clientes que configura el instalador queda en su `--help`.

### Un solo proveedor de embeddings, con EmbeddingGemma 2 por defecto y sin nomic (#229)

- **Un protocolo**: el `/v1/embeddings` de OpenAI, que sirven llama-server y Ollama. Fuera el camino `/api/embed`,
  `MISMEM_EMBEDDING_PROVIDER` y `MISMEM_OLLAMA_URL`; otro servidor u otro modelo se eligen con
  `MISMEM_EMBEDDING_URL` y `MISMEM_EMBEDDING_MODEL`, y cambiar de modelo sigue reindexando solo.
- **Sin configurar nada**, EmbeddingGemma 2 en `http://127.0.0.1:8080`, el puerto del instalador. Con un modelo
  de la familia EmbeddingGemma (su id contiene `embeddinggemma`) van solos sus prefijos y el corte de 0,65, el
  mayor que no pierde aciertos en el golden eval (PR #181, que esto sustituye); otro modelo arranca sin prefijos
  y con 0,5. Quien configuró EmbeddingGemma a mano sin prefijos no tiene que forzar nada: el prefijo de
  documento entra en la huella del vector, así que un `mismem-embed` normal reembebe lo afectado.
- **El instalador** monta sólo EmbeddingGemma 2: `--embeddings gemma|off`. Una instalación con nomic en el Ollama local pasa
  a EmbeddingGemma 2 al re-ejecutarlo si hay `llama-server` (si no, conserva nomic); nomic en otro servidor u otro modelo se conservan, y una búsqueda apagada
  con `MISMEM_EMBEDDINGS=off` sigue apagada.
- **Rompe** a quien use nomic o el proveedor `ollama`, a mano o con el instalador anterior, hasta que re-ejecute el
  instalador: el motor ya no lee `MISMEM_EMBEDDING_PROVIDER` ni `MISMEM_OLLAMA_URL`, así que la URL pasa a
  `http://127.0.0.1:8080`, el modelo por defecto a EmbeddingGemma 2 y el corte de nomic de 0,65 a 0,5. Para conservar lo
  que tenía, que escriba `MISMEM_EMBEDDING_URL=http://127.0.0.1:11434`,
  `MISMEM_EMBEDDING_MODEL=nomic-embed-text` y `MISMEM_EMBEDDING_MIN_SCORE=0.65`; para pasarse a EmbeddingGemma 2,
  que re-ejecute el instalador.
- El comentario del umbral de aristas `related` del grafo se rehace con EmbeddingGemma 2 medido sobre una base
  real: el par mediano da 0,673 y el vecino más cercano 0,822; el 0,75 se mantiene.

### Un vector inválido ya no esconde una memoria de la búsqueda (#155)

- Cada vector se valida y se normaliza a norma 1 al entrar, venga del servidor de embeddings o de un
  `embedFn` inyectado: `NaN`, `Infinity`, un componente nulo o no numérico y la norma cero dejan de
  guardarse. Un vector malo sólo se pierde a sí mismo, sin arrastrar a sus compañeros de lote; un lote con
  menos vectores que textos o con dimensiones mezcladas cuenta como fallido.
- El backfill reescribe los vectores que una versión anterior guardó inválidos, y `mismem-embed --status`
  los cuenta en `invalid`. La consulta degrada a búsqueda por palabras cuando su propio vector no es válido.
- `--status` no cuenta los marcadores de ruido, que el backfill nunca reescribe, y una tanda entera de
  vectores inválidos cuenta como fallida: dos seguidas abortan la corrida como si el servidor estuviera caído.

### La suite de tests ya no llama al servidor de embeddings de quien la corre, y hay una suite que sí lo prueba

- Tras consolidar, `runConsolidation` rellena los vectores con la configuración real, así que cada corrida de
  `pnpm test` hacía 24 peticiones a `127.0.0.1:11434` que ningún test comprobaba: cargaba un modelo en el Ollama
  de la máquina y, con ese Ollama ocupado, un test de consolidación pasaba de 5 s y fallaba de forma intermitente.
  `pnpm test` arranca ahora con `MISMEM_EMBEDDINGS=off`, y un test falla si consolidar vuelve a llamar a `fetch`.
  Medido en un espacio de red propio con un servidor falso que anota cada petición: 24 antes, 0 después.
- **`pnpm test:integration`** prueba el servidor de embeddings real, por defecto EmbeddingGemma 2 en `:8080` con
  los prefijos y el corte que escribe el instalador: vectores válidos, una paráfrasis en castellano que la
  búsqueda por palabras no encuentra, una consulta de otro tema que no trae nada, el indexado y el backfill de la
  consolidación. Sin servidor falla en vez de saltarse. No corre en CI.

### La pantalla de entrada perdía su logo al instalar desde npm

- El logo se leía de `"dist/ui"`, una ruta **relativa al directorio de trabajo**. Dentro del repo
  resolvía porque el servidor arranca desde `engine/`; instalado desde npm y arrancado desde
  cualquier otra carpeta, daba 404 y la pantalla quedaba sin imagen.
- Pasa a resolverse contra el propio módulo, como ya hacía `serveUi` para el resto de la interfaz,
  y el único dueño de dónde vive `dist/ui` vuelve a ser `viewer-static.ts`.
- Encontrado empaquetando con `pnpm pack` e instalando en un directorio limpio, que es lo que hace
  cualquiera: dentro del repo el fallo era invisible.

### Salir del visor desde la propia interfaz

- Un botón de icono al lado de *Consolidar ahora*, para poder cerrar la sesión sin borrar cookies a mano
  —que es lo único que había— cuando el visor queda guardado como aplicación.
- **Sólo aparece si hay sesión que cerrar.** `GET /api/session` dice si hay credenciales configuradas: sin
  ellas el visor es abierto y el botón prometería algo que no existe.
- No usa un formulario: la CSP del visor fija `form-action 'none'`, así que el botón llama a `POST /logout`
  y luego navega.

### El refuerzo escribía pocos pares, y la capa lateral sólo aprende de pares

- Medido sobre 565 turnos reales de ocho días: sólo el **6,7 %** escribía un par, que es lo único que alimenta
  `co_use`. Con 42 pares repartidos sobre 1.414 coincidencias posibles, que ninguno se repitiera era **cara o
  cruz** (47 % por simulación): `max(n) = 1` en producción no era un fallo, era poco volumen.
- **El piso de palabras compartidas baja de 3 a 2.** Es el umbral que de verdad decide: con recuerdos de ~17
  palabras, un piso de 3 equivale a una fracción de 0,18, así que bajar la fracción por debajo de 0,12 no hacía
  nada. De 147 pares a **187**, con la señal sobre el azar casi intacta: de 3,0× a 2,9×.
- **La inyección pasa de 3 recuerdos a 5.** Los pares crecen al cuadrado de lo que hay delante: 3 dan 3 pares
  como mucho, 5 dan 10. El presupuesto de caracteres sigue acotando el costo.
- La fracción **no se toca**: de 0,20 a 0,10 la señal cae de 3,0× a 2,1×, casi la mitad por casualidad.
- Calibrado contra un modelo nulo —la misma respuesta comparada con recuerdos de otros turnos, 25 barajadas—
  y comprobado que no aparece sesgo por longitud ni concentración en unos pocos recuerdos. Las cifras, en
  [`docs/hooks.md`](docs/hooks.md).

### El visor tiene su propia pantalla de entrada

- Hasta ahora el visor pedía la contraseña con el diálogo del navegador. Ahora `GET /viewer` sin
  sesión lleva a `/login`, una pantalla con el logo y los tokens del visor. **La API sigue
  respondiendo 401**: un script tiene que leer un error, no una página.
- **`/mcp` no acepta la cookie.** Un cliente MCP manda `Basic` y no puede rellenar un formulario;
  una sesión del visor no es una llave de las herramientas. El `Basic` también sigue valiendo en el
  visor, para quien ya lo tenga puesto.
- La cookie va firmada con HMAC, `HttpOnly`, `SameSite=Strict` y `Secure` cuando la petición llega
  por TLS —en claro no, o el navegador la tiraría sin decir nada—. La clave se **deriva** de
  `MISMEM_AUTH_*` y no se guarda: cambiar la contraseña cierra todas las sesiones vivas, que es lo
  que tiene que pasar cuando se cambia porque se filtró.
- Tope de intentos fallidos por ventana: pasado el tope deja de comparar la contraseña y responde
  429, antes incluso de leer el cuerpo.
- **El formulario no usa JavaScript**: la CSP del visor prohíbe los scripts en línea, y un
  formulario que no depende de JS no se puede romper. La página lleva su propia CSP, más estrecha
  que la del visor salvo por el `form-action 'self'` que necesita para poder enviarse.
- Dos variables nuevas en [`DEPLOY.md`](DEPLOY.md): `MISMEM_SESSION_HOURS` y
  `MISMEM_LOGIN_MAX_BODY_BYTES`.

### La calibración del dibujo deja de estar en números sueltos

- `graphData` hacía cinco cosas en 112 líneas; la capa lateral sale a su propia función por el corte
  que ya marcaba su retorno temprano, y baja a 84.
- Los números que deciden cómo se ve el grafo —el peso de un rasgo frente al de una memoria, cuánto
  crece el halo, el suelo y el techo del trazo lateral, cuánto se apaga lo que no está iluminado—
  pasan a constantes con nombre y con el porqué de **ese** valor, no de que exista el umbral.

### La forma del grafo estaba escrita tres veces y nada ataba las copias

- `GraphNode`, `GraphLink` y el resumen se declaran en el motor, **a mano otra vez** en la interfaz
  (que no puede importar de `src/`) y una tercera en los tests. Justo `label`, `scope` y `salience`
  —los tres que la pantalla dibuja— no los miraba ningún test. Comprobado: renombrar `label` en todo
  el motor dejaba `tsc` del motor **en cero errores** y la suite en verde, con el visor roto.
- `tests/graph-contract.test.ts` asigna lo que devuelve el motor al tipo que declara la interfaz, así
  que la divergencia falla en `pnpm typecheck` antes de que nadie abra el visor, y comprueba que esos
  tres campos viajen poblados.
- `paint.ts` tenía cinco funciones exportadas y **cero tests**, y `scopePalette` ninguno: su rama de
  más ámbitos que colores nunca se había ejecutado. Cubiertas las puras; el componente del panel sigue
  sin poder probarse porque el proyecto no tiene renderizador.

### Documentación que el código dejó mintiendo

- `docs/architecture.md` enmarcaba la degeneración como problema de pocos datos. Es del estimador: con
  `n = useA = useB` el NPMI da 1 con 20 turnos y con 10.000. Ahora lo dice, y documenta `max_n`, la
  ponderación por soporte, la diferencia entre `pairs` y `shown`, los parámetros `?scope=` y
  `?episodes=1`, y el bloque `truncated`.
- El `0` del NPMI está sobrecargado —"azar" y "no sé"— y los documentos se leían al revés entre sí.
- `AGENTS.md` no listaba la tabla `meta`, de la que depende el denominador del conectoma, y describía
  de menos a `connectome.ts` y a `relations.ts`.

### El panel del conectoma y el lienzo no miraban lo mismo

- `Pares: X de Y` contaba **Y sólo entre las memorias dibujadas** mientras `Turnos medidos` era
  global. Con 3.885 memorias y un tope de 400, el panel podía decir «0 de 0» habiendo pares
  medidos, y aconsejar bajar el soporte cuando lo que los dejaba fuera era el tope. Ahora `pairs`
  cuenta sobre toda la base, con un `COUNT` en el módulo que posee `co_use` en vez de materializar
  cada arista para leerle el `.length`, y el texto distingue los tres casos.
- `filterGraph` filtraba el conjunto de nodos pero **no recalculaba** su `co_use`: un vecino
  conservaba la fuerza de aristas que ya no se dibujaban y llevaba halo de hub con una sola arista
  en pantalla. Se reacumula sobre lo que queda, con la misma regla que el motor.
- **Dos máximos para el mismo brillo**: el lienzo normalizaba sobre lo filtrado y el panel sobre lo
  que mandó el servidor, así que el mismo nodo iba con halo lleno en el dibujo y punto apagado al
  lado. Ahora se mide una vez y se pasa a los dos.
- «Por dónde entrar» ofrecía nodos que la búsqueda o el grafo local habían dejado fuera; al pulsarlos
  la cámara perseguía un nodo inexistente y se rendía en silencio. La lista se limita a lo dibujado.
- Con las aristas por parecido **apagadas** se pedían igual: `relatedLinks` es O(n²) cosenos sobre
  hasta 400 memorias, unos 160.000 por petición, para descartarlos en el cliente. Van condicionadas
  como las demás capas.
- Dos pares de topes sin relación declarada —20 hubs del servidor contra 10 del panel, 120 caracteres
  de etiqueta contra 48 del lienzo— quedan nombrados y atados por un test.
- El grafo pedía `details` y `source_episode_ids` de **todas** las memorias del ámbito para dibujar un
  `gist` recortado a 120: el pico de memoria por petición crecía con el texto de la base. Lee sólo las
  columnas que dibuja.
- `co_use_min_n=1e400` llegaba como `Infinity` y salía en la respuesta como `null`, dejando un hueco
  donde el panel imprime el soporte mínimo. Y `escapeHtml` no cubría la comilla simple: basta para el
  cuerpo del tooltip de hoy, no para un atributo el día que alguien lo reutilice.

### El conectoma dejaba de avisar justo cuando más mentía

- Medido en producción el 2026-10-31: 3.885 memorias, 37 pares en `co_use`, **todos con `n = 1`** y
  ningún par repetido nunca, con el contador de turnos en 23. En ese estado NPMI vale **1 exacto**
  para los 37 —`log(T)/log(T)`, para cualquier `T`—, así que el ruido se dibujaba con el alfa y el
  grosor **máximos**: el triple que una arista por parecido, y más del doble que una asociación real
  medida (`n = 8` sobre 200 turnos puntúa 0,40).
- El aviso de muestra fina miraba `turns`, que es la variable equivocada: acumular turnos no diluye
  la degeneración, y al pasar de 20 el aviso **se apagó solo** mientras los datos seguían vacíos.
  Ahora mira el soporte, y el resumen viaja con `max_n` para que la interfaz pueda decirlo.
- La fuerza no se lee sin su soporte, que es lo que el tipo de la arista decía desde siempre y
  ningún consumidor leía. Lo leen los cuatro: el trazo, el halo, el aviso y el ranking de hubs.
  Un par visto una vez cae al suelo del trazo, que es no decir nada.
- `hubs()` ponderaba la suma sin soporte, así que un nodo con tres coincidencias le ganaba a un par
  repetido: "ordenados por asociación acumulada, no por vecinos" era falso en los datos reales. Cada
  `Hub` lleva ahora su `support` y la suma va ponderada.
- La regla vive en `engine/src/domain/support.ts`; la interfaz no puede importar de `src/`, así que
  conserva su copia y `tests/support.test.ts` falla si las dos dejan de coincidir.
- De paso, `queries/graph.ts` deja de reimplementar el acumulador de `store/connectome.ts`: el halo
  del lienzo y la lista del panel responden ya a una sola definición de hub.

### El logo oficial encabeza el README

- `docs/assets/logo.webp` y `logo-dark.webp`, el mismo logo con el fondo blanco quitado y la tinta en
  `#141311` o `#e8e4dc` según el tema; el rosa de marca no cambia. Un `<picture>` con
  `prefers-color-scheme` elige cuál, así que se lee igual en claro y en oscuro.
- Van encima del `<h1>`, que se conserva: el logo encabeza y el título sigue siendo texto, que es lo
  que leen el índice de GitHub y quien no ve la imagen.

### Capturas nuevas del visor en el README

- Las dos capturas pasan a ser del grafo: la vista entera con los ajustes abiertos y el grafo local
  alrededor de una memoria con su detalle al costado.
- Sin la barra del navegador, que al 48 % de ancho tapaba lo que la captura muestra.
- En `webp` en vez de `png`: **72 kB y 115 kB** frente a los 127 kB y 160 kB de las anteriores, con el
  texto igual de nítido.

### Los tests de uso de los CLI dejan de depender de la carga de la máquina (#213)

- `cli-usage-exit.test.ts` lanzaba el CLI con `npx tsx`: resolver el binario costaba más que la
  corrida, **1,6 s de 1,6 s**. El caso que lanza dos procesos se iba a 6 s con la máquina cargada y
  se pasaba del límite de 5 s de vitest, tumbando un `pnpm publish` entero desde `prepublishOnly`.
- Pasa a lanzar por `process.execPath` con `--import tsx`, como ya hacía `obsidian-cli.test.ts`:
  **de 6,0 s a 1,3 s** el caso que fallaba, y de 2,8 s a 0,7 s el otro. Además cada caso recibe el
  mismo presupuesto que ya le concedía a su subproceso, 60 s, en vez de los 5 s por defecto: el
  test se daba a sí mismo doce veces menos tiempo del que le daba al proceso que lanzaba.

## 0.7.0 — 2026-10-31

### La exportación a Obsidian no escribe fuera de `<bóveda>/misMEM/` (#206)

- Las rutas se comparan por su ruta real: una nota que es un enlace simbólico, o una carpeta enlazada que
  lleva fuera de `<bóveda>/misMEM/`, se omite y cuenta en `skipped`, y la pasada de borrado no la atraviesa.
  Un manifiesto que es un enlace detiene el export sin tocar la bóveda. Una carpeta enlazada colgante o en
  bucle cuenta como fuera, en vez de abortar la corrida a medias. Que la propia `misMEM/` sea un enlace sigue
  valiendo.

### Las dos variables de embeddings que quedaban fuera de `env.ts` (#187)

- `MISMEM_EMBEDDING_MIN_SCORE` y `MISMEM_EMBEDDING_MAX_CHARS` pasan por `envNonNegativeNumber` y
  `envPositiveNumber`, la convención de `engine/src/env.ts`.
- Sólo cambia un caso: con `MISMEM_EMBEDDING_MIN_SCORE` en blanco (`" "`) el corte quedaba en `0` y cualquier
  memoria con vector competía en los candidatos; ahora vuelve al default del modelo. El `0` explícito sigue
  valiendo como elección, y `MAX_CHARS` no cambia para ningún valor.

### `.env.example` remite a la guía que existe (#203)

- El comentario del servidor compatible con OpenAI apunta a `DEPLOY.md`, «Búsqueda por significado», en vez de a
  una sección del README que no existe, y el ejemplo de EmbeddingGemma 2 usa el corte de 0,65 que recomienda la guía.

### La documentación dice lo que hace el código (#186)

- `DEPLOY.md` daba a entender que EmbeddingGemma 2 arranca en 0,65: sólo `nomic-embed-text` sube el default a 0,65;
  cualquier otro modelo, EmbeddingGemma 2 incluido, arranca en 0,5 y hay que fijarlo a mano.
- `latest` sí se mueve al republicar a mano un tag viejo: el workflow lo habilita para `workflow_dispatch`,
  y la guía ahora avisa de despachar sólo el release vigente. Los ejemplos de tag pasan a `X.Y.Z` / `X.Y`
  para no envejecer con cada release.
- La arquitectura pierde la sección «Pendiente» (un binario con `bun --compile`, que no existe) y la
  validación menciona la excepción de los hooks, que se parsean a la defensiva.
- Salen de la guía de operación el relato del incidente de GHCR y las cifras sin base: los 310 MB que el
  instalador cifra en 296, y la medición del rescate en `docs/recall.md`, sin fecha ni versión. La historia
  ya está en las versiones anteriores de este fichero.
- Las tareas programadas se cuentan como son (tres tareas, cuatro entradas de cron) y
  `docs/standards/tests.md` ubica `distillFn` donde se define.
- Los tres documentos de operación pasan a formas impersonales, como pide la convención de español neutro, y el comentario del
  trinquete de tamaño deja de narrar PRs.

### La norma de comentarios se aplica a todo el código fuente (#171)

- Los comentarios de `engine/src`, `engine/ui/src` (sin `components/ui`, que es shadcn) y `engine/tests` están
  en inglés, con la cabecera y los bloques dentro de sus límites y sin historia ni notas de PR. Las
  descripciones de `it()` y `describe()`, los textos de la interfaz y los mensajes de error siguen en castellano.
- El registro de excepciones de `engine/tests/comments.test.ts` queda vacío: el mecanismo sigue ahí para una
  excepción justificada, pero el test ya no perdona ninguna violación.
- La calibración del rescate laxo que vivía en `recall/rescue.ts` pasa a `docs/recall.md`, y el comentario
  enlaza la sección. Los razonamientos largos que quedaban en tests van con el código que explican.
- Sólo cambian comentarios: el texto sin comentarios es idéntico antes y después. `docs/standards/comments.md`
  y `AGENTS.md` dejan de describir una lista de excepciones pendiente.

### Los comentarios tienen forma, y un test la comprueba (#171)

- `docs/standards/comments.md` fija la norma: todos los comentarios de `engine/src`, `engine/ui/src` y
  `engine/tests` en inglés; cabecera de módulo de tres líneas como mucho y sin inventarios; cualquier otro
  bloque de cinco como mucho, con la calibración en `docs/`; JSDoc de una o dos líneas sólo si la firma no
  dice el contrato; y nada de código comentado, historia, `TODO` sin issue ni `biome-ignore` sin motivo,
  cada regla con su ejemplo. `AGENTS.md` recoge lo mismo en sus convenciones.
- `engine/tests/comments.test.ts` extrae los comentarios y aplica seis reglas con etiqueta: `header`, `block`,
  `lang`, `todo`, `dead` y `sup`. Cada regla tiene su caso sintético, incluido el límite: tres líneas de
  cabecera pasan y cuatro no. El escáner vive en `engine/tests/support/source-scan.ts` y es el mismo que usa
  `architecture.test.ts`: entiende texto JSX con comillas, expresiones `${...}` anidadas y la diferencia entre
  división y expresión regular.
- `lang` ignora URLs y texto entrecomillado, exige dos palabras funcionales o un acento en una palabra en
  minúscula, y ya no basta con `sin` o `los`; `dead` reconoce llamadas, condicionales, funciones, `await`,
  asignaciones y `console.`, sin marcar prosa que acaba en punto y coma. `sup` exige motivo en cada
  `biome-ignore`.
- Las excepciones son un `Record<"ruta (regla)", { motivo, count }>` calculado ejecutando el test sobre el
  código actual: 173 entradas y 648 violaciones (49 de cabecera, 12 de bloque, 112 de idioma), ninguna de
  `TODO`, código comentado ni `biome-ignore`. Sólo encogen: el test falla si aparece una violación nueva en un
  fichero ya exceptuado, si sobra una excepción o si su cuenta cambia. Ningún comentario del código cambia en
  esta PR; la siguiente aplica la norma y vacía el registro.
- La norma corrige dos ejemplos que describían mal el código (el contrato de `isMismemDb` y el peso de la
  saliencia en RRF), alarga el ejemplo "Mal" de bloque a seis líneas, deja de usar `#171` como issue de
  `TODO`, y dice qué mide el test y qué queda en revisión (la longitud del JSDoc y el porqué).

### La interfaz parte `GraphView.tsx` y `MemoryView.tsx` (#170)

- El grafo deja en `GraphView.tsx` la consulta, el estado y la composición: los colores leídos del tema pasan a `lib/graph-tokens.ts` y el pintado de nodos y aristas a `components/graph/paint.ts`. La ficha de memoria saca el formulario de edición a `components/memory/EditForm.tsx`, los dos pasos de deshacer y olvidar a `hooks/use-memory-actions.ts` y sus textos a `lib/memory-text.ts`, que ahora tiene test. Nada visible cambia.

### La corrida de consolidación recibe un contexto y deja su estado aparte (#168)

- `engine/src/consolidation/run.ts` queda en `runConsolidation`: lee el entorno, arma el contexto de la
  corrida, recorre los ámbitos y cierra el resumen. `processScope` pasa a
  `engine/src/consolidation/scope.ts` con dos objetos con nombre, `RunContext` (db, cutoff, limits, llm,
  distillFn, dryRun, paretoPrefilter, log y uncitedStrikes) y `RunState` (llamadas gastadas, tope de la
  tanda y episodios saltados o aplazados), en vez de catorce posicionales.
- El presupuesto del prompt y el recorte pasan a `engine/src/consolidation/budget.ts`: `truncateEpisode`,
  `PROMPT_OVERHEAD_PER_EPISODE`, `TRUNCATION_MARK` y `fitPrompt`, que arma la tanda.
- Mismos episodios leídos, mismas llamadas al LLM en el mismo orden, mismos topes, mismos registros de log y
  mismo `RunSummary`. `engine/tests/architecture.test.ts` pierde la excepción de tamaño de
  `consolidation/run.ts`; `engine/tests/consolidation-budget.test.ts` fija el presupuesto como pieza pura.

### La exportación a Obsidian separa sus lecturas, su formato y su bóveda (#167)

- `engine/src/export/obsidian.ts` queda en `exportObsidian`, que orquesta: lee, arma los mapas de enlaces y
  entrega los ficheros al escritor. Las cuatro lecturas (memorias, rasgos, episodios consolidados y ámbitos)
  pasan a `engine/src/queries/export.ts`; el formato puro de cada nota (nombres, enlaces, frontmatter y
  cuerpo) a `engine/src/export/notes.ts`; y el manifiesto, la propiedad por frontmatter y la escritura o
  borrado a `engine/src/export/vault.ts`. `EXPORT_ROOT` sigue exportándose desde `obsidian.ts`.
- `mismem-obsidian` comprueba que el fichero es una base de misMEM con `engine/src/store/probe.ts`, que la abre
  en sólo lectura antes de que `openDb` migre el esquema o pase el journal a WAL.
- Mismos ficheros, mismos bytes, mismo manifiesto y mismas negativas. `engine/tests/export-notes.test.ts` fija el
  formato sin disco; `engine/tests/architecture.test.ts` pierde las dos excepciones de SQL y la de tamaño de la
  exportación, y `AGENTS.md` y `docs/architecture.md` describen el corte.

### Los alias de Engram y su migración dejan de escribir SQL (#166)

- `engine/src/mcp/engram-tools.ts` reúne `ENGRAM_TOOLS` y `EngramToolDef`; `engram-compat.ts` queda en el
  despacho y los helpers de argumentos. `mem_get_observation` lee por `engine/src/queries/observation.ts` y
  `mem_update` escribe por `engine/src/memory/engram-update.ts`: la memoria y el borrado de su vector, o el
  nombre de un rasgo, con el mismo fallback al episodio de siempre.
- `engine/src/migrate-engram-cli.ts` queda en argumentos, ayuda, llamada y salida. `engine/src/ingest/engram.ts`
  abre la base de Engram en sólo lectura, la lee entera y la migra en una transacción, con el mismo mapeo, los
  mismos ids determinísticos, la misma idempotencia y los mismos mensajes.
- `engine/tests/ingest-engram.test.ts` cubre la lectura, el mapeo, la idempotencia y la salida del CLI; los
  alias siguen fijados por `engine/tests/engram-compat.test.ts` sin cambios. `engine/tests/architecture.test.ts`
  pierde las dos excepciones de SQL de `mcp/engram-compat.ts` y `migrate-engram-cli.ts`, y `AGENTS.md` y
  `docs/architecture.md` describen el corte.

### El SQL del visor y de los CLI sale de la entrega (#165)

- Las lecturas de `engine/src/http/viewer/read.ts` y `api.ts` pasan a `engine/src/queries/`: `stats.ts` (los
  conteos del visor y el resumen de los dos CLI, con una función por forma), `recent.ts`, `scopes.ts`,
  `memories.ts` (lista y detalle), `traits.ts` (detalle), `graph.ts` y `forget-impact.ts`, más `views.ts` con
  la forma de una memoria y un rasgo. Las escrituras de `actions.ts` pasan a `engine/src/memory/edit.ts`.
- Los handlers y `mismem-stats` / `mismem-ingest` quedan en validar, llamar y responder. Las consultas, el
  orden de las operaciones, las claves y los códigos de las respuestas y la salida de los CLI se mueven sin
  editarlos.
- `engine/tests/queries.test.ts` cubre cada módulo, y `engine/tests/architecture.test.ts` pierde las cinco
  excepciones de SQL que ya no hacen falta. `AGENTS.md` y `docs/architecture.md` describen el corte.

### El despacho HTTP se prueba sin abrir un puerto (#164)

- `engine/src/server-http.ts` queda en leer el entorno, abrir la base, componer y escuchar. El despacho
  (Host, `/healthz`, `/mcp`, el POST del visor, los GET, 404 y 405) pasa a `engine/src/http/routes.ts`, que
  recibe por parámetro la base, la auth, los Hosts permitidos, el tope del cuerpo, el job de consolidación,
  las opciones de borrado, el transporte del MCP y la interfaz compilada.
- `engine/src/http/respond.ts` reúne `json` (que sale de `viewer/read.ts`) y las respuestas de texto que se
  repetían: 401 con su reto, 404, 405 y 413. Códigos, cabeceras, cuerpos y el orden de las comprobaciones no
  cambian.
- `engine/tests/http-routes.test.ts` llama al handler con peticiones y respuestas simuladas y fija ese orden;
  `server-http.test.ts` sigue lanzando el proceso real para bind, auth y Host.

### Una herramienta por fichero (#163)

- `engine/src/memory/tools.ts` (419 líneas) queda en `capture.ts`, `pending.ts` (la lista de episodios
  pendientes), `reinforce.ts` (con el registro de uso), `consolidate.ts`, `crystallize.ts` y `forget.ts`, y
  el camino del recall se muda a `recall/recall.ts` con `recall`, `recallHybrid` y la forma del hit. No hay
  barril: cada import nombra el fichero que lo exporta.
- `memory/` deja de importar de `recall/`: desaparece el único ciclo entre carpetas y, con él, las dos
  excepciones de capa y la de tamaño de `engine/tests/architecture.test.ts`.
- Sólo cambian rutas, imports y los nombres de las variables locales en castellano (`registrarUso` pasa a
  `recordUse`); las consultas y el orden de las operaciones se mueven sin editarlos, y `server-core.ts`
  sólo cambia sus imports.

### El ranking del recall se parte por política (#162)

- `engine/src/recall/search.ts` (510 líneas) queda en `fts.ts` (sintaxis de la consulta FTS5), `rescue.ts`
  (rescate laxo y sus constantes), `lexical.ts` (candidatos léxicos y sus tipos) y `fuse.ts` (RRF con la
  saliencia). No hay barril: cada import nombra el fichero que lo exporta.
- Sólo cambian rutas e imports: las constantes, las consultas y el orden de las operaciones se mueven sin
  editarlas, así que el ranking es el mismo.

### Una sola definición de las formas de fila (#161)

- `engine/src/store/rows.ts` reúne `MemoryRow`, `TraitRow` y `EpisodeRow` con los tipos del esquema de `db.ts`,
  además de `MEMORY_COLUMNS` y `SalienceRow`. El visor y la exportación a Obsidian dejan de declarar sus copias,
  que ya discrepaban en la anulabilidad de `consolidated_into`; quien selecciona menos columnas las deriva con
  `Omit` en vez de repetirlas, así que dos lectores ya no pueden discrepar sobre una columna.
- `excludeNoiseSql` pasa de `domain/noise.ts` a `store/rows.ts`, porque construye SQL: el dominio se queda con
  `isNoiseGist` y los prefijos. No cambia ninguna consulta ni el comportamiento.

### La interfaz parte `App.tsx` y `Lists.tsx` (#169)

- `App.tsx` (470 líneas) queda en composición: la cabecera, el diálogo de cristalizar, la barra de selección y los hooks de tema, atajos y debounce viven en sus propios ficheros. Las cuatro listas y sus primitivas pasan a `components/list/`, y el tipo `Selection` a `lib/selection.ts`, que rompe el ciclo de imports entre `App` y las listas. Nada visible cambia.

### engine/src se organiza por capacidad (#160)

- `engine/src` deja de ser plano: `hash.ts`, `terms.ts` y `noise.ts` pasan a `domain/`; `db.ts` y
  `connectome.ts` a `store/`; `tools.ts` y `salience.ts` a `memory/`; `search.ts` y `bench.ts` a `recall/`;
  `relations.ts` a `queries/`; `obsidian.ts` a `export/`; `engram-compat.ts` a `mcp/`; `inject.ts`, `usage.ts`,
  `hook-client.ts` y `hook-readiness.ts` a `hooks/`; y los módulos del servidor HTTP a `http/` y
  `http/viewer/`, con `pareto/classifier.ts` en `consolidation/pareto.ts`. Sólo cambian rutas e imports: no
  se parte ningún fichero ni cambia lógica.
- `engine/tests/architecture.test.ts` fija la lista de ficheros de la raíz, la matriz de dependencias entre
  carpetas, la pureza de `domain/`, la ausencia de SQL en la entrega y el trinquete de 400 líneas, con
  excepciones explícitas que sólo encogen.
- Nada de eso cambia lo que se publica: `dist/server.js`, `dist/server-http.js` y `dist/*-cli.js` conservan
  su ruta y su nombre.

### El conectoma se puede ver (#208)

- El visor gana un modo de iluminación sobre el mismo grafo: en *Ajustes del grafo* → **Conectoma**
  se encienden las aristas por co-uso, y los caminos y los nodos se alumbran según su asociación.
  El dibujo que abre no cambia: el modo nace apagado y lo que ya había se pinta igual.
- La luz sale de la fuerza, no del conteo. Una arista se vuelve más viva y más gruesa cuanto más
  arriba de lo que predice el azar aparece el par; en 0 o por debajo no se ilumina, porque un par
  que se evita no es un camino. Cada nodo lleva un halo con su asociación acumulada, normalizado
  contra el más fuerte a la vista: un grafo de asociaciones flojas se lee solo, sin quedar negro.
- El costado deja de ser decorativo: dice **cuántos turnos** se midieron, cuántos pares hay y
  cuántos se dibujan, y lista *por dónde entrar* — los nodos ordenados por asociación acumulada y
  no por vecinos, cada uno clicable. Un control de soporte mínimo filtra los pares de poca
  evidencia, y viaja al servidor para que los hubs describan las mismas aristas que se pintan.
- **Por debajo de 20 turnos medidos el panel lo dice en vez de dejar que el dibujo mienta**: con
  pocos datos, dos recuerdos usados una vez y juntos esa vez dan el máximo. Comprobado con una
  base de un solo turno, que es como se ve una instalación recién actualizada.

### El paquete que se publica es el que compilan las fuentes (#210)

- `pnpm build` borra `dist/` antes de compilar. `tsc` sólo añade, así que un módulo borrado de
  `src/` seguía compilado en disco y viajaba dentro del tarball: medido sobre este repositorio,
  **81 ficheros sobrantes y 27 módulos muertos** de la estructura anterior a la reorganización
  (`viewer.js`, `search.js`, `salience.js`, `tools/`, `pareto/`…). Lo que se publicaba dependía de
  lo que el publicador tuviera en disco, no de las fuentes.
- El job `packaging` de CI lo vigila con dos comprobaciones nuevas: que un fichero plantado en
  `dist/` no sobreviva al siguiente `build`, y que el tarball lleve `dist/ui/index.html`. Sin la
  interfaz compilada, `/viewer` responde 503 sólo a quien instala desde npm, porque en el
  repositorio siempre está construida al lado.

## 0.6.0 — 2026-10-29

### El olvido respeta `before_days` también al borrar memorias

- `forget` borraba los episodios de una memoria de saliencia baja aunque alguno fuera más nuevo que `before_days`. Con los defaults de `mismem-forget` (90 y 30 días), un episodio de 40 días atado a una memoria olvidable se borraba antes de los 90 que promete `before_days`. Ahora la memoria sólo es olvidable cuando todos sus episodios ya superaron `before_days`; mientras quede uno más nuevo, la memoria y sus episodios esperan. Las memorias sin episodios o con todos viejos se borran igual que antes, y sus episodios con ellas para que `ON DELETE SET NULL` no los devuelva a pendientes.
- El conteo de `dry_run` sale de las mismas consultas que el borrado, y un test compara lo que anuncia con lo que después borra.

### Embeddings: mejores valores por defecto para quien instala misMEM (#72)

- Con `nomic-embed-text` el corte semántico de 0,5 no cortaba nada: las 10 preguntas ajenas de la
  medición traían 5 recuerdos cada una, así que el hook de inyección añadía recuerdos sin relación a
  cada prompt. Sin `MISMEM_EMBEDDING_MIN_SCORE`, el corte por defecto ahora depende del modelo: 0,65
  para `nomic-embed-text` (también con etiqueta, p. ej. `:latest`) y 0,5 para el resto. Con 0,65 las
  preguntas ajenas bajan a 0 recuerdos sin perder aciertos. Un valor explícito, incluido `0`, sigue
  ganando siempre.
- `scripts/install.sh`: si hay `llama-server`, ofrece EmbeddingGemma 2 como opción recomendada.
  Con memorias en castellano encontró 34 de 50 paráfrasis frente a 4 de 50 de `nomic-embed-text`
  (medición de la issue). Baja el GGUF (296 MB) sólo si el usuario dice que sí, deja `llama-server`
  como servicio de systemd de usuario (`mismem-embed`, en CPU; `--embeddings-gpu` o la pregunta
  interactiva lo pasan a la GPU) y escribe en `~/.config/mismem/env` el proveedor, los prefijos y el
  corte 0,65. `nomic-embed-text` por Ollama queda como alternativa ligera. Con `--yes` el modelo no
  cambia salvo que se pida con `--embeddings gemma|nomic`: re-ejecutarlo conserva tal cual cualquier
  configuración de embeddings que ya hubiera (otro modelo, otro servidor, prefijos, corte) y no duplica el
  servicio. Si se vuelve a nomic, el servicio `mismem-embed` que montó el instalador se para y se
  desactiva para no dejar ocupados el puerto y la memoria. Con EmbeddingGemma 2 elegido pero sin servidor
  arrancado no se escribe `MISMEM_EMBEDDINGS=off`: la búsqueda degrada a palabras y se activa sola cuando
  el servidor arranca.
- README y `DEPLOY.md` dicen claro que con memorias que no estén en inglés la opción es EmbeddingGemma 2,
  que con `nomic-embed-text` el corte es 0,65 y no hay que esperar paráfrasis, y que el corte de
  EmbeddingGemma 2 recomendado pasa de 0,68 a 0,65 (misma efectividad medida, con más recuerdos por
  pregunta).

- El timeout de embeddings y el puerto HTTP dejan de aceptar valores imposibles: un negativo, basura, 0 o vacío vuelven a 3000 ms y a 3200 (antes `MISMEM_EMBEDDING_TIMEOUT_MS=-5` hacía que `AbortSignal.timeout` lanzara `RangeError` y un `MISMEM_HTTP_PORT` con basura llegaba a `listen` como `NaN`); `prepublishOnly` usa pnpm.

### jscpd sube a 5.4.1, y sus dos clones de más desaparecen

- `jscpd` pasa de 4.3.0 a 5.4.1 (versión exacta). La 5 compara dos bloques que la 4 no veía: `recall` y
  `recallHybrid` montaban igual la lista de hits, ahora en `finalizeHits`, y `MemoryList`/`PendingList`
  repetían el `<ul>` y el pie de "cargar más", ahora en `PagedList`. `pnpm dup` sigue con umbral 0 y no
  encuentra clones; no hay cambios de comportamiento ni visibles.

### `AGENTS.md` como contrato de trabajo

- `AGENTS.md` deja de ser las antiguas instrucciones de Copilot: mapa del código actual, comandos, reglas duras con
  su porqué, convenciones y trampas propias del repo, y enlaces al resto de la documentación en vez de copiarla.

### Un estándar de contribución escrito, y comprobado

- Contribuir no tenía forma: ni formularios de issue, ni plantillas de PR, ni normas escritas, y el
  README mezclaba la presentación con material de referencia y con la historia de cada iteración. Ahora
  `CONTRIBUTING.md` es la puerta de entrada (entorno, flujo trunk-based, estándar de issue y de PR,
  etiquetas, releases) y `docs/standards/` fija ramas, commits, comentarios, estilo, tests, seguridad y
  releases, cada norma con su forma de comprobarla. `docs/README.md` dice qué documento es para quién y
  qué no se documenta.
- `.github/` gana cuatro formularios de issue (error, mejora, documentación y medición de recall, cada
  uno con su criterio de cierre), los issues en blanco desactivados con un enlace al reporte privado de
  vulnerabilidades, una plantilla de PR por defecto y tres más (`release`, `dependency`, `documentation`),
  `release.yml` para agrupar las notas por etiqueta y `CODEOWNERS`.
- Las etiquetas que citan los formularios, las plantillas, `release.yml` y `CONTRIBUTING.md` se declaran
  en `.github/labels.json`. `engine/tests/contribution-standard.test.ts` falla si alguno cita una que no
  existe, o si un tipo se queda sin formulario ni excepción razonada; el workflow `labels.yml` compara
  ese fichero con las etiquetas que tiene GitHub.
- Dependabot deja de proponer saltos de versión mayor de `node` en el Dockerfile: los majors se mueven a
  mano a una LTS.
- El README pasa a ser una guía: qué es, un diagrama del sistema, el Quickstart primero y un mapa de la
  documentación. Lo que era referencia se mueve sin perder nada: el comportamiento del recall y la
  búsqueda por significado a `docs/recall.md`, los hooks a `docs/hooks.md`, y las capas, los componentes,
  la saliencia y el índice hebbiano a `docs/architecture.md`. El roadmap por fases de `engine/README.md`
  desaparece (la historia es este fichero) y la consolidación deja de repetir el despliegue de `DEPLOY.md`.

### zod 4

- zod pasa de 3.25.76 a 4.6.7 (versión exacta): `.int()` rechaza enteros fuera del rango seguro de JS (y el `inputSchema` de `forget` lo anuncia), los límites de longitud cuentan *code points* en vez de unidades UTF-16 y cambian los textos de `ZodError`; `tests/tool-schemas.test.ts` compara con `z.toJSONSchema` en vez de leer internos de zod 3.

### Un solo diálogo de confirmación en el detalle

- `MemoryView` y `TraitView` repetían el pie del diálogo de confirmación y la forma de sus props. Ambos viven ahora en `DetailParts.tsx` (`ConfirmDialog` y `DetailViewProps`), sin cambios visibles, y `pnpm dup` pasa a exigir umbral 0: ningún bloque copiado de 10 o más líneas.

### `@vitejs/plugin-react` sube a 5.2.0

- `@vitejs/plugin-react` pasa de 4.7.0 a 5.2.0, fijado exacto. `ui/vite.config.ts` llama a `react()`
  sin opciones y la 5.x sólo deja de añadir `react`/`react-dom` a `resolve.dedupe`, que aquí sobra.

### Linter con Biome, y fuera las directivas de ESLint que no hacían nada

- No había linter ni formateador. Ahora Biome 2 es el único, sólo como linter: `pnpm lint` y un step
  de CI justo después de `pnpm dup`. El formato no se toca a propósito. `biome.json` limita el
  análisis a `src/`, `ui/src/` y `tests/` en TypeScript, y deja fuera `ui/src/components/ui`, que es
  shadcn vendorizado, además de CSS, JSON y fixtures.
- Las cinco directivas de supresión de ESLint no desactivaban nada: cuatro `no-console` en
  `server-http.ts` y `used-cli.ts`, y un `no-explicit-any` en `viewer-api.test.ts`. Ese `any`
  escondía dos huecos: el mock no implementa `ServerResponse` y el cuerpo de la respuesta no tenía
  tipo. Ahora el mock se ensancha una sola vez al pasarlo al handler y el cuerpo tiene `ApiBody`.
- Reglas recomendadas desactivadas, todas por patrones deliberados del repo: `noNonNullAssertion`
  (los guardas y los tests afirman con `!` justo después de comprobar longitud o nulidad; reescribir
  los 24 usos serían cambios cosméticos), `useSemanticElements` (los roles `search`, `group` y
  `meter` son ARIA válido sobre elementos con estilos; cambiarlos por `fieldset`, `meter` o
  `search` cambiaría el marcado y el CSS sin arreglar nada) y `noAutofocus` (el formulario de
  edición enfoca el campo al abrirse). `useExhaustiveDependencies` sigue activa pero no avisa de
  dependencias de más: `GraphView` repite `size.width` a propósito para reaplicar el estado cuando
  el canvas termina de montarse. `biome.json` es JSON estricto y Biome no acepta comentarios ahí,
  así que el porqué queda en esta entrada.
- Los errores que sí eran defectos, arreglados: ocho `let` sin tipo en los CLI y el `entries` de
  `walk.ts`, tres `return` que devolvían un `void` en `viewer-static.ts`, la comprobación de
  `content-type` sin cadena opcional en `http-body.ts`, un `break` con etiqueta que no hacía nada en
  `consolidation/run.ts`, los `any` de los tests y las claves por índice de los esqueletos de carga.

### Errores, claves y ayudas en el idioma del producto

- Los errores que ven un cliente MCP o el viewer salían en inglés (`Unknown tool`, `not found`,
  `is required`, `invalid layer`) mientras el resto del producto responde en español. Ahora están en
  español, con el mismo contenido y el mismo código de estado.
- La confirmación de olvido mezclaba claves en los dos idiomas (`impacto`, `memorias_que_cita`,
  `rasgos_que_la_citan`, `episodios`). Pasan a `impact`, `memories_cited`, `traits_citing` y
  `episodes`; la UI y los tests leen las nuevas claves.
- Las ayudas de `mismem-consolidate`, `mismem-forget`, `mismem-stats`, `mismem-migrate-engram`,
  `mismem-obsidian` y `mismem-embed` usan los encabezados `Uso:` y `Variables:`, y la de
  `mismem-ingest`, que estaba entera en inglés, también está en español. Los encabezados de las ayudas
  pasan a `misMEM: CLI de ...`, el progreso de `mismem-migrate-engram` y la cabecera de `mismem-stats`
  están traducidos, y los fallos de todos los CLIs salen con el prefijo `ERROR:` en vez de `FATAL:` o
  `Error:`. Los flags y lo que hace cada comando no cambian.
- El servidor HTTP responde en español el 415 de `/mcp`, el error de parseo de JSON-RPC (mismo
  `-32700`), las acciones y endpoints desconocidos y los 404, también los del viewer. Los códigos de
  estado, los identificadores y los nombres de tools no cambian.

### Una conversación de ChatGPT sin texto no se importa

- `ingestChatGPTExport` decidía si saltarse una conversación mirando la cadena ya montada, y
  `flattenConversation` siempre emite la cabecera `# título` y `Created:`. Una conversación con
  todos los mensajes vacíos o de sistema se importaba como un episodio con sólo título y fecha.
  Ahora la decisión se toma sobre los mensajes con texto y esa conversación cuenta como `skipped`.

### Una sola versión, y comprobada

- La versión estaba escrita a mano en `engine/package.json`, `server.json` (dos campos) y
  `engine/src/server-core.ts`, y nada comparaba las cuatro. Un release podía anunciar por MCP una
  versión distinta de la publicada. Ahora `server-core.ts` lee `engine/package.json` al cargarse
  (`createRequire`, que funciona igual desde `src/` con tsx que desde `dist/`), y `tests/version.test.ts`
  falla si el `serverInfo` que ve un cliente MCP o cualquiera de los dos campos de `server.json` deja de
  coincidir con el paquete.
- `DEPLOY.md` recuerda que los tags van anotados (`git tag -a vX.Y.Z -m 'misMEM X.Y.Z'`).

### Higiene del repositorio: reportar en privado, dependencias y secretos

- `SECURITY.md` dice cómo reportar una vulnerabilidad en privado (GitHub Private Vulnerability
  Reporting), que sólo la última versión publicada recibe arreglos y qué cuenta como
  vulnerabilidad acá: la autenticación del modo HTTP, y esa DB que tiene toda la memoria. Antes
  no había ningún canal privado, así que el reporte terminaba en un issue público.
- Las convenciones pasan de `.github/copilot-instructions.md` a `AGENTS.md`, que leen todos los agentes (Claude Code a través de `CLAUDE.md`, que lo importa); el fichero de Copilot desaparece.
  `install.sh` configura Claude Code y opencode, y hasta ahora sólo Copilot cargaba esas
  convenciones: los otros dos agentes trabajaban sin ellas.
- `.github/dependabot.yml` saca la actualización de dependencias de la mano de nadie: npm en
  `engine/` (minor y patch agrupados en un PR), los actions, que están fijados por SHA y sin
  esto no se mueven nunca, y el `node:22-alpine` del Dockerfile.
- El job `secret-scan` de CI corre gitleaks sobre todos los commits en cada PR y en cada push a
  `main`, con la imagen fijada por digest. Nada buscaba una clave commiteada antes de que llegara
  a `main`.
- `.gitignore` cubre `*.db-journal`, el diario que SQLite deja al lado de la DB cuando no
  trabaja en modo WAL.

### Ningún CLI se traga un flag mal escrito

- `mismem-embed`, `mismem-bench`, `mismem-stats` y `mismem-migrate-engram` ignoraban los flags que no
  entendían: un `--scop daimon` reindexaba o contaba todos los ámbitos, un `--jsn` dejaba la salida en
  texto, un `--dryrun` migraba de verdad y un `--batch abc` caía al valor por defecto. `mismem-ingest`
  hacía lo mismo con los posicionales de más. Ahora cada uno parsea en su `<cli>-args.ts`, como
  `consolidate` y `forget`, y un flag o posicional inesperado corta con `argumento desconocido: <x>` y
  exit 64. Un valor ausente (`--scope`, `--batch`, `--limit`, `--source`) también corta, un posicional
  de ingest en blanco cuenta como ausente, y un subcomando de `mismem-ingest` que no existe se rechaza
  en vez de imprimir la ayuda.
- `mismem-stats` abría la base y, si una consulta fallaba, moría con la base abierta y sin mensaje.
  Ahora la cierra en un `finally` y el fallo sale por stderr como `[stats] FATAL: ...` con exit 1.

### La imagen y el paquete dejan de arrastrar lo que no usan

- Sin `engine/.dockerignore`, un `docker build` local mandaba al daemon `node_modules`, `dist`,
  `coverage` y cualquier `.db` que hubiera en `engine/`. El Dockerfile no los usa: sólo copia
  `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`, `src` y `ui`.
- Las dos etapas fijaban la base por tag (`node:22-alpine`), así que un rebuild meses después
  compilaba contra otra Alpine sin que nadie tocara el repositorio, y `better-sqlite3` es nativo.
  Ahora van por digest, con el tag legible al lado.
- La etapa runtime copiaba `node_modules` entero, con vite, typescript, react y vitest dentro de una
  imagen que sólo ejecuta `dist/server-http.js`. Tras `pnpm build` se hace `pnpm prune --prod`;
  `better-sqlite3` es dependencia de producción y se queda (probado con `docker build`).
- El paquete npm declaraba `MIT` sin llevar el texto de la licencia. `engine/LICENSE` es copia
  literal de la raíz y entra en `files`. En CI, `cmp LICENSE engine/LICENSE` falla si se separan, y
  hadolint revisa el Dockerfile con la imagen fijada por digest.

### `mismem-http` escucha sólo en loopback por defecto

- Sin `MISMEM_AUTH_*`, el servidor escuchaba en `0.0.0.0` y la guarda de `Host` sólo frena el
  DNS rebinding del navegador: cualquier cliente de la LAN puede mandar `Host: localhost`. Ahora el
  valor por defecto de `MISMEM_HTTP_HOST` es `127.0.0.1`. Para mantener el comportamiento anterior,
  `MISMEM_HTTP_HOST=0.0.0.0` junto con `MISMEM_AUTH_USER` y `MISMEM_AUTH_PASS`. Los contenedores no
  cambian: el Dockerfile y el ejemplo de compose ya fijan `0.0.0.0`.
- El fichero SQLite, con toda la memoria, se creaba con el umask por defecto. Ahora queda en `0600`
  (y sus `-wal` y `-shm`), y el directorio, si lo crea mismem, en `0700`. Un directorio que ya existía
  no se toca.

### Fuera el código muerto

- Se retiran `src/tools/dump-engram.ts`, `ingest-engram-dump.ts` y `smoke-recall.ts`: scripts de una sola vez
  que nada importaba ni documentaba, pero se compilaban dentro del paquete npm, y uno apagaba la
  verificación TLS antes de mandar la cabecera `Authorization`. Para migrar desde Engram sigue
  `mismem-migrate-engram`, que lee un `engram.db`. `ENGRAM_URL` y `ENGRAM_AUTH` salen de `.env.example`.
- `pnpm knip` corre en CI: falla con ficheros, exports o dependencias sin uso.

### El índice hebbiano empieza a existir

- `reinforce` recibía los `memory_ids` **juntos** —sabe que esos recuerdos se usaron en el mismo
  turno— y lo colapsaba en un bump de saliencia por recuerdo. Tiraba justo la co-ocurrencia, que
  es la señal hebbiana de verdad. Ahora la guarda: `memories.use_count` cuenta los turnos en que
  cada recuerdo se usó, y `co_use(memory_a, memory_b, n, last_at)` cuenta cada par que se usó junto.
- Se escribe desde `reinforce` y **no** desde `reinforceMemories`, porque a esa última la llama
  también el camino de recall, donde aparecer no es haberse usado. Con la reinyección por aparición
  apagada (`MISMEM_REINFORCE_ON_RECALL=off`) la señal arranca limpia: `use_count` en 0 para todos.
- Hacía falta porque `salience` hoy mide recencia, no uso: la pasada de decay escribe
  `salience_updated_at` en las 3.738 memorias, así que el campo no distingue "se usó" de "se
  marchitó". Medido sobre producción: de 1.351 memorias de más de 60 días sólo 14 tienen saliencia
  por encima de 0,85, y entre ésas hay tres marcadores de ruido `[pareto:l0]`. Ordenar por
  saliencia hoy pone arriba lo nuevo, no lo importante.
- Migración aditiva, verificada sobre copia de la DB de producción: 15 ms, `integrity_check` y
  `foreign_key_check` ok, 3.738 memorias y 216 rasgos intactos. Los pares se van por cascada
  cuando el recuerdo se borra.
- Para qué: es la fase 1 del ordenador de memoria.

### El refuerzo por uso ve lo que la inyección adelantó

- Los dos hooks no se enganchaban: `mismem-used` sólo reconocía resultados de `recall`, y lo que
  `mismem-inject` adelanta llega como adjunto `hook_additional_context`, no como `tool_result`. Un
  recuerdo inyectado y usado nunca sumaba saliencia. Medido sobre un transcript real: la inyección
  había dejado 6 ids en el turno y se veían 0.
- `parseInjection` es lo inverso de `formatInjection` y vive en el mismo archivo, para que el
  formato y su lectura no puedan derivar.
- `reinforce` cuenta los rasgos aparte (`traits`) en vez de meterlos en `unknown`. La inyección
  también adelanta rasgos, así que mezclarlos dejaba esa alarma —la de "alguien manda ids
  inventados"— sonando desde el primer día.
- Aportado por [@iDiagoValeta](https://github.com/iDiagoValeta) en #48, con el hallazgo de los
  rasgos que quedaba abierto ahí.

### El README dice lo que el código hace

- Seis gestos, no cinco: faltaba `reinforce`, y `recall` ya no refuerza siempre.
- Los binarios de los hooks (`mismem-inject`, `mismem-used`) y una sección que explica para qué
  sirven, qué no sale de la máquina y cómo se enciende el refuerzo por uso.
- Dos lugares seguían diciendo cinco invocaciones mientras el título decía seis. Ahora los tres
  dicen lo mismo.
- El viewer: la API de sólo lectura ya expone los ámbitos, el origen de cada recuerdo, los rasgos
  que lo citan y el grafo (`/api/{scopes,memories,memory/:id,trait/:id,graph}`), y el README
  mencionaba sólo los tres endpoints originales.
- La consolidación acepta OpenAI y cualquier servidor compatible desde #67, y tanto los
  componentes como la sección de privacidad hablaban sólo de DeepSeek y OpenRouter. Importa
  porque es lo que permite consolidar sin que el texto salga de la red propia.
- Una sección para el índice hebbiano.
- El README y DEPLOY.md mandaban a `docker pull ghcr.io/lucasmella-stack/mismem-brain:latest` como
  camino recomendado, y esa imagen **nunca se publicó**: las tres corridas de `docker.yml` fallan
  al empujar con `denied: permission_denied: read_package`, así que el `pull` responde `denied`.
  Cualquiera que siguiera el README se chocaba con eso. Ahora el camino documentado es el build
  local, que sí funciona, y la imagen publicada queda marcada como pendiente.
- Una sección de agradecimiento con lo que trajo [@iDiagoValeta](https://github.com/iDiagoValeta),
  que a esta altura es buena parte de lo que hace a misMEM instalable y auditable por alguien que
  no sea su autor.

### La memoria se puede exportar como bóveda de Obsidian

- `mismem-obsidian` escribe la memoria como bóveda en `<bóveda>/misMEM/`: una nota por memoria,
  rasgo y ámbito, enlazadas por origen y por parecido.
- Re-exportar sólo borra las notas cuyo frontmatter sigue declarando el id del manifiesto, y se
  niega si la base no tiene nada que exportar o el manifiesto no se puede leer: así una bóveda
  migrada a mano no se vacía por error.

### La interfaz deja de ser de sólo lectura

- UI React con shadcn y TanStack Query: listas, detalle, grafo 2D con filtros y búsqueda dentro
  del grafo.
- `viewer-actions.ts` expone POST desde el propio origen para corregir una memoria, deshacer su
  consolidación, cristalizar y lanzar una consolidación.
- Olvidar una memoria (con sus episodios) o un rasgo exige `MISMEM_VIEWER_ALLOW_DELETE=1` y dos
  pasos: el primero devuelve qué se perdería y un token de 60 s, y borra el segundo.

### La búsqueda léxica rescata paráfrasis

- Sin capa semántica, una consulta estricta (todas las palabras) que no encontraba nada dejaba
  fuera la paráfrasis que sí estaba. Ahora `recall` reintenta con una consulta OR y conserva sólo
  los candidatos que comparten al menos dos términos informativos (una con una consulta de una
  palabra, el 30 % en las largas), con un tope de 3 por capa (rasgos, episodios y memorias).
- El rescate sólo entra cuando la estricta no devolvió nada y no hay vectores comparables que
  puntuar, para no alterar una búsqueda que ya funcionaba.

### Instalación en Linux con un solo script

- `scripts/install.sh` instala y configura misMEM: elige dónde vive la DB y con qué proveedor
  consolidar, guarda la clave en `~/.config/mismem/env` con permisos 600 y deja los clientes
  llamando a `~/.local/bin/mismem-run`, sin credenciales en su configuración.

### El servidor HTTP se protege sin auth

- `MISMEM_ALLOWED_HOSTS`: sin auth, sólo se atienden `Host` de loopback y el resto responde 403,
  contra DNS rebinding.
- `MISMEM_HTTP_MAX_BODY_BYTES`: `POST /mcp` corta el cuerpo en 4 MiB con 413 sin juntarlo en
  memoria, y un `Content-Type` que no es JSON responde 415 antes de leer.

### El conectoma se puede mirar

- `/api/graph?co_use=1` suma una segunda capa lateral. La que ya había, `?related=1`, une memorias
  **parecidas**: sale de lo que cada una dice. Esta sale de lo que **pasó**: qué recuerdos usó junto
  un mismo turno. Las dos juntas valen más que cada una —parecidas que nunca se usan juntas son
  candidatas a que una reemplace a la otra— pero eso es otra entrada.
- El peso **no** es el conteo crudo, es NPMI. Un recuerdo que se usa en todos los turnos co-ocurre
  con todo, así que por conteo sería el centro del grafo sin orientar a nada: el mismo error de la
  saliencia midiendo recencia. Con NPMI, 0 es "indistinguible del azar" y 1 "nunca aparecen
  separados". Hay un test que construye el caso y falla si el ranking se ordena por grado;
  comprobado mutando el comparador.
- Hacía falta un denominador y no existía: la tabla `meta` guarda el total de turnos de uso medido,
  y se suma dentro de la misma transacción que los conteos de `co_use` para que no pueda quedar
  desfasado. Migración aditiva.
- Con pocos datos la fuerza es ruido por construcción —dos recuerdos usados una sola vez, esa vez
  juntos, dan 1—, así que cada arista viaja con su `n`, `?co_use_min_n=k` filtra por soporte y el
  resumen informa el tamaño de la muestra. Los costados de la interfaz tienen que poder decir "esto
  todavía no significa nada" en vez de pintar ruido.
- Sin el parámetro la respuesta no cambia: las aristas verticales no reciben campos nuevos y hay un
  test que compara las dos respuestas.
- Sobre copia de producción: migración en 18 ms, `integrity_check` y `foreign_key_check` ok, 3.805
  memorias y 216 rasgos intactos, y las seis aristas existentes dan fuerza 0 porque el contador nace
  ahora. Es correcto: son turnos que nadie midió, y 0 dice "no sé" en vez de inventar un número.

### El contador de turnos nace con la cota que los datos permiten

- Un cerebro que ya venía midiendo co-uso con la versión anterior guarda `n` y `use_count` de turnos
  que nadie contó. Con el contador en 0 toda fuerza vale 0, que es correcto —dice "no sé"—, pero
  **desde el primer turno medido después de actualizar** el cociente `n / turnos` se acota a 1 y cada
  par heredado se lee como asociación máxima: justo el club de los ricos que el peso existe para
  evitar. Duraba hasta que el contador pasaba por arriba de cada `n`.
- Al abrir, si el contador no existe, se siembra con el uso más alto registrado (`max(use_count)` y
  `max(n)` de `co_use`). Es una cota inferior de los turnos que hubo, porque cada uso ocupó un turno:
  subestima, nunca infla. Sólo cuando falta: un contador andando es la medición de verdad y no se pisa.
- Sobre copia de producción (2.527 memorias, 2.651 episodios, esquema previo a `use_count`): migración
  en 19 ms, nada perdido, y no siembra nada porque ahí no hay uso medido —un cerebro viejo no recibe un
  contador inventado—. Con 40 turnos reinyectados sobre ids reales, el par identidad+acompañante da
  0,112; sin semilla, el primer turno tras el deploy lo sube a **1**; con semilla (38, la cota) vuelve a
  **0**, que es la respuesta correcta para algo que acompaña a un recuerdo que está en todos los turnos.
  El par poco usado se queda en 1 con `n` de 3, y para eso está `?co_use_min_n=k`.
- El test que lo cubre afirma las dos lecturas, la de antes y la de después, así que el artefacto queda
  escrito en la suite en vez de en un comentario.

### La imagen de GHCR existe

- `ghcr.io/lucasmella-stack/mismem-brain` se publica de verdad: `0.5.0`, `0.5` y `latest`, multi-arch
  (`linux/amd64` y `linux/arm64`), con pull anónimo. Es la primera imagen que llega al registro desde
  que existe el repo, y `latest` deja de apuntar al `0.2.0` de julio de 2026.
- No hacía falta cambiar nada del workflow. Los push de v0.1.0 y v0.2.0 habían creado el paquete en
  julio, GitHub no lo vinculó al repositorio, y desde v0.3.0 todo push moría en `denied:
  permission_denied: read_package`. El paquete tampoco se veía en la lista de la cuenta por estar
  privado y sin vincular. Dos cambios en *Package settings*: el repo con rol **Write** en *Manage
  Actions access*, y la visibilidad a **Public**.
- El Quickstart de Docker del README pasa a ser `docker run ghcr.io/...` en vez de clonar y construir,
  y en `DEPLOY.md` la imagen publicada pasa a ser la opción A: el build en el servidor queda como la
  alternativa para probar un cambio sin pasar por un release. El diagnóstico queda escrito ahí, con el
  comando de `gh api` que hace visible un paquete privado sin vincular y el `docker logout ghcr.io`
  para las máquinas con credenciales viejas.

## 0.5.0 — 2026-10-23

### Que el LLM ignore un episodio ya no lo condena a la primera

- Un episodio que el LLM leía y no citaba en ninguna memoria quedaba atado a un marcador
  `[noise]` con `salience=0.05`, y `forget` lo borraba junto con el episodio. Una sola omisión del
  modelo bastaba para perder el contenido.
- Ahora cada tanda sin citar suma un strike (`uncited_count`). Recién al llegar a
  `MISMEM_CONSOLIDATION_UNCITED_STRIKES` (3, `--uncited-strikes`) el episodio pasa a ruido; mientras
  le queden, vuelve en la corrida siguiente. Reintentarlo cuesta los tokens de una tanda que ya se
  paga, no una llamada extra, y dentro de la misma corrida no se repaga.
- El resumen informa `episodes_uncited_pending`.
- Migración aditiva: `episodes.uncited_count` arranca en 0 para todo lo que ya existe.

### Una preferencia corta ya no se descarta antes del LLM

- El pre-filtro Pareto mandaba a L0 (ruido, sin pasar por el LLM) cualquier texto de menos de 40
  caracteres sin densidad: "prefiero Rust para el backend" entraba ahí, porque los patrones de
  densidad sólo reconocían código y decisiones.
- Se agregaron patrones de preferencia (`prefiero`, `uso`, `me gusta`, `dejé de`, `en vez de`,
  `elijo`, `mejor que`…), así que una preferencia breve suma densidad y llega al LLM.

### Los marcadores de ruido ya no compiten en el recall

- Las memorias `[noise] …` y `[pareto:l0] …` existen sólo para que `forget` sepa qué episodios
  borrar, pero entraban en FTS5 y en el índice semántico como cualquier otra. Desde que la relevancia
  manda sobre la saliencia, `salience=0.05` ya no alcanzaba para hundirlas: sobre la copia de
  producción, "señal" devolvía 4 marcadores de 5 memorias y "episodios" los 5 de 5.
- Ahora quedan afuera del recall por palabras y por significado, y tampoco gastan un embedding
  (`noise.ts` tiene la única definición de qué es un marcador). `forget` y el viewer los siguen viendo.
- Medido con `mismem-bench` sobre la copia de producción, con el servidor de embeddings arriba:
  `parafrasis` sube de 56/80 (70 %) a 58/80 (73 %), `literal` queda en 78/80 y las ajenas en 0/10.
  Los marcadores que llegaban al tope pasan de 43 a 0: ocupaban lugares que ahora son memorias reales.

### La saliencia puede seguir el uso en vez de la aparición

- `recall` reforzaba todo lo que devolvía, así que un recuerdo que aparece siempre y no sirve
  nunca ganaba importancia igual. Medido sobre 573 recuerdos devueltos en turnos reales de Claude
  Code, la mediana de solapamiento entre el recuerdo y la respuesta es **0,07**: casi nada de lo
  que se reforzaba se había usado.
- Herramienta MCP nueva `reinforce(memory_ids[], boost?)`: marca los recuerdos que una respuesta
  usó de verdad e informa cuántos ids no existían, así un cliente que inventa ids se nota.
- `MISMEM_REINFORCE_ON_RECALL=off` apaga el refuerzo por aparición. Por defecto sigue en `on`:
  apagarlo sin una fuente de refuerzo deja que el decaimiento mande.
- `mismem-used`: hook `Stop` de Claude Code que lee el transcript, mira el último turno y refuerza
  sólo los recuerdos cuyas palabras distintivas reaparecen en la respuesta. Habla con el servidor
  remoto por JSON-RPC (`MISMEM_HOOK_URL`) o con la base local. Tiene `--dry-run`, nunca escribe en
  stdout y nunca sale con error: un hook que rompe no vale un punto de saliencia.
- Umbrales calibrados contra esos 573 casos, no inventados: 0,2 de solapamiento y 3 palabras
  compartidas dejan pasar el 9 %, más o menos un recuerdo por llamada a `recall`.
- La tokenización de la búsqueda por palabras se movió a `terms.ts` y la comparte el hook: si las
  dos partieran el texto distinto, un recuerdo se encontraría con unas palabras y se daría por
  usado con otras.

### misMEM puede adelantar recuerdos antes de que el modelo los pida

- El modelo sólo recuerda lo que pide: si no llama a `recall`, no recuerda. `mismem-inject` es un
  hook `UserPromptSubmit` de Claude Code que busca con el prompt y devuelve unos pocos recuerdos
  por `additionalContext`.
- La búsqueda va con `reinforce: false` (campo nuevo en la entrada de `recall`): algo que el
  usuario no pidió no es uso y no puede subir la saliencia.
- Lo que inyecta queda acotado a propósito: sin episodios (son verbatim y `forget` los borra),
  3 recuerdos como mucho, 1.200 caracteres, nada que ya esté en el contexto, y nada de los ámbitos
  de `MISMEM_HOOK_EXCLUDE_SCOPES`. Un prompt sin dos palabras con sustancia ni gasta la llamada.
- **Lo inyectado viaja en cada prompt al proveedor del modelo.** `DEPLOY.md` explica cómo excluir
  los ámbitos personales y cómo revisar con `--dry-run`, que imprime ids y ámbitos pero no el texto.

### El bench dice dónde cayó el acierto, no sólo si cayó

- `mismem-bench` medía una sola cosa: si la memoria esperada estaba en el tope. Con eso, un cambio
  que mueve el acierto de la 5ª a la 1ª posición no se ve, y un cliente que muestra 3 recuerdos no
  encuentra lo que el recall@5 prometía.
- Ahora informa MRR, posición media del acierto, aciertos en la 1ª y entre las 3 primeras, y el
  reparto completo por posición.
- Del lado de la precisión: cuántos recuerdos devuelve por pregunta (el modelo los lee todos) y
  cuántos recuerdos trajeron las preguntas ajenas, no sólo cuántas trajeron algo.
- `noiseHits` cuenta los marcadores de ruido que llegaron a algún tope y tiene que ser 0. Es el
  guardia del filtro de `noise.ts`, y hay un test que falla si el filtro se cae.
- Medido sobre la copia de producción (80 preguntas, 2.527 memorias, EmbeddingGemma 2 local que
  reproduce los vectores guardados con coseno 0,9999):

  | variante | entre las 5 | en la 1ª | entre las 3 | MRR |
  |---|---|---|---|---|
  | `literal` | 78/80 (98 %) | 66 | 77 | 0,89 |
  | `literal_limpia` | 76/80 (95 %) | 66 | 76 | 0,88 |
  | `parafrasis` | 58/80 (73 %) | 41 | 52 | 0,59 |
  | `parafrasis_limpia` | 55/80 (69 %) | 36 | 49 | 0,54 |

  Ajenas 0/10 y 4,8 recuerdos devueltos de 5. Lo que el recall@5 no mostraba: con paráfrasis, un
  cliente que muestra 3 recuerdos encuentra 52 de 80 (65 %), no 73 %.

## 0.4.0 — 2026-10-12

### La búsqueda por palabras ya no tropieza con las palabras vacías

- FTS5 exige todas las palabras de la consulta, así que una pregunta entera ("¿qué decidimos sobre el
  deploy?") no encontraba nada por palabras: sólo las memorias, por significado. Ahora las palabras vacías
  (castellano e inglés) y las de una o dos letras no cuentan; los números cortos sí. Si la consulta es toda
  de palabras vacías, se busca tal cual vino.
- El modelo de embeddings sigue recibiendo la pregunta entera. Los clientes ya no necesitan limpiar la
  consulta antes de mandarla.
- Medido con `mismem-bench` (80 preguntas, 2.527 memorias): las memorias dan lo mismo que antes (70 % con
  otras palabras, 98 % con términos exactos, 0 de 10 ajenas). Lo que cambia es que rasgos y episodios, que
  sólo se buscan por palabras, ahora responden a una pregunta entera.

### Los ámbitos chicos ya no quedan pendientes para siempre

- Un ámbito con menos de `MISMEM_CONSOLIDATION_MIN_EPISODES` episodios se consolida igual cuando lleva
  `MISMEM_CONSOLIDATION_QUIET_DAYS` (14) sin episodios nuevos (`--quiet-days`). Antes una charla importada
  o un proyecto abandonado con uno o dos episodios no se consolidaba nunca y sólo se encontraba por palabras
  exactas. Con muchos ámbitos así, el tope de llamadas por corrida los reparte en varias noches.

### Un episodio que el LLM no logra procesar queda pendiente

- Si con un solo episodio la respuesta llega cortada o con JSON inválido, el episodio queda pendiente
  y la corrida sigue con el resto del ámbito. Antes, con JSON inválido se marcaba como ruido (y `forget`
  lo borraba a los 30 días) y con respuesta cortada el ámbito entero fallaba todas las noches contra el
  mismo episodio.
- El resumen de la corrida informa `episodes_skipped`.

### Documentación: una sola referencia de configuración

- `DEPLOY.md` tiene la única tabla completa de variables de entorno; el README, `engine/README.md`,
  la guía de consolidación y `.github/copilot-instructions.md` enlazan ahí en vez de repetir defaults.
- `DEPLOY.md` documenta lo que faltaba para un despliegue real: el servidor de embeddings, cuándo hay
  que reindexar, las tres tareas programadas (respaldo, consolidación, olvido) y qué texto sale a terceros.
- Corregido lo que ya no era cierto: la consolidación "vía OpenRouter", el TTL de los episodios (no
  existe: los borra `forget`), la firma de `forget`, el esquema y que la memoria "nunca sale de tu máquina"
  (con la consolidación activada, los episodios viajan al proveedor del LLM).

### Medir el recall sin tocarlo

- `mismem-bench --bank <banco.jsonl>` cuenta cuántas veces la memoria esperada sale entre las devueltas,
  por variante de pregunta y por grupo, y cuántas preguntas ajenas traen algo. Usa el mismo recall y el
  mismo servidor de embeddings que producción y no refuerza. El banco es privado y no va al repo.

### Bordes de configuración

- `MISMEM_EMBEDDING_MIN_SCORE=0` se respeta (traer todo); antes volvía a 0,5 sin avisar.
- Con `MISMEM_EMBEDDING_PROVIDER=openai` y sin `MISMEM_EMBEDDING_URL`, el default es
  `http://127.0.0.1:8080` (llama-server). Antes heredaba la URL de Ollama y la búsqueda por
  significado quedaba apagada en silencio.
- `MISMEM_CONSOLIDATION_MAX_EPISODE_CHARS` más chico que la marca de recorte ya no produce
  episodios más largos que el tope.
- La ayuda de `mismem-embed` lista `MAX_CHARS` y `TIMEOUT_MS`, y aclara cuándo hace falta `--force`.

### La consolidación ya no descarta contenido válido como ruido

- Un resumen de más de 500 caracteres ya no invalida la memoria: el `gist` se recorta y el texto completo
  pasa a `details`. Antes la memoria se descartaba en silencio y, si era la única de la tanda, todos sus
  episodios quedaban marcados como "sin señal" y se borraban con el siguiente `forget`.
- Si el LLM devuelve alguna memoria mal formada, o un JSON sin la lista de memorias, la respuesta entera
  cuenta como inválida: la tanda se parte y se reintenta, igual que con un JSON roto.
- El error de un JSON roto ya no incluye el texto de la respuesta (terminaba en el log del cron).

### Un JSON roto de un solo episodio ya no traba el ámbito

- Si el LLM devuelve JSON inválido con un único episodio, ese episodio queda como ruido
  y la corrida sigue con el resto. Antes el ámbito entero fallaba y la próxima noche
  chocaba contra el mismo episodio.
- Si ese episodio venenoso sale, la tanda siguiente vuelve a llenarse. En
  `engram-compat` el tope se quedaba en 1 y procesaba de a uno. Si la respuesta
  se corta, el tope chico se mantiene (el modelo no entra más).

### Vectores y consolidación más robustos

- Una tanda de vectores que falla ya no deja sin vector a todas las siguientes; recién dos fallas seguidas
  cortan (el servidor está caído). En la primera corrida grande, 660 de 756 memorias nuevas quedaron sin
  vector por una sola tanda lenta.
- Al modelo de embeddings le llegan como mucho 4000 caracteres por memoria (`MISMEM_EMBEDDING_MAX_CHARS`):
  el resumen va adelante y no se pierde, y en CPU ARM rinde mucho más.
- La consolidación rellena vectores de a 8.
- Un JSON mal armado del LLM parte la tanda y reintenta, como una respuesta cortada.

### Embeddings desde cualquier servidor compatible con OpenAI

- `MISMEM_EMBEDDING_PROVIDER=openai` + `MISMEM_EMBEDDING_URL` piden `/v1/embeddings` (p. ej. llama-server);
  Ollama sigue siendo el default y no cambia.
- Prefijos distintos para consulta y documento (`MISMEM_EMBEDDING_QUERY_PREFIX` / `_DOC_PREFIX`).
- Corte de parecido configurable (`MISMEM_EMBEDDING_MIN_SCORE`, default 0,5).
- Medido sobre una copia real (1.353 memorias, 80 preguntas con otras palabras): con EmbeddingGemma 2,
  sus prefijos y corte 0,68, el recuerdo correcto sale entre los 5 primeros en 73 de 80 y ninguna de
  10 preguntas ajenas trae recuerdos (con nomic y 0,5 traían las 10).

### La consolidación vuelve a andar y tiene el costo acotado

- `DEEPSEEK_API_KEY` consolida con DeepSeek directo; OpenRouter queda como alternativa.
- Cada llamada pide como mucho 8192 tokens de respuesta, el máximo de `deepseek-chat`. Antes no había
  tope, OpenRouter reservaba unos 100.000 por llamada y respondía HTTP 402 por saldo.
- Si una respuesta igual llega cortada (`finish_reason: length`), la tanda se parte a la mitad y se
  reintenta; el ámbito sigue con ese tamaño. Antes se perdía la tanda entera con "JSON inválido".
- Un ámbito se consolida en tandas que entran en un presupuesto de caracteres; un episodio enorme viaja
  recortado (principio y final). Antes las tandas grandes pasaban el contexto del modelo (163.840
  tokens) y volvían con HTTP 400.
- Un ámbito se vacía en la misma corrida, hasta un tope de 60 llamadas por noche.
- Un 401/402/403 corta la corrida en el primer error en vez de repetirse por cada ámbito.
- Los episodios que el LLM leyó y no citó en ninguna memoria quedan como ruido (`[noise] N episodios sin
  citar`, saliencia 0,05) y no se vuelven a mandar ni a pagar. Si la tanda no dio ninguna memoria válida,
  quedan pendientes como antes.

### La relevancia manda sobre la saliencia

- La saliencia sólo desempata entre recuerdos casi igual de relevantes
  (`SALIENCE_RRF_WEIGHT` 0.02 → 0.0002). Antes un recuerdo muy usado tapaba al
  correcto: sobre una copia real (1.353 memorias, 80 preguntas con otras
  palabras), el correcto entraba entre los 5 primeros 4 veces; ahora 18, y 73
  con un modelo de embeddings multilingüe.
- La búsqueda por palabras ordena por coincidencia (bm25) y después por
  saliencia; la semántica desempata por saliencia a igual parecido.

## 0.3.0 — 2026-07-28

### Decay y olvido coherentes

- Decay exponencial de `salience` con checkpoint idempotente y vida media
  configurable (90 días por defecto).
- El refuerzo Hebbiano aplica primero el decay pendiente y actualiza el
  checkpoint de la memory.
- `forget --dry-run` calcula elegibilidad sin escribir; las memories tienen
  período de gracia y al purgarlas elimina sus episodes consolidados para que
  no reaparezcan.
- Migración automática y aditiva para DBs existentes.

### Recall híbrido consistente

- FTS5 y semántica se ejecutan sobre candidatos independientes de `limit`.
- Fusión RRF con salience, conservando prioridad traits > memories > episodes.
- MCP `recall`, `mem_search`, Engram directo y viewer comparten el mismo núcleo.
- El viewer no aplica refuerzo y vuelve a ser realmente read-only.
- Descripciones MCP actualizadas; `mem_context` permanece como contexto reciente.

### Índice semántico seguro

- No se mezclan modelos ni dimensionalidades incompatibles.
- Cambiar de modelo reindexa automáticamente sin borrar el vector anterior si
  Ollama falla.
- `mismem-embed --status` diagnostica el índice y `--force` permite reconstruirlo.
- Actualizar una memory invalida su embedding para el siguiente backfill.

### Documentación y calidad

- Explicación concisa de episodes, memories y traits.
- 80+ tests incluyendo decay, migraciones, consistencia entre superficies,
  propiedad de prefijo y cambio de modelo.
- `better-sqlite3` 12.11.1 para instalaciones precompiladas compatibles con
  Node 24, verificadas en CI junto con Node 22.

## 0.2.0 — 2026-07-24

Los dos "bordes conocidos" de la 0.1.0, liquidados:

### Dedup en captura e ingesta
- `capture` calcula `content_hash` (sha256) y re-capturar el mismo `(scope, body)`
  devuelve el id original en vez de duplicar. Re-ingestar un export completo
  ahora es idempotente.
- Migración automática y aditiva al abrir la DB: backfill de hashes para filas
  existentes (chunked, seguro para DBs grandes en producción).
- `mismem-ingest walk` reporta `chunksDeduped`.

### Búsqueda semántica opcional (recall híbrido)
- `recall` / `mem_search` ahora combinan FTS5 (léxico) con coseno sobre
  embeddings (semántico): "problemas de plata" encuentra "deudas".
- Embeddings vía **Ollama local** (`nomic-embed-text` default). Sin Ollama,
  degradación silenciosa a FTS5 puro — cero configuración obligatoria.
- Sin extensiones nativas: vectores como BLOB en la misma SQLite, coseno
  brute-force en JS (para memoria personal de miles de filas, <50ms).
- Nueva CLI `mismem-embed` para backfill idempotente; la consolidación
  nocturna embebe automáticamente las memorias nuevas.
- Hits semánticos marcados con `via: "semantic"` y con refuerzo Hebbiano.
- Env: `MISMEM_EMBEDDINGS=off`, `MISMEM_OLLAMA_URL`, `MISMEM_EMBEDDING_MODEL`.

## 0.1.0 — 2026-07-24

Primera versión pública. Historia condensada del desarrollo (abril–julio 2026):

### Núcleo (abril 2026)
- Engine MCP stdio con schema de 3 capas (`episodes` → `memories` → `traits`),
  las 5 invocaciones (`capture`, `recall`, `consolidate`, `crystallize`, `forget`),
  FTS5 + refuerzo Hebbiano en recall, scopes jerárquicos y suite de tests (Vitest).
- Servidor **Streamable HTTP** stateless (server+transport por request) con capa
  **engram-compat** (`mem_save`, `mem_search`, `mem_context`, `mem_session_*`, …)
  para clientes que hablan el protocolo Engram.
- Dockerfile multi-arch (`mismem-brain`, Alpine) + guía de deploy con Traefik
  (TLS, BasicAuth, healthcheck) y estrategia de backup diario
  (`VACUUM INTO` + scp, retención 14 días).
- Viewer read-only en `/viewer` + `/api/{stats,recent,search}`.
- Fix de robustez: orden estable en `mem_context`, escape seguro de queries FTS5.

### Consolidación LLM (abril 2026)
- Destilación nocturna episodes → memories vía OpenRouter (DeepSeek V3 default):
  idempotente, anti-alucinación (filtra evidencia fuera del batch), memoria stub
  con salience baja cuando no hay señal, tolerante a salidas no conformes del LLM.
- **Pre-filtro Pareto**: clasificador que descarta ruido antes de gastar tokens.
- CLIs: `mismem-ingest` (exports ChatGPT / transcripts VS Code),
  `mismem-consolidate`, `mismem-forget`, `mismem-migrate-engram`, `mismem-stats`.

### Preparación pública (julio 2026)
- Line endings normalizados (`.gitattributes`), docs genéricos sin referencias a
  infraestructura personal, README con arquitectura y quickstart, historial fresco.
