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

## Módulo de Pedidos Grupales de Cartas Yu-Gi-Oh

Este módulo es completamente independiente del módulo de torneos TCG. Reutiliza el sistema de autenticación existente (Firebase Auth + Google OAuth) y los perfiles de usuario de la colección `users/` de Firestore, sin tocar nada del módulo de torneos.

### Sistema de Invitaciones — dos mecanismos (igual que los torneos)

El sistema de amigos ya existe en la app (colección `friendships` en Firestore, con estados "pending"/"accepted"). Reutilizarlo exactamente igual que en torneos.

#### Mecanismo 1 — Código de invitación
Link público `/pedidos/{inviteCode}/join` que cualquiera puede usar (no necesita ser amigo previo).

#### Mecanismo 2 — Invitación directa a amigos
Igual que `InviteFriendsModal.svelte` del módulo de torneos. El organizador puede abrir un modal, ver su lista de amigos aceptados (llamando a GET /friends del backend existente) y enviar invitaciones directamente a Firestore en la colección `notificaciones_pedido/{uid}/items/{notifId}` con tipo: "invitacion_pedido", incluyendo el inviteCode para que el receptor pueda unirse con un click desde su perfil o desde el badge de notificaciones.

El receptor ve la invitación en su perfil (igual que las invitaciones de torneo) y tiene botones "Unirse" y "Rechazar". Al aceptar, llama al backend POST /pedidos/:id/join con el inviteCode.

### Nuevo archivo frontend
- `frontend/src/lib/components/pedidos/InvitarAmigosModal.svelte`
  Copiar la estructura de `InviteFriendsModal.svelte` adaptada para pedidos.

El organizador tiene ambas opciones disponibles en el detalle del pedido (mientras está en estado "abierto"):
- Botón "Copiar link de invitación" (código)
- Botón "Invitar amigos" (modal con lista de amigos aceptados)

### Modelo de Datos — Firestore

#### Colección `pedidos/{pedidoId}`
```
{
  id: string,
  nombre: string,             // ej: "Pedido Agosto - MagicCard"
  vendedor: string,           // nombre libre, solo referencia
  organizadorId: string,      // UID del creador
  estado: "abierto" | "cerrado" | "en_camino" | "entregado",
  costoEnvio: number | null,  // se carga al cerrar
  tracking: string | null,    // número de seguimiento, se carga después
  courier: string | null,     // "Andreani" | "Correo Argentino" | "OCA" | "Otro"
  inviteCode: string,         // código único de 8 chars para unirse
  creadoEn: timestamp
}
```

#### Subcolección `pedidos/{pedidoId}/participantes/{uid}`
```
{
  uid: string,
  nombre: string,
  email: string,
  fcmToken: string | null
}
```

#### Subcolección `pedidos/{pedidoId}/participantes/{uid}/cartas/{cartaId}`
```
{
  id: string,
  nombre: string,
  imagen: string,             // URL de la imagen de YGOPRODECK
  cardId: number,             // ID de la carta en YGOPRODECK
  cantidad: number,
  precioUnitario: number,     // precio que cotizó el vendedor
  subtotal: number            // cantidad * precioUnitario
}
```

#### Colección `notificaciones_pedido/{uid}/items/{notifId}`
```
{
  pedidoId: string,
  pedidoNombre: string,
  tipo: "invitacion_pedido" | "cobro" | "llegada",
  
  // Solo para tipo "invitacion_pedido":
  inviteCode: string,
  organizadorNombre: string,
  
  // Solo para tipo "cobro":
  subtotalCartas: number,
  costoEnvioPropio: number,
  total: number,
  
  leida: boolean,
  creadaEn: timestamp
}
```

### Reglas de Negocio

1. El organizador crea el pedido → se genera un `inviteCode` único de 8 caracteres
2. Para invitar: compartir link `/pedidos/{inviteCode}/join` O invitar amigos directamente desde el modal
3. Mientras el pedido está en estado `abierto`, cada participante puede agregar/editar/eliminar sus cartas
4. El organizador **cierra** el pedido: carga el `costoEnvio` → el sistema calcula el total de cada participante (suma de sus subtotales + costoEnvio dividido en partes iguales entre todos los participantes) → se crea una notificación de tipo "cobro" en `notificaciones_pedido` para cada participante
5. El organizador puede cargar el `tracking` y el `courier` en cualquier momento post-cierre → estado pasa a `en_camino`
6. El organizador marca como `entregado` → se crea notificación de tipo "llegada" para todos los participantes

### Cálculo de Totales
- Costo de envío se divide en **partes iguales** entre todos los participantes
- Total de cada participante = suma(subtotales de sus cartas) + (costoEnvio / cantidadParticipantes)

### Buscador de Cartas

Usar la API pública de YGOPRODECK directamente desde el frontend:
- Endpoint: `https://db.ygoprodeck.com/api/v7/cardinfo.php?fname={query}&num=10&offset=0`
- Debounce de 400ms sobre el input
- Mostrar: imagen (`card_images[0].image_url_small`), nombre (`name`), tipo (`type`)
- El usuario selecciona una carta, ingresa cantidad y precio unitario, y se agrega a su lista

### Backend — Go

Nuevos archivos:
- `backend/internal/models/pedido_models.go`
- `backend/internal/handlers/pedidos_handler.go`
- `backend/internal/pedidos/repository.go`

Rutas nuevas a agregar en `cmd/main.go`:

#### Públicas
- `GET /pedidos/join/:inviteCode` → obtener info básica del pedido por código

#### Protegidas (requieren Firebase Auth)
- `POST /pedidos` → crear pedido (genera inviteCode automático)
- `GET /pedidos` → listar pedidos del usuario (como organizador o participante)
- `GET /pedidos/:id` → obtener pedido completo con participantes
- `POST /pedidos/:id/join` → unirse al pedido
- `POST /pedidos/:id/cartas` → agregar carta (para el uid autenticado)
- `PUT /pedidos/:id/cartas/:cartaId` → editar carta propia
- `DELETE /pedidos/:id/cartas/:cartaId` → eliminar carta propia
- `PATCH /pedidos/:id/cerrar` → cerrar pedido + cargar costoEnvio (solo organizador) → calcula totales y escribe notificaciones de cobro en Firestore
- `PATCH /pedidos/:id/tracking` → cargar tracking + courier (solo organizador) → estado pasa a "en_camino"
- `PATCH /pedidos/:id/entregado` → marcar entregado (solo organizador) → escribe notificaciones de llegada en Firestore

Usar el mismo middleware `AuthMiddleware` ya existente. Seguir los mismos patrones de error y respuesta JSON del resto del backend.

### Frontend — SvelteKit 5

Nuevas rutas:
- `frontend/src/routes/pedidos/+page.svelte` → lista de pedidos del usuario
- `frontend/src/routes/pedidos/nuevo/+page.svelte` → formulario de creación
- `frontend/src/routes/pedidos/[id]/+page.svelte` → detalle del pedido
- `frontend/src/routes/pedidos/[inviteCode]/join/+page.svelte` → página pública para unirse

Nuevos componentes:
- `frontend/src/lib/components/pedidos/BuscadorCartas.svelte` → buscador con debounce contra YGOPRODECK
- `frontend/src/lib/components/pedidos/CartaItem.svelte` → carta con cantidad, precio, subtotal y botón eliminar
- `frontend/src/lib/components/pedidos/ResumenParticipante.svelte` → resumen de un participante (nombre + total de cartas)
- `frontend/src/lib/components/pedidos/CerrarPedidoModal.svelte` → modal para ingresar costo de envío al cerrar
- `frontend/src/lib/components/pedidos/InvitarAmigosModal.svelte` → igual que InviteFriendsModal adaptado para pedidos

Nuevos servicios:
- `frontend/src/lib/types/pedidos.ts` → interfaces TypeScript
- `frontend/src/lib/services/pedidos_api.ts` → cliente REST hacia el backend Go
- `frontend/src/lib/services/pedidos_firestore.ts` → suscripciones onSnapshot a Firestore

#### Vista del detalle `/pedidos/[id]` según estado y rol

**Estado `abierto`:**
- Buscador de cartas Yu-Gi-Oh con debounce
- Lista de cartas propias con cantidad, precio unitario, subtotal y botón eliminar
- Total propio acumulado visible
- Panel con resumen de todos los participantes (nombre + total de sus cartas)
- Si es organizador: botón "Cerrar Pedido" (abre CerrarPedidoModal) + botón "Invitar Amigos" (abre InvitarAmigosModal) + botón "Copiar link de invitación"

**Estado `cerrado`, `en_camino` o `entregado`:**
- Tabla resumen con cada participante: subtotal cartas + parte del envío + total a pagar
- Si hay tracking: mostrarlo con el courier y link al sitio correspondiente
- Si es organizador y no hay tracking aún: formulario para cargar tracking + selector de courier
- Si es organizador y estado != "entregado": botón "Marcar como Entregado"

#### Notificaciones de pedido en el perfil
- En `/profile/+page.svelte` agregar una sección nueva "Notificaciones de Pedidos" que lea `notificaciones_pedido/{uid}/items` con onSnapshot
- Tipo "invitacion_pedido": mostrar botones "Unirse" y "Rechazar"
- Tipo "cobro": mostrar desglose (cartas + envío + total)
- Tipo "llegada": mostrar aviso de que el pedido llegó

#### Sidebar
- Agregar ítem de navegación "Pedidos" con ícono de caja/paquete apuntando a `/pedidos`
- Integrar el conteo de notificaciones de pedido no leídas al badge existente del perfil (sumar a las de torneos y solicitudes de amistad)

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