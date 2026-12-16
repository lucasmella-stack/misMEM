# Estilo de código

Las convenciones de lenguaje, idioma, CLI, formato y esquema están en
[`AGENTS.md`](../../AGENTS.md#convenciones-que-el-código-no-deja-ver) y no se repiten aquí. Esto es lo que
`AGENTS.md` no dice.

## Ficheros

- Minúsculas con guiones: `server-http.ts`, `migrate-engram-cli.ts`.
- Un fichero que supera con claridad su responsabilidad se parte por responsabilidades, no por tamaño.

## Shell

Los scripts de `scripts/` llevan `set -euo pipefail`, y eso convierte un detalle de tuberías en una
respuesta equivocada:

- **Nunca canalizar hacia un consumidor que deja de leer antes de que el productor termine de escribir**
  (`grep -q`, `head`, `read`). El consumidor cierra la tubería, el productor muere por **SIGPIPE con 141** y
  `pipefail` da el pipeline entero por fallido, aunque la coincidencia se haya encontrado. Se guarda la
  salida (`salida="$(cmd || true)"`) y se compara con `case`, o se filtra con un here-string
  (`grep -qE "..." <<<"$salida"`).
- Aparece **sólo cuando la salida no entra de una vez en la tubería**, así que pasa en desarrollo y falla en
  la máquina de alguien. Lo vigila `engine/tests/shell-scripts.test.ts`; `shellcheck --severity=error`, que
  corre en CI, no conoce esta familia.
- **Se juzga por lo que el comando respondió, no por el código de salida de la tubería**, cuando lo que
  importa es el contenido.

## Lint y dependencias

- Una regla de Biome desactivada se justifica en el `CHANGELOG.md` ([Comentarios](comments.md)).
- `pnpm knip` falla con ficheros, exports y dependencias sin uso: no se deja código por si acaso.
- `pnpm dup` falla ante cualquier bloque copiado de 10 líneas o más (umbral 0): se extrae, no se pega.
- Una dependencia nueva se justifica en el PR y entra con versión exacta ([Seguridad](security.md)).
