# TCG Tournament — Frontend

## Stack
- SvelteKit 2 + TypeScript
- Svelte 5 Runes (`$state`, `$derived`, `$derived.by`, `$effect`, `$props`, `$bindable`)
- Tailwind CSS 4 + DaisyUI 5 (tema oscuro custom TCG)
- Heroicons
- Firebase SDK 12 (Firestore real-time + Auth)
- Vite 8 + Vitest 4

## Comandos clave
- dev contra los emuladores: `npm run dev:local` (antes, `npm run emuladores` en la raíz)
- dev con los datos de `.env`: `npm run dev`
- build: `npm run build`
- typecheck: `npm run check`
- pruebas unitarias: `npm test` (`tests/unidad`)
- pruebas con el emulador: `npm run test:emulador` **desde la raíz** (`tests/emulador`)

## Estructura
```
src/
├── lib/
│   ├── components/
│   │   ├── Sidebar.svelte                  # Navegación global colapsable + badge de invitaciones
│   │   ├── auth/
│   │   │   └── LoginForm.svelte            # Login con Google (signInWithPopup)
│   │   └── tournaments/
│   │       ├── CreateTournamentModal.svelte # Modal para crear torneo
│   │       ├── InviteFriendsModal.svelte    # Modal para enviar invites a amigos
│   │       ├── MatchResultEditor.svelte     # Editor de resultados de matches
│   │       ├── ParticipantManager.svelte    # Gestión de jugadores (drop/restore/remove/join)
│   │       └── StandingsTable.svelte        # Tabla de standings con export CSV
│   ├── torneo/suizo.ts       # Tabla y emparejamientos, funciones puras
│   ├── torneo/parejas.ts     # Parejas de menor costo total (algoritmo de Edmonds)
│   ├── fotos.ts              # Qué fotos de perfil se aceptan y se muestran
│   ├── pedidos/calculos.ts   # Totales y validación de cartas, funciones puras
│   ├── services/
│   │   ├── acciones.ts       # Base de las escrituras: errores en español, reintentos, códigos, usuario actual
│   │   ├── tournament_api.ts # Escrituras de torneos (tournamentApi)
│   │   ├── friends.ts        # Amistades (friendshipApi)
│   │   ├── pedidos_api.ts    # Escrituras de pedidos (pedidosApi)
│   │   ├── pedidos_firestore.ts # Suscripciones de pedidos
│   │   ├── auth-utils.ts     # logout helper
│   │   ├── export.ts         # CSV export (generateStandingsCSV, downloadCSV)
│   │   ├── firebase.ts       # Firebase init (auth, db)
│   │   ├── notifications.ts  # Firestore notifications (sendInvite, getNotifications, markAsRead...)
│   │   ├── roles.ts          # judge/viewer role derivation (getTournamentRole)
│   │   ├── tournament.ts     # Lecturas y suscripciones de torneos
│   │   └── user.ts           # User profile resolution + cache (ensureUserProfile, resolveUserProfiles...)
│   ├── stores/
│   │   ├── auth.svelte.ts         # Auth state reactivo + initAuthObserver + waitForAuth
│   │   ├── notifications.svelte.ts # Badge counter de invitaciones (invitationCountStore, refreshInvitationCount)
│   │   └── users.svelte.ts        # User profile cache reactivo (userCache, setCachedProfile, getCachedProfile)
│   └── types/
│       └── firebase.ts       # TypeScript interfaces
└── routes/
    ├── +layout.svelte        # Auth guard + Sidebar condicional
    ├── +layout.ts            # ssr = false (app CSR-only)
    ├── +page.svelte          # Landing: login o "unirse con código"
    ├── profile/+page.svelte  # Perfil, amigos, solicitudes pendientes, notificaciones
    └── tournaments/
        ├── manage/+page.svelte          # Lista de torneos del judge + torneos donde participa
        └── [id]/
            ├── +page.svelte            # Vista pública: pairings en vivo
            └── manage/
                ├── +page.svelte        # Panel del judge: settings, participants, matches
                └── +page.ts           # Load + guard: redirige si no es judge
```

## Tipos clave
Están en `src/lib/types/firebase.ts` y `src/lib/types/pedidos.ts`. El modelo de datos completo está en el `CLAUDE.md` de la raíz.

## Roles & Seguridad
- `judge`: Crea torneos, gestiona participantes (remove/drop/restore), registra resultados, avanza rondas, rollback, finaliza, elimina torneos.
- `viewer`: Consulta el torneo, pairings y standings en tiempo real (read-only).
- El rol se deriva del campo `createdBy` del torneo (`getTournamentRole(uid, tournament)`).
- **Acceso**: La ruta `/tournaments/[id]/manage` está protegida por `+page.ts` que valida `UID == createdBy`. Redirige a `/tournaments/[id]` si no es judge.
- **Auth guard global**: `+layout.svelte` redirige a `/` si el usuario no está autenticado y la ruta no es `/`.

## Flujo de Datos
- **Lectura**: `onSnapshot` directo para lo que cambia en vivo.
- **Escritura**: solo desde `tournament_api.ts`, `friends.ts`, `pedidos_api.ts`, `notifications.ts` y `user.ts`. Los componentes no escriben en Firestore.
- Cada escritura va envuelta en `accion()`, que convierte los errores de Firebase en un mensaje en español. `AvisoError` es para mensajes pensados para mostrar.
- Si dos personas pueden chocar, usar `transaccion()`. Si un cambio toca más de un documento, va todo en el mismo lote.
- Lo que valida el código para avisar bien también lo tiene que validar `firestore.rules`.
- Las reglas permiten abrir hasta 20 documentos distintos por lote: por eso los avisos de pedidos salen de a 12.

## Tiempo real
- NO usar WebSockets.
- Usar Firestore `onSnapshot` para actualizaciones en vivo.
- Desuscribirse siempre en `onDestroy` para evitar memory leaks.
- `subscribeToTournament` → documento del torneo
- `subscribeToPlayers` → subcolección de jugadores
- `subscribeToMatches(tournamentId, roundDocId, cb)` → subcolección de matches (requiere `roundDocId` del documento Firestore, NO el número de ronda)
- `followMatches(tournamentId, cb)` → sigue las partidas de una ronda por vez (`follow`) y corta la anterior; usarlo en las páginas en lugar de `subscribeToMatches`, y llamar a `stop` en `onDestroy`
- `findRound(tournamentId, roundNumber)` → resuelve el `roundDocId` a partir del número de ronda

## Servicios de escritura

### `tournamentApi`
| Método | Descripción |
|--------|-------------|
| `createTournament(name, format)` | Crea el torneo y su código |
| `updateTournament(id, {name, format})` | Solo en la inscripción |
| `ensureInviteCode(t)` / `getInviteCodes()` | Código de un torneo / de todos los propios |
| `joinByCode(code, name)` / `joinOwnTournament(id, name)` | Anotarse / anotarse el juez |
| `addGuest(id, name)` | El juez suma a alguien sin cuenta |
| `setPlayerStatus(id, playerId, status)` | Dropear o restaurar |
| `removeParticipant(id, playerId)` | Solo en la inscripción |
| `advanceRound(id, fromRound)` | Crea la ronda siguiente a la que se ve en pantalla |
| `submitMatchResult(id, roundId, matchId, outcome, s1, s2)` | Carga o corrige un resultado |
| `rollbackRound(id, fromRound)` | Borra la ronda actual |
| `completeTournament(id)` / `deleteTournament(id)` | Finalizar / borrar con todo lo de adentro |

### `friendshipApi`
`addFriend`, `getFriends`, `getPendingRequests`, `getOutgoingRequests`, `cancelRequest`, `updateStatus`.

### `pedidosApi`
`crearPedido`, `asegurarCodigo`, `obtenerPorInviteCode`, `listarPedidos`, `unirseAPedido`, `agregarCarta`, `editarCarta`, `eliminarCarta`, `cerrarPedido`, `descongelar`, `reabrirPedido`, `actualizarTracking`, `marcarEntregado`, `eliminarPedido`, `salirDePedido`, `actualizarAbono`, `actualizarListo`.

`cerrarPedido(id, envio, abonosVistos)` tira `AbonosSinCartas` si alguien sin cartas tiene un abono y su uid no está en `abonosVistos`.

## Sidebar (`Sidebar.svelte`)
- Colapsable (estado `collapsed` como `$bindable`)
- Muestra badge numérico en el ítem "Perfil" con el total de invitaciones no leídas + solicitudes de amistad pendientes
- El contador se actualiza en `onMount` via `refreshInvitationCount()` del store `notifications.svelte.ts`
- Resuelve el perfil del usuario actual desde `userCache`

## Sistema de Notificaciones
- Las reglas solo dejan invitar a amigos, a nombre propio y a un torneo o pedido que uno organiza
- `notificationService.sendInvite(...)` usa un id fijo por torneo y persona: no hay invitaciones repetidas
- Expiración automática a los 7 días (`expiresAt`)
- Al aceptar/rechazar, se marcan como leídas y se eliminan de Firestore con un delay de 500ms
- El store `invitationCountStore` en `notifications.svelte.ts` suma invites no leídas + pending friend requests para el badge

## Resultados
- El juez elige `player1`, `player2` o `double_loss` en `MatchResultEditor`, y después los duelos de cada uno. Solo se ofrecen marcadores válidos.
- No hay empates. La doble derrota se guarda como partida completa con `winnerId = ""`; así se leen también los empates viejos (`outcomeOf`).
- `isValidResult()` lo valida en la app y `resultadoValido` en las reglas.

## Notas de implementación importantes
- La app es **CSR-only** (`ssr = false` en `+layout.ts`) — todo depende de Firebase Auth cliente
- `waitForAuth()` en los `load()` functions garantiza que el estado de auth esté listo antes de verificar roles
- `ensureUserProfile()` se llama automáticamente en el auth observer al primer login, creando el documento en `/users/{uid}` sin sobreescribir datos existentes
- `resolveUserProfiles(uids)` usa caché en memoria (`userCache`) para evitar N+1 queries a Firestore

## Módulo de Pedidos Grupales de Cartas Yu-Gi-Oh

Este módulo es completamente independiente del módulo de torneos TCG. Reutiliza el sistema de autenticación existente (Firebase Auth + Google OAuth) y los perfiles de usuario de Firestore, pero no interactúa con las colecciones de torneos.

### Stack
- SvelteKit 5 Runes (`$state`, `$derived`, `$effect`)
- Tailwind CSS 4 + DaisyUI 5 (tema oscuro TCG)
- Firebase SDK 12 (Firestore real-time + Auth)
- Vite 8 + Vitest 4

### Rutas
- `frontend/src/routes/pedidos/+page.svelte` → lista de pedidos del usuario
- `frontend/src/routes/pedidos/nuevo/+page.svelte` → formulario de creación
- `frontend/src/routes/pedidos/[id]/+page.svelte` → detalle del pedido
- `frontend/src/routes/pedidos/[inviteCode]/join/+page.svelte` → página pública para unirse

### Componentes
- `frontend/src/lib/components/pedidos/BuscadorCartas.svelte` → buscador con debounce contra YGOPRODECK
- `frontend/src/lib/components/pedidos/CartaItem.svelte` → carta con cantidad, precio, subtotal y botón eliminar
- `frontend/src/lib/components/pedidos/ResumenParticipante.svelte` → resumen de un participante (nombre + total de cartas)
- `frontend/src/lib/components/pedidos/CerrarPedidoModal.svelte` → modal para ingresar costo de envío al cerrar; confirma si hay abonos de gente sin cartas
- `frontend/src/lib/components/pedidos/InvitarAmigosModal.svelte` → igual que InviteFriendsModal adaptado para pedidos

### Servicios
- `frontend/src/lib/types/pedidos.ts` → interfaces TypeScript
- `frontend/src/lib/services/pedidos_api.ts` → escrituras de pedidos, con transacciones y lotes
- `frontend/src/lib/services/pedidos_firestore.ts` → suscripciones onSnapshot a Firestore

### Vista del detalle `/pedidos/[id]` según estado y rol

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

### Notificaciones de pedido en el perfil
- En `/profile/+page.svelte` la sección "Notificaciones de Pedidos" lee `notificaciones_pedido/{uid}/items` con onSnapshot
- Tipo "invitacion_pedido": mostrar botones "Unirse" y "Rechazar"
- Tipo "cobro": mostrar desglose (cartas + envío + total)
- Tipo "llegada": mostrar aviso de que el pedido llegó

### Sidebar
- Ítem de navegación "Pedidos" con ícono de caja/paquete apuntando a `/pedidos`
- Las notificaciones de pedido no leídas suman al badge del perfil

### Patrones
- Frontend lee Firestore con `onSnapshot` para datos en tiempo real
- Las escrituras van todas por `pedidosApi`
- Svelte Runes: `$state`, `$derived`, `$effect` — NO usar stores de Svelte 4
- No usar `<form>` en componentes Svelte, usar `onclick` handlers
- DaisyUI 5 para componentes, misma paleta de colores del tema TCG oscuro existente
- Desuscribirse siempre de onSnapshot en onDestroy
- El perfil de usuario **no guarda** el `photoURL` de Google por defecto — el avatar se configura manualmente
