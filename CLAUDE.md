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
- `tournaments/{id}/players/{playerId}`: `id, uid, name, totalScore, wins, losses, opponentWinPct, opponentOpponentWinPct, lostRoundsSquared, rank, status, hadBye`. El id es el UID de la persona; si la agregó el juez sin cuenta, es un id automático y `uid` va vacío. **Nunca lleva email**: lo lee cualquiera con sesión que abra el torneo. Buscar en todos los torneos a la vez solo devuelve los propios.
- `tournaments/{id}/registrations/{uid}`: `uid, email, code, createdAt`. Solo lo ven el juez y esa persona.
- `tournaments/{id}/rounds/{roundId}`: `id, tournamentId, roundNumber, status, createdAt, pending, version`. `pending` son los resultados que faltan; `version` sube con cada resultado, para que dos pestañas no se pisen.
- `tournaments/{id}/rounds/{roundId}/matches/{matchId}`: `id, roundId, player1Id, player2Id, player1Score, player2Score, winnerId, status`. `player2Id = "BYE"` para el BYE; `winnerId = ""` en una partida completa es doble derrota.
- `tournament_codes/{code}`: `tournamentId, createdBy`. Se abre solo sabiendo el código.

### Personas
- `users/{uid}`: `uid, displayName, photoURL, bio, updatedAt`. Sin email. La foto solo puede ser de una cuenta de Google (`lib/fotos.ts`); una vieja de otro sitio no se muestra, y se ve la inicial.
- `friendships/{uidMenor_uidMayor}`: `id, user1Id, user2Id, status, createdAt, expiresAt`. Las viejas tienen otro id y siguen valiendo.
- `notifications/{tournamentId_recipientId}`: invitaciones a torneos. Vencen a los 7 días.

### Pedidos
- `pedidos/{id}`: `id, nombre, vendedor, organizadorId, estado, costoEnvio, tracking, courier, inviteCode, creadoEn` `cerradoEn` (último cierre), `congelado` mientras se cierra y `borrando` mientras se borra. Solo lo ven quienes participan.
- `pedidos/{id}/participantes/{uid}`: `uid, nombre, abono, listo, codigo, totalCartas, ultimaCarta, ultimoCobro`. Sin email. `totalCartas` cambia en el mismo envío que agrega o borra la carta nombrada en `ultimaCarta`, y las reglas lo comprueban de los dos lados. `ultimoCobro` son los montos del último cobro mandado y cuándo: impide repetirlo aunque la persona borre el aviso.
- `pedidos/{id}/participantes/{uid}/cartas/{cartaId}`: `id, nombre, imagen, cardId, cantidad, precioUnitario, subtotal, rareza`.
- `pedido_codes/{code}`: lo que muestra el link antes de entrar. Se abre de a uno y sin sesión.
- `notificaciones_pedido/{uid}/items/{id}`: `tipo` es `invitacion_pedido`, `cobro` o `llegada`. El id es fijo por pedido y tipo (`inv_`, `cobro_` o `llegada_` más el id del pedido): volver a cerrar reemplaza el cobro si cambió algún monto, y si no cambió no avisa. Al dejar el pedido, el cobro se borra.

## Quién puede qué
- **Juez** (`createdBy`): todo lo del torneo. Agrega jugadores solo en la inscripción.
- **Jugador**: se anota una vez, con el código y sin puntos. Después solo mira.
- **Organizador** (`organizadorId`): cambia el estado del pedido y carga abonos. No toca cartas ajenas. Saca gente solo al cerrar (quien no tiene cartas ni abono; lo comprueban las reglas) o al borrar el pedido.
- **Participante**: sus cartas y su `listo`, solo con el pedido abierto. Sale solo si no tiene un abono cargado.
- El historial de torneos lo ve solo su dueño.
- Una amistad la acepta solo quien la recibe, y un rechazo solo lo borra quien rechazó. Las invitaciones van solo a amigos y a nombre propio.

Todo cambio de permisos lleva su caso permitido y su caso denegado en `frontend/tests/emulador/reglas.test.ts`.

## Ciclo de vida del torneo
- `registration` → `playing` → `completed`. Al empezar se cierra la inscripción y se fija el formato.
- Para avanzar no puede haber resultados pendientes. El avance manda la ronda que se ve en pantalla: un doble clic no crea dos.
- Volver atrás borra la ronda actual y rehace la tabla. Desde la ronda 1 vuelve a la inscripción.
- Se puede corregir cualquier ronda mientras el torneo está en curso, eligiéndola en la pestaña Partidas; las partidas viejas se leen solo al elegirlas. No se vuelven a emparejar las rondas siguientes.
- Un torneo finalizado no se modifica, solo se borra. Uno en curso no se borra.
- Borrar elimina también jugadores, inscripciones, rondas, partidas y código.

## Sistema suizo (`frontend/src/lib/torneo/suizo.ts`)
Sigue el reglamento oficial de Yu-Gi-Oh (KDE-US Tournament Policy 2.5). Qué sale del reglamento y qué decidimos nosotros está arriba de ese archivo.
- Rondas según los inscriptos al empezar: 4 a 8 son 3, 9 a 16 son 4, 17 a 32 son 5, y así. Un drop no las cambia. Se pueden jugar más, con confirmación.
- Puntos: 3 por victoria o BYE, 0 por derrota. **No hay empates**: si una partida no termina es doble derrota y pierden los dos.
- Desempate, en orden: % de victorias de los rivales, % de los rivales de los rivales, suma de los cuadrados de las rondas perdidas y partido entre ellos. Si nada los separa, comparten el puesto.
- No hay top cut: gana el primero de la tabla al terminar las rondas.
- La tabla se calcula **siempre** desde las partidas. Lo que se guarda en cada jugador es una copia que se rehace al terminar cada ronda.
- Emparejar (`parejas.ts` busca siempre la mejor combinación, no una aproximada), en orden: nadie queda sin partida y hay un solo BYE, solo si son impares; no repetir rival mientras haya forma de evitarlo; no repetir BYE, y que le toque a quien tiene menos puntos; juntar puntajes parecidos (la menor suma de diferencias al cuadrado). Sin drops y dentro de las rondas previstas nunca se repite un rival.
- El juez elige quién ganó o doble derrota; no se deduce del marcador. BO3: gana quien llega a 2 duelos, y la doble derrota acepta 0-0, 1-0, 0-1 o 1-1. BO1 (casual, no oficial): 1-0, 0-1, o doble derrota 0-0.

## Ciclo de vida del pedido
- `abierto` → `cerrado` → `en_camino` → `entregado`. De `cerrado` se puede volver a `abierto`.
- Cerrar congela el pedido, lee todas las cartas y calcula. Si falla una lectura, no se cierra.
- Quien no cargó cartas sale del pedido al cerrar. Si tiene un abono, el cierre pide confirmación y la persona queda, para no perder el registro de lo que hay que devolverle.
- Un pedido con `borrando` no tiene vuelta atrás: solo se puede terminar de borrar.
- Cada uno paga sus cartas más el envío dividido en partes iguales. El cobro descuenta el abono.

## Cuidar el cupo gratuito
50.000 lecturas y 20.000 escrituras por día para toda la app. No agregar suscripciones ni consultas repetidas; reutilizar lo que la página ya tiene. El consumo estimado está en `README.md`.
