# TCG Tournament — Frontend

## Stack
- SvelteKit 2 + TypeScript
- Svelte 5 Runes (`$state`, `$derived`, `$derived.by`, `$effect`, `$props`, `$bindable`)
- Tailwind CSS 4 + DaisyUI 5 (temas propios `hub-claro` y `hub-oscuro`, en `app.css`)
- Íconos propios en `ui/Icono.svelte` y una sola letra, Familjen Grotesk, guardada en el repo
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
├── app.css                   # Los dos temas, la letra y las utilidades `pagina`, `campo`, `btn-suave`, `boton-icono` y `toque`
├── lib/
│   ├── assets/letra/         # La letra y su licencia (SIL OFL 1.1): van siempre juntas
│   ├── ancho.svelte.ts       # `escritorio`: si entran las partidas y la tabla lado a lado
│   ├── barra.svelte.ts       # `ponerEnBarra`: lo que cada página suma a la barra de arriba
│   ├── nombres.ts            # `acortar`: nombres largos en un renglón, sin confundir a dos personas
│   ├── toques.ts             # `Toques`: qué toques valen al cargar resultados
│   ├── limite.ts             # `AvisoError` y `conLimite`: dejar de esperar lo que sin señal no contesta
│   ├── avisos.svelte.ts      # avisar, avisarError, confirmar, copiar, compartir (en lugar de alert y confirm)
│   ├── textos.ts             # Cómo se dicen estados, puestos y porcentajes; links de invitación y la ronda para WhatsApp
│   ├── components/
│   │   ├── Barra.svelte                    # La única barra: la marca lleva al inicio y la foto, con los pendientes, al perfil
│   │   ├── ui/                             # Piezas sueltas: Dialogo, Avisos, Pestanas, Vacio, Cargando, Avatar, Icono, Marca, Nombre, Recorrido
│   │   ├── leagues/                        # TablaLiga, TorneosLiga, AjustesLiga, CrearLiga, SumarTorneo, ElegirPuntos, FilaLiga
│   │   └── tournaments/
│   │       ├── Cruce.svelte                 # «Tu partida»: contra quién, en qué mesa, y cargar cómo salió
│   │       ├── ListaPartidas.svelte         # Partidas de la ronda, para mirar
│   │       ├── CargadoPor.svelte            # Quién cargó un resultado, en letra chica
│   │       ├── MatchResultEditor.svelte     # Carga de resultados en dos toques: el juez, todas; el jugador, la suya (`propia`)
│   │       ├── StandingsTable.svelte        # Tabla, explicación de los desempates y CSV
│   │       ├── ParticipantManager.svelte    # Jugadores: agregar, sacar, retirar, volver a sumar
│   │       ├── CompartirTorneo.svelte       # Link, WhatsApp, código e invitar amigos
│   │       ├── AjustesTorneo.svelte         # Nombre, formato, volver atrás, finalizar, eliminar
│   │       ├── RelojBarra.svelte            # Cuánto falta, en la barra de arriba
│   │       ├── RelojDialogo.svelte          # Botones del reloj, solo para el juez
│   │       ├── AvisoTiempo.svelte           # Aviso de que terminó el tiempo y cómo quedan las partidas
│   │       ├── CreateTournamentModal.svelte, ElegirFormato.svelte, InviteFriendsModal.svelte
│   │       └── EncabezadoTorneo.svelte, FilaTorneo.svelte
│   ├── liga/tabla.ts         # Tabla de la liga y uniones de jugadores sin cuenta, funciones puras
│   ├── torneo/suizo.ts       # Tabla y emparejamientos, funciones puras
│   ├── torneo/parejas.ts     # Parejas de menor costo total (algoritmo de Edmonds)
│   ├── torneo/desempate.ts   # Explica por qué alguien quedó arriba de otro (no calcula nada)
│   ├── torneo/reloj.ts       # Cuánto falta y cómo queda el reloj después de cada botón
│   ├── torneo/recorrido.ts   # Qué rondas ganó y perdió cada uno, solo si es seguro, y si la tabla está al día
│   ├── torneo/carga.ts       # Quién cargó un resultado, si es del juez y si los jugadores no coinciden
│   ├── fotos.ts              # Qué fotos de perfil se aceptan y se muestran
│   ├── services/
│   │   ├── acciones.ts       # Base de las escrituras: errores en español, reintentos, códigos, usuario actual
│   │   ├── tournament_api.ts # Escrituras de torneos (tournamentApi)
│   │   ├── league.ts         # Ligas: lecturas, escrituras (leagueApi) y lo que cada torneo guarda en la suya
│   │   ├── hora.ts           # La hora del servidor, sin gastar lecturas
│   │   ├── friends.ts        # Amistades (friendshipApi)
│   │   ├── anotarse.ts       # Nombre con el que se anota cada uno
│   │   ├── auth-utils.ts     # logout helper
│   │   ├── export.ts         # CSV export (generateStandingsCSV, downloadCSV)
│   │   ├── firebase.ts       # Firebase init (auth, db)
│   │   ├── notifications.ts  # Firestore notifications (sendInvite, getNotifications...)
│   │   ├── roles.ts          # judge/viewer role derivation (getTournamentRole)
│   │   ├── tournament.ts     # Lecturas y suscripciones de torneos
│   │   └── user.ts           # User profile resolution + cache (ensureUserProfile, resolveUserProfiles...)
│   ├── stores/
│   │   ├── misTorneos.svelte.ts   # Lista de inicio, guardada mientras la app está abierta
│   │   ├── misLigas.svelte.ts     # Las ligas del inicio: las que organizo y las que tienen un torneo que juego
│   │   ├── torneoEnVivo.svelte.ts # Torneo, jugadores y partidas en vivo, para la vista del juez y la del jugador
│   │   ├── tablaAlDia.svelte.ts   # `mantenerTabla`: el celular del juez rehace la tabla si la ronda la cerró un jugador
│   │   ├── relojRonda.svelte.ts   # El reloj de un torneo abierto: cuenta, avisa sin señal
│   │   ├── auth.svelte.ts         # Auth state reactivo + initAuthObserver + waitForAuth
│   │   ├── notifications.svelte.ts # Badge counter de invitaciones (invitationCountStore, refreshInvitationCount)
│   │   └── users.svelte.ts        # User profile cache reactivo (userCache, setCachedProfile, getCachedProfile)
│   └── types/
│       └── firebase.ts       # TypeScript interfaces
└── routes/
    ├── +error.svelte         # Página no encontrada
    ├── +layout.svelte        # Pide sesión y guarda a dónde iba la persona (/login?volver=)
    ├── +layout.ts            # ssr = false (app CSR-only)
    ├── +page.svelte          # Inicio: invitaciones, mis torneos, anotarse con código y crear
    ├── login/+page.svelte    # Ingreso con Google
    ├── unirse/[codigo]/      # Link de invitación: un toque para anotarse
    ├── profile/+page.svelte  # Perfil, amigos, solicitudes, invitaciones y cerrar sesión
    ├── profile/[uid]/        # Perfil de otra persona (agregar amigo) o el historial propio
    ├── leagues/[id]/         # La liga: tabla, torneos y, para quien la organiza, ajustes
    └── tournaments/
        ├── manage/+page.ts             # Link viejo: lleva al inicio
        └── [id]/
            ├── +page.svelte            # Vista del jugador: su partida, la ronda y la tabla
            └── manage/
                ├── +page.svelte        # Vista del juez
                └── +page.ts            # Redirige si no es el juez
```

## Tipos clave
Están en `src/lib/types/firebase.ts`. El modelo de datos completo está en el `CLAUDE.md` de la raíz.

## Roles & Seguridad
- `judge`: Crea torneos, gestiona participantes (remove/drop/restore), registra resultados, avanza rondas, rollback, finaliza, elimina torneos.
- `viewer`: Consulta el torneo, pairings y standings en tiempo real. Si juega, carga el resultado de su partida.
- El rol se deriva del campo `createdBy` del torneo (`getTournamentRole(uid, tournament)`).
- **Acceso**: La ruta `/tournaments/[id]/manage` está protegida por `+page.ts` que valida `UID == createdBy`. Redirige a `/tournaments/[id]` si no es judge.
- **Auth guard global**: `+layout.svelte` manda a `/login?volver=…` si no hay sesión, y después de ingresar se vuelve ahí (solo a rutas propias: `destinoSeguro`).

## Flujo de Datos
- **Lectura**: `onSnapshot` directo para lo que cambia en vivo.
- **Escritura**: solo desde `tournament_api.ts`, `league.ts`, `friends.ts`, `notifications.ts` y `user.ts`. Los componentes no escriben en Firestore.
- Cada escritura va envuelta en `accion()`, que convierte los errores de Firebase en un mensaje en español. `AvisoError` es para mensajes pensados para mostrar.
- Si dos personas pueden chocar, usar `transaccion()`. Si un cambio toca más de un documento, va todo en el mismo lote.
- Lo que valida el código para avisar bien también lo tiene que validar `firestore.rules`.
- Las reglas permiten abrir hasta 20 documentos distintos por lote: tenerlo en cuenta al escribir muchos juntos.

## Tiempo real
- NO usar WebSockets.
- Usar Firestore `onSnapshot` para actualizaciones en vivo.
- Desuscribirse siempre en `onDestroy` para evitar memory leaks.
- Sin conexión, Firestore contesta con lo que haya en el celular: una lista vacía ahí no quiere decir que no haya nada. Las listas en vivo van por `escucharLista` y las de una vez por `leerLista`, que no la dan por buena. Mientras tanto se muestra la espera con `Demora`, que avisa que no hay señal.
- `subscribeToTournament` → documento del torneo
- `seguirTorneos` (`league.ts`) → los torneos sin terminar de una liga abierta: avisa si falta sumar alguno
- `subscribeToPlayers` → subcolección de jugadores
- `subscribeToMatches(tournamentId, roundDocId, cb)` → subcolección de matches (requiere `roundDocId` del documento Firestore, NO el número de ronda)
- Las páginas de un torneo usan `TorneoEnVivo`: `abrir()` en `onMount` y `cerrar()` en `onDestroy`
- `+layout.svelte` vuelve a crear la página cuando cambia la dirección: no hace falta reaccionar a que cambie `page.params`
- `followMatches(tournamentId, cb)` → sigue las partidas de una ronda por vez (`follow`) y corta la anterior; usarlo en lugar de `subscribeToMatches`, y llamar a `stop` al salir
- `findRound(tournamentId, roundNumber)` → resuelve el `roundDocId` a partir del número de ronda

## Servicios de escritura

### `tournamentApi`
| Método | Descripción |
|--------|-------------|
| `createTournament(name, format, leagueId?)` | Crea el torneo y su código, suelto o en una liga propia |
| `updateTournament(id, {name, format})` | Solo en la inscripción |
| `ensureInviteCode(t)` / `getInviteCodes()` | Código de un torneo / de todos los propios |
| `findByCode(code)` → `enroll(found, name)` | Buscar el torneo de un código y anotarse, sin leer dos veces |
| `joinByCode(code, name)` / `joinOwnTournament(id, name)` | Las dos cosas juntas / anotarse el juez |
| `addGuest(id, name)` | El juez suma a alguien sin cuenta |
| `setPlayerStatus(id, playerId, status)` | Dropear o restaurar |
| `removeParticipant(id, playerId)` | Solo en la inscripción |
| `advanceRound(id, fromRound, cierre?, vistas?)` | Crea la ronda siguiente a la que se ve en pantalla. Con `cierre`, guarda en el mismo paso las dobles derrotas por tiempo que confirmó el juez. Con `vistas`, las partidas en pantalla, no avanza si un jugador cambió alguna en el medio |
| `submitMatchResult(id, roundId, matchId, outcome, s1, s2, visto?)` | Carga o corrige un resultado; con `visto`, no pisa el de otro dispositivo. Queda firme como del juez |
| `submitMyResult(id, roundId, matchId, lugar, outcome, s1, s2, visto)` | Un jugador carga o cambia su partida. No toca la tabla |
| `refreshStandings(id)` | El juez rehace la tabla después de lo que cargaron los jugadores |
| `setClock(id, roundId, orden, ahora)` | Arranca, pausa, sigue, suma minutos o saca el reloj de la ronda |
| `rollbackRound(id, fromRound)` | Borra la ronda actual |
| `completeTournament(id, cierre?, vistas?)` / `deleteTournament(id)` | Finalizar, también con las dobles derrotas por tiempo / borrar con todo lo de adentro |

### `leagueApi`
| Método | Descripción |
|--------|-------------|
| `createLeague`, `updateLeague`, `deleteLeague` | Crear; nombre y puntos; borrar una sin torneos |
| `addTournament` / `removeTournament` | Sumar o sacar un torneo propio que ya existe, sin tocar sus resultados |
| `syncTournament` | Poner al día uno que empezó o finalizó una app anterior |
| `setLinks(id, cambiar)` | Decir quién es cada jugador sin cuenta |
| `closeLeague` / `reopenLeague` | Terminar y reabrir |

`tournament_api.ts` llama a `leerLigaDe`, `guardarEnLiga` y `sacarDeLiga` adentro de sus transacciones. `guardarEnLiga` reemplaza lo que había: repetirlo no suma dos veces.

### `friendshipApi`
`addFriend`, `getFriends`, `getPendingRequests`, `getOutgoingRequests`, `cancelRequest`, `updateStatus`.

## Diseño
- **Idea:** compacto, blanco y con un solo violeta (`primary`), que se usa para la acción principal, para lo propio y para las rondas ganadas. La jerarquía sale del tamaño, el peso y el espacio. Sin cajas de más, sin etiquetas arriba de los títulos, sin adornos. Sin logos, cartas ni letras de Konami.
- **El recorrido** (`ui/Recorrido.svelte`) es el rasgo propio: una marca por ronda, que sube si la ganó y baja si la perdió. Sale de los datos que ya tiene cada jugador. Si no es seguro qué ronda perdió, muestra ganadas y perdidas (`2–1`): **nunca una marca que pueda estar mal**.
- En la tabla las líneas van solo donde cambian los puntos.
- Con 8 jugadores todo entra sin scroll en un celular de 390 × 844: antes de sumar un renglón, ver si va en uno que ya está.
- Los colores salen siempre del tema. Además de los de DaisyUI están `text-tenue` (texto secundario, contraste AA), `border-contorno`, `text-marca` y los fondos `bg-suave` y `bg-suave-2`. Nada de `opacity-*` para apagar texto.
- Claro y oscuro siguen el modo del dispositivo: todo cambio se mira en los dos.
- Lo que se toca mide 44 px. Si tiene que verse más chico, `btn-sm` va con `toque`, que estira la zona táctil. En un renglón con un solo botón, el botón cubre todo el renglón.
- Una acción que no se puede deshacer pide `confirmar()`; si se puede, se hace y se ofrece «Deshacer» en el aviso.
- El número de mesa sale del orden en que Firestore devuelve las partidas (`enMesas`): es igual en todos los celulares y no se guarda.

## Barra (`Barra.svelte`)
- Es la única navegación: 48 px arriba, sin menú. Cerrar sesión está en el perfil.
- Una página suma su título o sus acciones con `ponerEnBarra({ titulo, acciones })`, así no gasta otro renglón. En un torneo van ahí volver y el nombre (`EncabezadoTorneo.svelte`).
- Se monta una vez por cuenta: pone el contador en cero y llama a `refreshInvitationCount()`
- Lo que se leyó para el contador lo muestran también el inicio (`invitationCountStore.invites`) y el perfil (`recentInvitations()`), sin volver a leer

## Sistema de Notificaciones
- Las reglas solo dejan invitar a amigos, a nombre propio y a un torneo que uno organiza
- `notificationService.sendInvite(...)` usa un id fijo por torneo y persona: no hay invitaciones repetidas
- Expiración automática a los 7 días (`expiresAt`)
- Al aceptar o rechazar se borran en el momento, y la tarjeta y el contador se actualizan sin volver a leer. Si falla el ingreso al torneo, la invitación queda. Las solicitudes de amistad funcionan igual
- El store `invitationCountStore` en `notifications.svelte.ts` suma invites no leídas + pending friend requests para el badge

## Resultados
- El juez toca a quien ganó (o «Doble derrota») y después el marcador, que ya guarda. A un duelo alcanza con el primer toque. Solo se ofrecen marcadores válidos. Para corregir se toca el resultado o su lápiz, y siempre se elige también el marcador, aun a un duelo.
- Un toque doble o rápido nunca cambia lo cargado: todo botón de una mesa pasa por `Toques.vale()`, que pide 350 ms de quietud. La única excepción es el marcador de una partida **sin** resultado: vale de corrido si el dedo se movió desde el nombre. El toque que no vale marca la mesa un momento. Si el resultado cambia desde otro dispositivo, la corrección abierta se cierra, y `submitMatchResult` recibe la partida como se veía para no pisar lo que cargó el otro.
- Los nombres no se cortan con puntos suspensivos: dos personas parecidas tienen que poder distinguirse. Una doble derrota lo dice con palabras, porque un «1–1» solo parece un empate.
- No hay empates. La doble derrota se guarda como partida completa con `winnerId = ""`; así se leen también los empates viejos (`outcomeOf`).
- El jugador carga con los mismos toques y las mismas protecciones, arriba, en `Cruce.svelte`, y ve sus duelos primero. Va por una transacción: sin señal avisa y no queda nada en cola.
- Debajo de cada resultado dice quién lo cargó: «cargó» en el nombre, «juez» o «ambos» en el marcador. «No coinciden» le da al juez un botón por cada versión, con quién ganó y sus duelos primero. Los de antes y los que cerró el tiempo no dicen nada.
- Un marcador se escribe siempre con `marcador()`, que no deja que se parta en dos renglones.
- `vivo.tablaAlDia` en `false` es que a la tabla le faltan resultados de la ronda: lo dice al pie y no se dibujan los recorridos.
- `isValidResult()` lo valida en la app y `resultadoValido` en las reglas.

## Reloj de la ronda
- Lo que se guarda está en el `CLAUDE.md` de la raíz. Leerlo siempre con `relojDe(torneo)`, que descarta el de otra ronda.
- `RelojRonda` se crea al armar la página, como `TorneoEnVivo`. Si el torneo no usa el reloj, no cuenta ni pide nada.
- **No usar `Date.now()` para saber cuánto falta:** puede estar mal. `horaServidor` toma la hora del encabezado `Date` de Hosting, la confirma cada minuto y la vuelve a pedir al despertar el celular o si le cambian la hora. Una respuesta que quedó en camino con el celular dormido se descarta y se pide otra. Dos celulares difieren como mucho en un segundo, más lo que tarde la red.
- Sin señal el número sigue, pero dice «sin señal», y no se anuncia el final: el juez pudo cambiarlo. Si hay wifi sin internet tarda más en notarse: hasta 68 segundos, los 60 entre una consulta de la hora y otra más los 8 que se espera la respuesta. En ese rato el celular no se entera de una pausa.
- **El cero se confirma antes de mostrarse:** `RelojRonda` le pregunta al servidor la hora y el reloj (`leerReloj`, una lectura) y recién si es el mismo que se ve da `terminado`. Dormirse o quedarse sin señal borra esa confirmación. Hace falta porque Firestore puede tardar medio minuto en notar que la conexión se cortó mientras el celular dormía, y el juez pudo haber sumado tiempo. Mientras no se confirma, a los 3 segundos dice «sin señal».
- `RelojRonda.terminado` es lo único que mira la pantalla para mostrar «Doble derrota por tiempo»: las partidas no se modifican en memoria, así que la tabla y el recorrido siguen saliendo de lo guardado.
- Para guardar por tiempo se vuelve a preguntar la hora (`ahoraSeguro`), y las reglas lo comprueban con la del servidor.
- Las órdenes van en una transacción: sin señal fallan y avisan. Con una escritura común quedarían en cola y el reloj cambiaría solo más tarde.

## Notas de implementación importantes
- La app es **CSR-only** (`ssr = false` en `+layout.ts`) — todo depende de Firebase Auth cliente
- `waitForAuth()` en los `load()` functions garantiza que el estado de auth esté listo antes de verificar roles
- `ensureUserProfile()` se llama automáticamente en el auth observer al primer login, creando el documento en `/users/{uid}` sin sobreescribir datos existentes
- `resolveUserProfiles(uids)` usa caché en memoria (`userCache`) para evitar N+1 queries a Firestore
- `+error.svelte` muestra las rutas que no existen, también los links viejos de funciones que se sacaron

## Patrones
- No usar stores de Svelte 4 ni `<form>`: runes y handlers `onclick`
- DaisyUI 5 para componentes, con la misma paleta del tema
- El perfil **no guarda** la foto de Google por defecto: cada uno la elige desde su perfil
