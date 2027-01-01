# TCG Tournament — Proyecto General

Torneos suizos de cartas y pedidos grupales de Yu-Gi-Oh. Los textos de la app, los PR y la documentación van en español rioplatense simple.

## Arquitectura
- `frontend/` — SvelteKit 5 (estático) + TypeScript + Tailwind 4 + DaisyUI 5. Ver `frontend/CLAUDE.md`.
- `firestore.rules` — la única defensa: valida todo lo que escribe la app.
- `scripts/migrar.mjs` — pasa los datos viejos a la forma actual. Por defecto solo simula.

**No hay servidor.** La app lee y escribe Firestore directo, con transacciones o lotes. Solo se usan Auth, Firestore y Hosting, que entran en el plan gratuito (Spark). No agregar nada que pida facturación: ni Cloud Run, ni Functions, ni Storage.

## Comandos
| Desde la raíz | |
|---|---|
| `npm run emuladores` | Auth y Firestore de mentira (pide Java 25) |
| `npm --prefix frontend run dev:local` | App conectada a los emuladores |
| `npm --prefix frontend run check` / `test` / `run build` | Tipos, pruebas unitarias, compilar |
| `npm run test:emulador` | Permisos, recorridos completos y migración |
| `./deploy.sh` | Publica índices, reglas y hosting en **producción** |

Nunca probar contra el proyecto real: usar siempre un proyecto `demo-*`.

## Modelo de datos

### Torneos
- `tournaments/{id}`: `id, name, createdBy, date, status, currentRound, currentRoundId, totalRounds, format` y `deleting` mientras se borra. **No** lleva el código de invitación.
- `tournaments/{id}/players/{playerId}`: `id, uid, name, totalScore, wins, losses, draws, omw, gw, ogw, status, hadBye`. El id es el UID de la persona; si la agregó el juez sin cuenta, es un id automático y `uid` va vacío. **Nunca lleva email**: lo lee cualquiera con sesión.
- `tournaments/{id}/registrations/{uid}`: `uid, email, code, createdAt`. Solo lo ven el juez y esa persona.
- `tournaments/{id}/rounds/{roundId}`: `id, tournamentId, roundNumber, status, createdAt, pending, version`. `pending` son los resultados que faltan; `version` sube con cada resultado, para que dos pestañas no se pisen.
- `tournaments/{id}/rounds/{roundId}/matches/{matchId}`: `id, roundId, player1Id, player2Id, player1Score, player2Score, winnerId, status`. `player2Id = "BYE"` para el BYE; `winnerId = ""` es empate.
- `tournament_codes/{code}`: `tournamentId, createdBy`. Se abre solo sabiendo el código.

### Personas
- `users/{uid}`: `uid, displayName, photoURL, bio, updatedAt`. Sin email.
- `friendships/{uidMenor_uidMayor}`: `id, user1Id, user2Id, status, createdAt, expiresAt`. Las viejas tienen otro id y siguen valiendo.
- `notifications/{tournamentId_recipientId}`: invitaciones a torneos. Vencen a los 7 días.

### Pedidos
- `pedidos/{id}`: `id, nombre, vendedor, organizadorId, estado, costoEnvio, tracking, courier, inviteCode, creadoEn` y `congelado` mientras se cierra o se borra. Solo lo ven quienes participan.
- `pedidos/{id}/participantes/{uid}`: `uid, nombre, abono, listo, codigo`. Sin email.
- `pedidos/{id}/participantes/{uid}/cartas/{cartaId}`: `id, nombre, imagen, cardId, cantidad, precioUnitario, subtotal, rareza`.
- `pedido_codes/{code}`: lo que muestra el link antes de entrar. Se abre de a uno y sin sesión.
- `notificaciones_pedido/{uid}/items/{id}`: `tipo` es `invitacion_pedido`, `cobro` o `llegada`.

## Quién puede qué
- **Juez** (`createdBy`): todo lo del torneo. Agrega jugadores solo en la inscripción.
- **Jugador**: se anota una vez, con el código y sin puntos. Después solo mira.
- **Organizador** (`organizadorId`): cambia el estado del pedido y carga abonos. No toca cartas ajenas.
- **Participante**: sus cartas y su `listo`, solo con el pedido abierto.
- Una amistad la acepta solo quien la recibe. Las invitaciones van solo a amigos y a nombre propio.

Todo cambio de permisos lleva su caso permitido y su caso denegado en `frontend/tests/emulador/reglas.test.ts`.

## Ciclo de vida del torneo
- `registration` → `playing` → `completed`. Al empezar se cierra la inscripción y se fija el formato.
- Para avanzar no puede haber resultados pendientes. El avance manda la ronda que se ve en pantalla: un doble clic no crea dos.
- Volver atrás borra la ronda actual y rehace la tabla. Desde la ronda 1 vuelve a la inscripción.
- Se puede corregir cualquier ronda mientras el torneo está en curso. No se vuelven a emparejar las rondas siguientes.
- Un torneo finalizado no se modifica, solo se borra. Uno en curso no se borra.
- Borrar elimina también jugadores, inscripciones, rondas, partidas y código.

## Sistema suizo (`frontend/src/lib/torneo/suizo.ts`)
- Rondas = ceil(log2(jugadores activos)). Se pueden jugar más, con confirmación.
- Puntos: 3 por victoria o BYE, 1 por empate, 0 por derrota. Desempate: OMW → GW → OGW. El criterio exacto está arriba de ese archivo.
- La tabla se calcula **siempre** desde las partidas. Lo que se guarda en cada jugador es una copia que se rehace al terminar cada ronda.
- Emparejar: nadie queda sin partida; un solo BYE y solo si son impares; no repetir rival; no repetir BYE; puntajes parecidos. En ese orden.
- BO1: 1-0 o 0-1. BO3: 2-0, 2-1, 1-2, 0-2 o 1-1.

## Ciclo de vida del pedido
- `abierto` → `cerrado` → `en_camino` → `entregado`. De `cerrado` se puede volver a `abierto`.
- Cerrar congela el pedido, lee todas las cartas y calcula. Si falla una lectura, no se cierra.
- Cada uno paga sus cartas más el envío dividido en partes iguales. El cobro descuenta el abono.

## Cuidar el cupo gratuito
50.000 lecturas y 20.000 escrituras por día para toda la app. No agregar suscripciones ni consultas repetidas; reutilizar lo que la página ya tiene. El consumo estimado está en `README.md`.
