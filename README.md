# TCG Tournament

App para organizar torneos suizos de Yu-Gi-Oh. Es una página estática (SvelteKit) que usa Firebase para entrar con Google y guardar los datos. **No tiene servidor** y funciona en el plan gratuito de Firebase (Spark).

**En Windows, todos los comandos de esta página van en Git Bash** (viene con Git: clic derecho en la carpeta del repo → «Open Git Bash here»; en Windows 11 está en «Mostrar más opciones»). En PowerShell o CMD varios no funcionan.

## Probar en la PC

Hace falta Node 22.18 o más nuevo y Java 25 o más nuevo (lo pide el emulador de Firestore).

```sh
npm install
npm --prefix frontend install
npm run emuladores                    # en una terminal: base de datos y cuentas de mentira
npm --prefix frontend run dev:local   # en otra: la app conectada a los emuladores
```

Nada de esto toca los datos reales: los emuladores usan el proyecto inventado `demo-tcg`.

`npm --prefix frontend run dev` usa los datos de `frontend/.env`. Si ahí está el proyecto real, **los cambios son reales**.

## Pruebas

```sh
npm --prefix frontend run check   # tipos
npm --prefix frontend test        # tabla suiza, ligas, emparejamientos, recorrido, nombres, toques, fotos, reloj, quién cargó y textos
npm run test:emulador             # permisos, recorridos completos y migración, con el emulador
```

## Publicar

```sh
npx firebase login
./deploy.sh
```

Publica índices, reglas y hosting. La primera vez seguí la sección que viene.

## Pasar producción al plan gratuito

**La primera publicación se hace recién con el PR que saca los pedidos grupales ya mezclado en `main`**, y desde `main` al día. Antes de eso no hay que publicar nada.

Estos pasos los hace el dueño, una sola vez y en este orden. Lo mejor es hacerlo **sin torneos en curso** y avisando que la app no se va a poder usar durante un rato. Los comandos van en Git Bash, desde la raíz del repo y siempre en la misma ventana. Los que empiezan con `gcloud` piden tener instalado Google Cloud CLI; si no, se pueden hacer desde la consola de Google Cloud.

1. **Preparar.** `npm ci`, `npm --prefix frontend ci`, `npx firebase login`, y tener `frontend/.env.production` completo. Comprobá que las pruebas pasen.
2. **Copia de seguridad (recomendada).** Las exportaciones de Firestore solo se pueden hacer mientras el proyecto siga en Blaze:
   `gcloud firestore export gs://NOMBRE_DEL_BUCKET --project tcg-tournament-51eba`. El bucket puede costar centavos mientras exista.
3. **Publicar los índices** y esperar a que figuren como habilitados en la consola (Firestore → Índices). Si pregunta si borrar índices que no están en el archivo, respondé que no:
   `npx firebase deploy --project tcg-tournament-51eba --only firestore:indexes`
4. **Frenar el servidor viejo** sin borrarlo todavía, así nadie escribe con la forma anterior:
   `gcloud run services update tcg-backend --region southamerica-east1 --ingress internal --project tcg-tournament-51eba`
5. **Simular la migración.** En la consola de Firebase → Configuración del proyecto → Cuentas de servicio, generá una clave y guardala **fuera del repo**, en tu carpeta de usuario y con el nombre `clave.json` (en Windows, `C:\Users\TU_USUARIO\clave.json`). Así el comando anda tal cual, porque `$HOME` es esa carpeta:
   ```sh
   export GOOGLE_APPLICATION_CREDENTIALS="$HOME/clave.json"
   npm run migrar -- --proyecto tcg-tournament-51eba
   ```
   No escribe nada: muestra qué cambiaría, qué puntajes se corrigen y cuántos emails están hoy a la vista. La cuenta no incluye los pedidos viejos, que quedan cerrados en el paso 7. Si avisa que un torneo «tiene rondas repetidas» y está **en curso**, es posible que no deje avanzar (pide resultados que no se ven): no es un problema para migrar, pero después de publicar conviene finalizarlo en lugar de seguirlo.
6. **Aplicar la migración**, si lo anterior está bien:
   `npm run migrar -- --proyecto tcg-tournament-51eba --aplicar`. Al final cuenta los emails que siguen a la vista: **tiene que decir que no queda ninguno**. Si termina con error, no sigas. Si un dato está mal, el error dice en qué documento y campo, sin mostrar emails: se corrige en la consola y se vuelve a correr. Se puede repetir sin problema.
   Lo que quedó de torneos ya eliminados se conserva sin emails; con `--aplicar --borrar-huerfanos` se borra.
7. **Publicar las reglas, nunca antes de migrar** (sin la migración, alguien podría ocupar el código de un torneo viejo), y esperar unos 10 minutos, que es lo que pueden tardar en llegar a todos lados. Desde ese momento nadie puede leer los pedidos viejos ni los emails que tienen:
   `npx firebase deploy --project tcg-tournament-51eba --only firestore:rules`
8. **Repetir la migración**, después de esperar esos 10 minutos y antes de publicar la app. Si alguien entró con la app vieja entre los pasos 6 y 7, su email quedó guardado y se puede leer; esto lo saca:
   `npm run migrar -- --proyecto tcg-tournament-51eba --aplicar`. Otra vez **tiene que decir que no queda ninguno**; si no, no sigas. Si cerraste la ventana, repetí antes el `export` del paso 5.
9. **Publicar la app:** `npm --prefix frontend run build` y después
   `npx firebase deploy --project tcg-tournament-51eba --only hosting`
10. **Comprobar** en la consola de Firebase → Authentication que Google sea el único ingreso habilitado, y **probar** con dos cuentas: crear un torneo, anotarse con el código, jugar una ronda, finalizarlo y borrarlo.
11. **Borrar lo pago,** cuando todo ande bien. Mirá antes qué hay en cada lugar:
    - Cloud Run: `gcloud run services delete tcg-backend --region southamerica-east1 --project tcg-tournament-51eba`
    - Las imágenes `gcr.io/tcg-tournament-51eba/tcg-backend`, en Artifact Registry o Container Registry.
    - El bucket `artifacts.tcg-tournament-51eba.appspot.com`, si existe y solo tiene esas imágenes.
    - El bucket de la copia de seguridad, después de bajarla si la querés conservar.
12. **Volver a Spark.** Consola de Firebase → Uso y facturación → Detalles y configuración → Modificar plan → Spark. En Google Cloud → Facturación, comprobá que el proyecto ya no tenga una cuenta asociada.
13. **Borrar la clave** de la migración y las que usaba el servidor viejo (Google Cloud → IAM → Cuentas de servicio → Claves).

**Si algo sale mal antes del paso 11:** en Firebase Hosting y en las reglas de Firestore se puede volver a la versión anterior desde el historial de la consola, y el servidor viejo se reactiva con el comando del paso 4 y `--ingress all`. Ojo: después de migrar, la app vieja no encuentra los códigos de invitación ni los emails; para volver del todo hace falta restaurar la copia del paso 2.

### Qué hace la migración

- Saca los emails de los perfiles y los jugadores, también de los restos de torneos ya eliminados. En los torneos que existen, los pasa a un lugar que solo ven el juez y esa persona.
- Guarda el UID en cada jugador para que «Mis torneos» funcione sin el email. En los torneos en inscripción, también une a quien se anotó dos veces.
- Pasa los códigos de torneos a una colección privada.
- Rehace la tabla de cada torneo desde las partidas. **Algunos puntajes viejos pueden cambiar**, porque se sumaban dos veces o quedaban en cero, y porque los **empates viejos pasan a ser doble derrota**: cada uno pierde el punto que tenía.
- Completa los perfiles sin nombre y vacía las fotos que no son un link `https`. Las fotos de otros sitios quedan guardadas pero no se muestran: se ve la inicial, y cada uno puede poner la de su cuenta de Google desde su perfil.
- No toca los pedidos grupales.

La app tolera datos sin migrar, pero hasta migrar los emails viejos siguen visibles para cualquiera que entre a la app.

### Opcional: borrar los datos de los pedidos grupales

La app tuvo pedidos grupales de cartas, y esa función se sacó. Sus datos **siguen guardados**, emails incluidos, pero las reglas no dejan que nadie los lea ni los cambie. Solo se ven desde la consola de Firebase. No molestan ni cuestan nada: se pueden dejar.

Si los querés borrar, hacelo aparte y después de que todo lo demás ande bien. **Es definitivo: no se puede deshacer.** Conviene tener la copia de seguridad del paso 2, que solo se puede hacer mientras el proyecto siga en Blaze.

```sh
npx firebase firestore:delete pedidos --recursive --project tcg-tournament-51eba
npx firebase firestore:delete notificaciones_pedido --recursive --project tcg-tournament-51eba
```

Cada comando pide confirmación antes de borrar: fijate que nombre la colección correcta. El plan gratuito deja borrar hasta 20.000 documentos por día. Si la copia de seguridad tiene emails que ya no querés guardar, borrala también.

## Cuánto gasta

El plan gratuito de Firestore da 50.000 lecturas y 20.000 escrituras por día. Estimación para un torneo de 32 jugadores y 5 rondas, con las 32 personas y el juez mirando en vivo:

| | Lecturas | Escrituras |
|---|---|---|
| Inscripción y primera carga de cada uno | ~3.500 | ~100 |
| 5 rondas: partidas, resultados y tabla | ~11.000 | ~400 |
| Total | **~15.000** | **~500** |

El reloj de la ronda es opcional. Cada toque del juez (arrancar, pausar, sumar minutos) son 34 lecturas y 1 escritura con 32 jugadores mirando: una por persona y una más para guardar. Arrancarlo una vez por ronda suma 34 lecturas por ronda, unas 170 en todo el torneo; con una pausa y minutos de más, 136 por ronda. Mientras corre no lee nada: cada celular hace la cuenta y le pregunta la hora a Hosting una vez por minuto, que no gasta cupo de Firestore. Que se cumpla el tiempo gasta una lectura por persona, para confirmar que el juez no lo haya cambiado: 33 por ronda, unas 165 por torneo, y una más por cada vez que alguien desbloquea el celular con el reloj en cero. Guardar las dobles derrotas cuesta lo mismo que cargarlas a mano.

Que carguen los jugadores casi no cambia la cuenta: cada resultado son unas 41 lecturas y 2 escrituras, contra 38 y 2 cuando lo carga el juez, porque las reglas miran las fichas de los dos. En todo el torneo son unas 250 lecturas más. Si en cada partida además se cambia o se confirma una vez, se suman unas 3.300 lecturas y 160 escrituras: **~18.600 y ~660** en total. Cambiar quién ganó con la ronda ya completa rehace la tabla: hasta 1.200 lecturas y 32 escrituras por vez; para eso se esperan 20 segundos sin otros cambios, así varios seguidos cuestan uno solo. Cada jugador puede cargar su partida 6 veces como mucho.

Una liga casi no gasta. Abrirla es **1 lectura**, más 1 por cada torneo sin terminar, tenga los torneos que tenga. Con la página abierta, 1 más cada vez que cambia uno de esos torneos (una ronda, un toque del reloj, el final). El inicio hace dos consultas, las que organizo y las que juego: 1 lectura por liga y 1 por cada consulta que no encuentra nada, así que a quien no está en ninguna le suma 2 por visita, o 1 si nunca jugó un torneo ajeno. Si vuelve antes de 30 segundos no lee nada. Los torneos terminados no se leen de nuevo. Crear un torneo adentro, empezarlo y finalizarlo son 3 escrituras y unas 3 lecturas de más: en una liga de 12 torneos de 32 jugadores, unas 36 y 36 en toda la temporada. Sumar uno que ya terminó son unas 36 lecturas y 2 escrituras. Cambiar los puntos, unir jugadores o sacar un torneo son 1 o 2 escrituras, y 1 lectura por cada persona que la esté mirando.

Cada vez que alguien recarga la página suma unas 80 lecturas. Entran unos 2 o 3 torneos así por día. Si se pasa el límite no se cobra nada: la app deja de responder hasta que el cupo se renueva, a la medianoche del Pacífico.

## Licencia de la letra

La app usa Familjen Grotesk, una letra libre (SIL Open Font License 1.1) guardada en `frontend/src/lib/assets/letra` junto con su licencia, `LICENCIA-OFL.txt`. Si se copia la letra a otro lado, la licencia va con ella.
