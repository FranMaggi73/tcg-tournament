# TCG Tournament — Proyecto General

Torneos suizos de Yu-Gi-Oh. Los textos de la app, los PR y la documentación van en español rioplatense simple.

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
- `tournaments/{id}`: `id, name, createdBy, date, status, currentRound, currentRoundId, totalRounds, format`, `deleting` mientras se borra, `reopened` (la última ronda a la que se volvió atrás), `clock` si la ronda usa el reloj y `leagueId` si es de una liga. **No** lleva el código de invitación.
- `clock` (adentro del torneo): `roundId, left, startedAt, pausedAt`. Falta `left` (milisegundos) menos lo que pasó desde `startedAt` hasta `pausedAt`, o hasta ahora. Las dos horas las pone el servidor. Vale solo si `roundId` es la ronda en curso. Los torneos sin reloj no lo llevan.
- `tournaments/{id}/players/{playerId}`: `id, uid, name, totalScore, wins, losses, opponentWinPct, opponentOpponentWinPct, lostRoundsSquared, rank, status, hadBye`. El id es el UID de la persona; si la agregó el juez sin cuenta, es un id automático y `uid` va vacío. **Nunca lleva email**: lo lee cualquiera con sesión que abra el torneo. Buscar en todos los torneos a la vez solo devuelve los propios.
- `tournaments/{id}/registrations/{uid}`: `uid, email, code, createdAt`. Solo lo ven el juez y esa persona.
- `tournaments/{id}/rounds/{roundId}`: `id, tournamentId, roundNumber, status, createdAt, pending, version`. `pending` son los resultados que faltan; `version` sube con cada resultado, para que dos pestañas no se pisen. `lastMatch` es la última partida que cargó un jugador: con eso las reglas comprueban la cuenta.
- `tournaments/{id}/rounds/{roundId}/matches/{matchId}`: `id, roundId, player1Id, player2Id, player1Score, player2Score, winnerId, status`, y desde que cargan los jugadores `loadedBy` (`player1`, `player2` o `judge`), `report1` y `report2` (lo último que cargó cada uno, con `times`, cuántas veces). Leerlos siempre con `torneo/carga.ts`. Un resultado sin `loadedBy`, o distinto del informe de quien figura, es del juez. `player2Id = "BYE"` para el BYE; `winnerId = ""` en una partida completa es doble derrota.
- `tournament_codes/{code}`: `tournamentId, createdBy`. Se abre solo sabiendo el código.

### Ligas
- `leagues/{id}`: `id, name, createdBy, createdAt, status` (`open` o `closed`), `points` (lista: 1.º, 2.º…), `rest` (los demás), `tournaments`, `members`, `links` y `changed` (el último torneo que se tocó: las reglas comprueban esa copia contra el torneo, como `lastMatch`).
- La forma de los jugadores de la copia no la pueden mirar las reglas: leer una liga siempre con `leerLiga`, que no falla con datos rotos.
- `tournaments.{tournamentId}` (adentro de la liga): `name, date, done, players`, y cada jugador `id, name, rank` y `guest` si no tiene cuenta. Es una copia de los **puestos**, nunca de los puntos: así la tabla sale de leer un solo documento y cambiar los puntos no reescribe nada.
- `members`: los UID de quienes jugaron, que son los que la pueden ver. `links`: a qué fila suma cada jugador sin cuenta, si el organizador lo dijo.

### Personas
- `users/{uid}`: `uid, displayName, photoURL, bio, updatedAt`. Sin email. La foto solo puede ser de una cuenta de Google (`lib/fotos.ts`); una vieja de otro sitio no se muestra, y se ve la inicial.
- `friendships/{uidMenor_uidMayor}`: `id, user1Id, user2Id, status, createdAt, expiresAt`. Las viejas tienen otro id y siguen valiendo.
- `notifications/{tournamentId_recipientId}`: invitaciones a torneos. Vencen a los 7 días.

### Datos viejos sin uso
`pedidos` (con `participantes` y `cartas`) y `notificaciones_pedido` son de los pedidos grupales, una función que se sacó. Pueden seguir guardados en producción, con emails. Las reglas niegan toda lectura y escritura: no volver a abrirlos ni borrarlos desde la app. Cómo borrarlos a mano está en `README.md`.

## Quién puede qué
- **Juez** (`createdBy`): todo lo del torneo. Agrega jugadores solo en la inscripción.
- El reloj lo mueve solo el juez, con una ronda en curso. Las reglas piden esos cuatro campos, hasta 3 horas y horas del servidor.
- Cerrar varias partidas pendientes juntas solo se puede al avanzar o finalizar, como doble derrota 0–0 y si el servidor comprueba que el reloj de esa ronda llegó a cero (`cierraPorTiempo`).
- **Jugador**: se anota una vez, con el código y sin puntos. Después solo carga el resultado de su partida.
- Carga cualquiera de los dos con cuenta, en la ronda en curso y mientras no se cumpla el tiempo según el servidor; en pausa o sin reloj también. Entra enseguida, hasta 6 veces cada uno por partida: sin tope, alguien podría cambiarlo sin parar y trabar al juez.
- Al volver atrás a una ronda que ya estaba cerrada carga solo el juez (`reopened` es la ronda en curso). Si le arranca de nuevo el reloj, los jugadores vuelven a poder hasta que llegue a cero; en pausa también. Volver atrás con una app anterior no deja la marca: ahí los jugadores todavía pueden.
- Quien se retira puede cargar la partida que ya está jugando, a propósito: esa partida sigue contando. En las rondas siguientes no tiene partida.
- **Lo del juez es final**: lo que carga, corrige o confirma no lo pisa un jugador. Si el juez juega, carga como juez.
- Si los dos jugadores cargaron distinto, vale lo último y queda marcado hasta que coincidan o decida el juez. Se puede avanzar igual, pero se avisa antes.
- Un jugador no escribe puntos ni mueve `pending` sin su partida en el mismo envío. Cuando un jugador cierra la ronda, la tabla la rehace el celular del juez (`refreshStandings`); si no está, al entrar o al armar la ronda siguiente.
- El historial de torneos lo ve solo su dueño.
- Una amistad la acepta solo quien la recibe, y un rechazo solo lo borra quien rechazó. Las invitaciones van solo a amigos y a nombre propio.

Todo cambio de permisos lleva su caso permitido y su caso denegado en `frontend/tests/emulador/reglas.test.ts`.

## Ligas (`frontend/src/lib/liga/tabla.ts`)
- Cada torneo terminado da puntos por el puesto final, el mismo de su tabla. Sugeridos: 10, 7, 5, 3 y 1 al resto. Un puesto compartido da lo mismo a todos los que lo comparten.
- Desempate: puntos, torneos ganados (también un primer puesto compartido), mejor puesto. Si siguen iguales, comparten la posición.
- Quien abandonó suma por su puesto. Participó quien tuvo partida en una ronda que arrancó, aunque haya quedado sin resultado. Quien nunca tuvo partida no suma ni cuenta el torneo.
- **Una persona es su cuenta (UID).** Sin cuenta, es una fila distinta en cada torneo, aunque el nombre sea igual. Solo el organizador las une, a mano, y se puede deshacer. Nunca se juntan dos personas del mismo torneo.
- El torneo dice a qué liga pertenece (`leagueId`) y la liga lo tiene en su lista: las reglas piden que las dos cosas cambien en el mismo envío. Por eso está en una sola liga, nadie mete uno en una liga ajena y borrar un torneo lo saca de la liga.
- La copia se guarda al empezar (para que los jugadores ya la puedan ver), al armar una ronda en la que alguien juega por primera vez y al finalizar, en la misma transacción del torneo. Si lo hizo una app anterior, se pone al día cuando el organizador abre la liga (`syncTournament`).
- Terminada es de solo lectura: tampoco se puede borrar uno de sus torneos hasta reabrirla. No se termina con torneos sin finalizar. Solo se borra una liga sin torneos. Hasta 50 torneos por liga.
- La ven quien la organiza y quienes jugaron en alguno de sus torneos. No se pueden listar las ajenas. El inicio las busca por `members`, no por el `leagueId` de los torneos: los terminados se leen una sola vez por celular y pueden entrar a una liga después. Cualquiera puede ponerme en los `members` de su liga: por eso se piden solo las de quienes organizaron un torneo que juego, hasta 20 por consulta. Si se llega a ese tope, las que falten se buscan por sus torneos: ninguna de verdad queda escondida. Una liga sin ningún torneo que juego no se muestra.
- Tamaño máximo (`entra`): 850 KB, 10.000 jugadores contando todos los torneos, o 13.000 sumando además las cuentas que la ven y las uniones. Con más, las reglas se quedan sin memoria antes de llegar a 1 MB. Si una unión no entra, no se guarda y se explica. Al finalizar, si no entra, el torneo termina igual, sin sumar, y se avisa.

## Ciclo de vida del torneo
- `registration` → `playing` → `completed`. Al empezar se cierra la inscripción y se fija el formato.
- Para avanzar no puede haber resultados pendientes, salvo que se haya cumplido el tiempo de la ronda. El avance manda la ronda que se ve en pantalla: un doble clic no crea dos.
- Volver atrás borra la ronda actual y rehace la tabla. Desde la ronda 1 vuelve a la inscripción.
- Se puede corregir cualquier ronda mientras el torneo está en curso, eligiéndola en la pestaña Partidas; las partidas viejas se leen solo al elegirlas. No se vuelven a emparejar las rondas siguientes.
- Un torneo finalizado no se modifica, solo se borra. Uno en curso no se borra.
- Borrar elimina también jugadores, inscripciones, rondas, partidas y código.

## Reloj de la ronda (`frontend/src/lib/torneo/reloj.ts`)
- Es opcional. Sugiere 50 minutos, lo que dice el reglamento (KDE-US Tournament Policy 2.5, «Time Limits»). A un duelo no es oficial: sugiere 15.
- **Al llegar a cero, las partidas de la ronda sin resultado son doble derrota**, en los dos formatos. Al mejor de 3 es lo que dice el reglamento («End of Match Procedures»); a un duelo lo decidió el dueño. Se deduce del reloj, sin escribir nada (una lectura por persona, para confirmarlo): todos lo ven y dejan de figurar como pendientes. El juez las cambia con los toques de siempre. Si suma tiempo o reinicia, vuelven a pendientes.
- Se guardan (0–0, sin ganador) recién al armar la ronda siguiente o finalizar, en el mismo envío y después de que el juez confirme cuáles son. Lo que otro dispositivo cargó en el medio queda. Guardadas, se corrigen como cualquiera.
- Sin reloj, en pausa, sin señal o sin la hora del servidor, no se da el tiempo por cumplido ni se guarda nada. Al llegar a cero, y cada vez que el celular despierta con el reloj en cero, primero se confirman con el servidor la hora y el reloj.
- Se escribe solo al tocar un botón, nunca por segundo. Al armar otra ronda, volver atrás o finalizar se borra en el mismo paso.

## Sistema suizo (`frontend/src/lib/torneo/suizo.ts`)
Sigue el reglamento oficial de Yu-Gi-Oh (KDE-US Tournament Policy 2.5). Qué sale del reglamento y qué decidimos nosotros está arriba de ese archivo.
- Rondas según los inscriptos al empezar: 4 a 8 son 3, 9 a 16 son 4, 17 a 32 son 5, y así. Un drop no las cambia. Se pueden jugar más, con confirmación.
- Puntos: 3 por victoria o BYE, 0 por derrota. **No hay empates**: si una partida no termina es doble derrota y pierden los dos.
- Desempate, en orden: % de victorias de los rivales, % de los rivales de los rivales, suma de los cuadrados de las rondas perdidas y partido entre ellos. Si nada los separa, comparten el puesto.
- No hay top cut: gana el primero de la tabla al terminar las rondas.
- La tabla se calcula **siempre** desde las partidas. Lo que se guarda en cada jugador es una copia que se rehace al terminar cada ronda.
- Emparejar (`parejas.ts` busca siempre la mejor combinación, no una aproximada), en orden: nadie queda sin partida y hay un solo BYE, solo si son impares; no repetir rival mientras haya forma de evitarlo; no repetir BYE, y que le toque a quien tiene menos puntos; juntar puntajes parecidos (la menor suma de diferencias al cuadrado). Sin drops y dentro de las rondas previstas nunca se repite un rival.
- El juez elige quién ganó o doble derrota; no se deduce del marcador. BO3: gana quien llega a 2 duelos, y la doble derrota acepta 0-0, 1-0, 0-1 o 1-1. BO1 (casual, no oficial): 1-0, 0-1, o doble derrota 0-0.

## Cuidar el cupo gratuito
50.000 lecturas y 20.000 escrituras por día para toda la app. No agregar suscripciones ni consultas repetidas; reutilizar lo que la página ya tiene. El consumo estimado está en `README.md`.
