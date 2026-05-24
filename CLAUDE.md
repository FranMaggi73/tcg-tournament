# TCG Tournament — Proyecto General

## Arquitectura
Monorepo con frontend y backend separados que se comunican vía REST API.

- `frontend/` — SvelteKit 5 + TypeScript + Tailwind 4 + DaisyUI 5
- `backend/` — Go 1.22+ + Gin + Firebase Admin SDK

## Firebase — roles por capa
- **Frontend**: Firebase client SDK → Auth (login/logout) + Firestore `onSnapshot` (real-time read-only)
- **Backend**: Firebase Admin SDK → solo verifica tokens JWT en cada request

El frontend NUNCA llama al backend para leer datos — lee Firestore directo.
El backend NUNCA escribe en Firestore directamente desde el cliente — solo el judge puede modificar vía API.

## Modelo de Datos

### Torneos (colección `tournaments`)
- Documento raíz con campos: `id`, `name`, `createdBy`, `status`, `currentRound`, `totalRounds`, `format`, `inviteCode`
- **Sin campo `participants`** — los jugadores viven en la subcolección `/tournaments/{id}/players`
- Subcolección `players`: documentos individuales por jugador
- Subcolección `rounds`: cada round tiene ID único (UUID, NO `round_N`)
  - Subcolección `matches` dentro de cada round

### Jugadores (subcolección `tournaments/{id}/players`)
Campos: `id`, `name`, `email`, `totalScore`, `wins`, `losses`, `draws`, `omw`, `gw`, `ogw`, `status`, `hadBye`

### Matches (subcolección `tournaments/{id}/rounds/{roundId}/matches`)
Campos: `id`, `roundId`, `player1Id`, `player2Id`, `player1Score`, `player2Score`, `winnerId`, `status`
- `player2Id = "BYE"` para byes
- `winnerId = ""` para empates

### Amistades (colección `friendships`)
Campos: `id`, `user1Id`, `user2Id`, `status`, `createdAt`

### Notificaciones (colección `notifications`)
Campos: `id`, `type`, `recipientId`, `senderId`, `tournamentId`, `inviteCode`, `tournamentName`, `message`, `read`, `createdAt`, `expiresAt`
- Se auto-expiran a los 7 días
- El frontend las lee directamente de Firestore (sin backend)

### Perfiles de usuario (colección `users`)
Campos: `uid`, `displayName`, `photoURL`, `bio`, `updatedAt`
- Se crean automáticamente al primer login vía Google

## Roles de usuario
- `judge`: crea torneo, avanza rondas, edita resultados, dropea jugadores (requiere pasar por el backend)
- `viewer`: ve el torneo en tiempo real (solo Firestore onSnapshot, sin backend)
- El rol se deriva del campo `createdBy` en Firestore

## Contrato entre frontend y backend
- El frontend envía Firebase ID token en el header `Authorization: Bearer <token>`
- El backend verifica el token y extrae el UID
- Si `UID == torneo.createdBy` → es judge, puede operar
- El backend devuelve JSON, el frontend nunca calcula pairings

## API Routes

### Públicas
| Método | Ruta | Handler |
|--------|------|---------|
| GET | `/tournaments/:id` | GetTournament |
| GET | `/tournaments/:id/standings` | GetStandings |
| GET | `/tournaments/:id/export` | ExportStandings |
| POST | `/tournaments/:id/players` | RegisterPlayer |
| POST | `/tournaments/join` | JoinTournamentByCode |

### Protegidas (requieren Auth)
| Método | Ruta | Handler |
|--------|------|---------|
| POST | `/tournaments` | CreateTournament |
| DELETE | `/tournaments/:id` | DeleteTournament |
| PATCH | `/tournaments/:id/complete` | CompleteTournament |
| POST | `/tournaments/:id/rounds/next` | NextRound |
| PATCH | `/tournaments/:id/matches/:matchId` | UpdateMatchResult |
| PATCH | `/tournaments/:id/players/:playerId/status` | UpdatePlayerStatus |
| DELETE | `/tournaments/:id/players/:playerId` | RemovePlayer |
| POST | `/tournaments/:id/rollback` | RollbackRound |
| POST | `/friends` | AddFriend |
| GET | `/friends` | GetFriends |
| GET | `/friends/pending` | GetPendingRequests |
| PATCH | `/friends/:id` | UpdateFriendshipStatus |

## Ciclo de Vida del Torneo
- **Estado `registration`**: Los jugadores pueden unirse mediante un `InviteCode` único. El judge puede configurar nombre y formato. Los jugadores se pueden **eliminar** completamente.
- **Estado `playing`**: Se activa al generar la primera ronda.
  - El `InviteCode` queda invalidado.
  - Ya no se pueden unir nuevos jugadores ni eliminarse.
  - El formato (BO1/BO3) queda bloqueado.
  - Los jugadores activos se pueden **dropear** (pasan a `dropped`). Los dropeados se pueden **restaurar** a `active`.
- **Estado `completed`**: Torneo finalizado via `PATCH /tournaments/:id/complete`. Solo se puede eliminar el torneo.
- **Rollback**: Elimina la ronda actual y sus matches de Firestore. Si se vuelve a ronda 0, el status regresa a `registration`.

## Formatos y Validación de Resultados
- **BO1**: Solo se permite resultado 1-0 o 0-1.
- **BO3**: Solo se permiten resultados 2-0, 2-1, 0-2, 1-2 o 1-1 (empate).
  - El `winnerId` se deriva de los scores en el backend (vacío = empate).
- **Scoring real en el backend**: Tanto BO1 como BO3 otorgan 3 puntos por victoria y 1 por empate (el código no diferencia formato al calcular scores).

## Algoritmo suizo (solo backend)
- Rondas = ceil(log2(jugadores activos))
- Tiebreakers: OMW% → GW% → OGW%
- Editar rondas pasadas recalcula standings pero NO re-parea rondas futuras

## Sistema de Amigos e Invitaciones
- Los usuarios pueden añadir amigos mediante solicitudes de amistad (`pending` → `accepted`/`declined`).
- El judge puede listar sus amigos aceptados para enviar invitaciones del torneo.
- Las invitaciones se envían como notificaciones en la colección `notifications` de Firestore **directamente desde el frontend** (sin pasar por el backend).
- Se evitan invitaciones duplicadas por recipient + tournament.
- Las notificaciones expiran a los 7 días y se eliminan automáticamente al leerlas.
- El badge de invitaciones en la Sidebar suma invitaciones de torneo no leídas + solicitudes de amistad pendientes.

## Sistema de Pedidos

### Modelos de Datos
- **Pedido** (colección `pedidos`): `id`, `nombre`, `vendedor`, `organizadorId`, `estado`, `costoEnvio`, `traking`, `courier`, `inviteCode`, `creadoEn`
- **Participante** (subcolección `pedidos/{id}/participantes`): `id`, `uid`, `nombre`, `email`, `fcmToken`, `cartas`
- **Carta** (subcolección `pedidos/{id}/participantes/{uid}/cartas`): `id`, `nombre`, `imagen`, `cardId`, `cantidad`, `precioUnitario`, `subtotal`

### Rutas API (Protegidas excepto `GET /pedidos/join/:inviteCode`)
| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/pedidos` | Crear nuevo pedido |
| GET | `/pedidos/:id` | Obtener detalle de pedido con participantes |
| GET | `/pedidos/join/:inviteCode` | Unirse a pedido con inviteCode |
| POST | `/pedidos/:id/join` | Unirse a pedido (requiere auth) |
| GET | `/pedidos` | Obtener pedidos del usuario (como organizador y participante) |
| POST | `/pedidos/:id/cartas` | Agregar carta a un participante |
| PUT | `/pedidos/:id/cartas/:cartaId` | Actualizar carta |
| DELETE | `/pedidos/:id/cartas/:cartaId` | Eliminar carta |
| PATCH | `/pedidos/:id/cerrar` | Cerrar pedido y calcular totales |
| PATCH | `/pedidos/:id/tracking` | Agregar traking y cambiar estado a "en_camino" |
| PATCH | `/pedidos/:id/entregado` | Marcar pedido como entregado |
| POST | `/pedidos/invitar-amigo` | Envitar invitación a un amigo (solo organizador) |

### Flujo de Pedidos
- Un usuario puede crear un pedido como organizador.
- El organizador puede invitar a amigos aceptados a unirse al pedido.
- Los participantes pueden agregar cartas a su lista personal.
- El organizador puede cerrar el pedido, calcular totales y enviar notificaciones de cobro.
- El organizador puede actualizar el tracking y marcar como entregado.
- Las notificaciones de pedido se manejan mediante Firestore directamente desde el frontend (similar al sistema de amistades).

## Comandos
- Frontend: `cd frontend && npm run dev`
- Backend: `cd backend && go run cmd/main.go`
- Tests backend: `cd backend && go test ./...`
- Typecheck frontend: `cd frontend && npm run check`

## Issues conocidos
- `ProcessMatchAtomic` usa `+=` para scores — editar un resultado existente duplica puntos (requiere full recalc). `UpdateStandings` recalcula tiebreakers pero los campos `wins/losses/draws/totalScore` siguen siendo acumulativos.
- `DeleteTournament` no elimina subcolecciones de Firestore (players, rounds, matches) — quedan huérfanos.
- `RemovePlayer` solo está permitido durante `registration`; durante `playing` hay que usar `dropParticipant`.
- No hay tests en el backend.
- El scoring en `ProcessMatchResult` siempre otorga 3 puntos por victoria independientemente del formato (BO1 y BO3 reciben el mismo puntaje).
- El handler `JoinPedido` ahora obtiene el email real del usuario desde Firestore users collection (corregido).
- El método `invitarAmigo` fue agregado para enviar invitaciones a amigos (corregido).