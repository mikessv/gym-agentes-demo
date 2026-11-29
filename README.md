# Gimnasio Demo: dos sitios cuyos asistentes se hablan

Demo para el Open Agentic Web Challenge. Todos los datos son inventados. El diseño visual es provisional.

| Sitio | Dirección | Asistentes | Qué hace |
|---|---|---|---|
| App del socio (`socio/`) | http://localhost:8101 | Concierge + Coach | Rutina y comida editables, medidas privadas con cálculo orientativo, clases del gym, reloj de la demo y avisos |
| Gimnasio (`gym/`) | http://127.0.0.1:8102 | Gym + Retención | Clases de 7 días con cupo, apartar y cancelar con confirmación, bandeja de recepción |

## Cómo abrirlo

1. Abre Ollama (con `llama3.2:3b` ya descargado).
2. Doble clic en `abrir-demo.bat`. Abre los dos servidores y las dos páginas.
3. Deja **las dos pestañas en el mismo navegador**: así se ve que lo que pasa en una cambia la otra.

Requiere Node.js 22 o posterior. No hay dependencias que instalar. Todo el recorrido principal funciona con botones aunque Ollama esté cerrado; solo el chat necesita el modelo.

## Cómo probar cada cosa

### 1. Apartar una clase desde la app del socio
1. Socio → «Clases del gimnasio» → elige el día → **Consultar al gimnasio**. Sale «Dato del gimnasio a las hh:mm».
2. Pulsa **Apartar** en una clase. Se abre una **ventana del propio gimnasio** (127.0.0.1:8102) con la clase, el día y los lugares.
3. **Cancelar** → la app dice «No se apartó». **Apartar mi lugar** → la app muestra folio y lugares que quedan; la lista se vuelve a leer y la clase sale «Apartada».
4. En la pestaña del gimnasio, sin recargar, la clase aparece «Apartada» y con un lugar menos.
5. Con el chat: `Apártame un lugar en la clase de Yoga de mañana` → tarjeta de permiso → **Permitir** → en el chat sale «Gimnasio Demo abrirá su propia ventana» → **Abrir** → confirmar en la ventana. El folio queda en «Mis clases apartadas».

Si el navegador bloquea ventanas emergentes, la app lo dice: hay que permitirlas para localhost:8101.

### 1b. Cancelar una clase apartada
- Socio → «Mis clases apartadas» → **Cancelar** → ventana del gimnasio «¿Cancelar este apartado?» → **Sí, cancelar mi lugar**. La clase sale de la lista y el lugar vuelve a contarse en los dos sitios. **Cancelar** en esa ventana no cambia nada.
- Gimnasio: en una clase apartada, **Cancelar apartado** (con su diálogo).
- Con el chat (socio o gimnasio): `Cancela mi clase de Yoga de mañana`. Solo busca entre las clases apartadas: si hay dos que coinciden, o ninguna, no cancela nada y dice por qué. También acepta el folio (`GD-…`).

### 1c. Panel del dueño (límites de autonomía)
Gimnasio → «Panel del dueño». Un nivel por acción del asistente: **Apartar un lugar**, **Cancelar un apartado**, **Dejar un caso en recepción**, **Leer la bandeja de recepción**. Se guarda en el almacenamiento del gimnasio y vale para su chat y para la ventana que abre la app del socio.
- **Verde**: el asistente lo hace solo. Desde la app del socio la ventana del gimnasio se sigue abriendo (el navegador exige el clic en «Abrir»), pero no pide «Confirmar». **Cancelar es irreversible: siempre lo confirma la persona.**
- **Amarillo** (por defecto, salvo leer la bandeja): pide confirmación.
- **Rojo**: el asistente se niega y dice por qué; no cambia nada. Los botones de una persona siguen funcionando (en la ventana del gimnasio confirma ella).
- Cómo se distingue a la persona del asistente: los botones de la app del socio mandan un id de pedido que empieza con `socio-`; el runtime pone uno al azar y el modelo solo elige los argumentos. Pruebas: `gym/tests/autonomia.test.mjs`.
- Consultar las clases no está en el panel: es la misma información pública de la página.
- Prueba con el modelo real: `GYM_AUTONOMIA='{"apartar_clase":"rojo"}' py -3 herramientas/conversa_real.py "Apártame un lugar en la clase de yoga de mañana"`.

### 2. Retención con «Avanzar un día»
Sección «Reloj de la demo y avisos» del socio. El reloj solo cuenta días sin venir; las clases usan la fecha real.
1. **Avanzar un día** dos veces → día 2: «Te extrañamos».
2. Una vez más → día 3: segundo aviso con **Ver la clase propuesta** (la lee del gimnasio) y **Apartar**.
3. Dos veces más → día 5: **llamada entrante** desde +52 000 000 0000 (número ficticio). **Contestar** → la IA dice al inicio que es una IA, con opciones (proponme clase, ya no quiero avisos, colgar).
4. **No contestar** (o dejarla sonar y avanzar otro día) → se abre la ventana del gimnasio para dejar el caso en recepción → en la pestaña del gym aparece en «Recepción» (REC-n, días sin venir, motivo). Solo una persona lo marca como atendido.
5. **Fui al gimnasio hoy** o apartar una clase → la escalera vuelve a cero.
6. Límites: cambia la **Hora del teléfono** a 23:00 en el día 2 → «retenido por el horario de silencio»; vuelve a 10:00 y llega. Máximo 1 aviso para volver por día. Si apagas «Avisos para volver», no llegan ni hay llamada ni recepción. «¿Ya comiste?» (14:00) y «Tu día de hoy» (7:00) solo llegan si los enciendes.
7. **Reiniciar demo** borra lo del socio en este navegador (no la bandeja ni los apartados del gimnasio).

### 3. Rutina, comida y cálculo
- Rutina de hoy y comida: editar y **Guardar**, **Agregar**, **Quitar** (pide confirmación; «No» no cambia nada).
- Con el chat: `Cambia mi cena por pescado con verduras`, `Agrega 3 × 12 de sentadilla búlgara a mi rutina de hoy`, `Quita el desayuno` (sale el mismo diálogo de confirmación).
- «Mis medidas» → **Calcular (orientativo)**: grasa (fórmula de la Marina de EE. UU.), energía (Mifflin-St Jeor) y macros, con el aviso «No es consejo médico». Coach puede pedir el cálculo, pero el modelo solo recibe «ya se muestra en la página»: las cifras no le llegan.

### 4. Agentes y bitácora
- Socio: **Concierge** (contesta, pregunta al gimnasio) y **Coach** (cambia rutina y comida, pide el cálculo).
- Gimnasio: **Gym** (clases y apartar) y **Retención** (lee la bandeja para el personal de recepción; no llama ni cierra casos).
- «Qué hicieron los asistentes» (socio) muestra cada paso entre sitios: permiso, red cargada, lecturas y la ventana del gimnasio, también cuando se usan los botones.

### 5. Modelo y llave propia (para el jurado)
Debajo del chat, **⚙ AI model settings** (panel del runtime, en inglés). Por defecto usa el modelo local de esta PC. Ahí se puede pegar una llave propia o «Connect with OpenRouter». La llave se queda en ese navegador; el servidor de la demo solo permite al navegador conectarse a openrouter.ai y api.otari.ai.

## Cómo funciona entre sitios (sin servidor de datos)

- **Lectura de clases** (`gym/bridge/bridge-actions.js`, `ver_clases`): abierta a cualquier sitio (`callerOrigins: ["*"]`, decisión del dueño). Devuelve solo lo que muestra la página pública: id, día, hora, clase, minutos, cupo y lugares libres. Corre en un marco oculto del gimnasio.
- **Escrituras** (`apartar_clase`, `cancelar_clase`, `avisar_recepcion`): solo para `http://localhost:8101`. Se confirman en una **ventana del gimnasio** (`gym/bridge/ventana.js`, `confirmsInWindow`), que usa el mismo almacenamiento que la página del gym. Por eso la pestaña del gimnasio se actualiza sola.
- **Espejo** (`gym/bridge/espejo.html`): el marco oculto del gimnasio tiene su propio almacenamiento (partición por sitio). Después de que la persona permite o pulsa un botón, la app carga el espejo; la ventana del gimnasio le manda la lista de apartados y solo acepta mensajes de su propio origen. Así la lectura ve lo mismo que la página.
- Los botones del socio usan `socio/puente-gym.js`, que habla el mismo protocolo que el runtime (`nsdeploy-actions-v1`), sin modelo.

## Privacidad

- Peso, grasa y medidas no tienen acción de lectura. Ninguna acción devuelve esas cifras (prueba en `socio/tests/socio.test.mjs`).
- Antes de preguntar al gimnasio, `socio/privacidad.js` detiene preguntas que mencionen peso, grasa, comida o las cifras guardadas. No hay «permitir siempre».
- A recepción solo viajan los días sin venir y el motivo. La ventana del gimnasio lo dice.
- Límite del filtro: compara palabras y cifras; no reconoce, por ejemplo, un peso escrito con letras.

## Pruebas

```shell
node --test "gym/tests/*.test.mjs" "socio/tests/*.test.mjs" "herramientas/tests/*.test.mjs"
```

Con los dos servidores abiertos (Playwright de Python):

```shell
py -3 herramientas/revisar_navegador.py guion   # sin IA: permisos, privacidad, apartar con botones y con chat, retención, recepción, confirmaciones
py -3 herramientas/revisar_navegador.py real    # con llama3.2:3b
```

Comprobar qué ve cualquier sitio que llame al gimnasio:

```shell
node <agentify-website>/scripts/check_partner.mjs http://127.0.0.1:8102/gym_demo
```

## Reconstruir las redes de agentes

```shell
node <agentify-website>/scripts/build_network.mjs socio/socio_concierge.hocon --manifest socio/agent-manifest.json
node <agentify-website>/scripts/build_network.mjs gym/gym_demo.hocon --manifest gym/agent-manifest.json
```

El aviso «No "cruse" block» es intencional: el modelo local recibe menos texto.

## Límites conocidos

- El runtime solo consulta a otro sitio en los primeros 90 s de cada pregunta (incluye pulsar «Permitir»).
- `llama3.2:3b` es pequeño: a veces no delega bien o contesta de más. El recorrido principal se puede hacer con botones.
- Lo que se aparta en la página del gimnasio llega a la lectura del socio la siguiente vez que se abre una ventana del gimnasio desde la app.
- El reloj de la demo vive en la app del socio (simula el teléfono). En un sistema real, la asistencia y la escalera las llevaría el servidor del gimnasio.
- Los textos del panel de modelo y de la ventana de apartar del runtime están en inglés (no se edita `runtime/`).

## Decisiones pendientes del dueño

- ¿Puede el modelo ver las cifras del cálculo orientativo? Hoy no: solo se muestran en pantalla.
- Si el socio apaga los avisos, ¿recepción debe enterarse igual? Hoy no se le avisa.
- ¿Quién paga el modelo al publicar? Y cambiar las direcciones locales por https antes de publicar, con aviso de privacidad.
- Panel del dueño: hoy cualquiera que abra la página del gimnasio puede cambiarlo (no hay inicio de sesión). ¿Quién debe poder cambiarlo y con qué acceso?
- ¿Los niveles por defecto (amarillo para escribir, verde para leer la bandeja) son los que quiere el dueño? ¿«Dejar un caso en recepción» debe contar como irreversible?

## Origen

`*/runtime/` es una copia sin cambios del runtime de la guía `agentify-website` de [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache 2.0, ver `runtime/LICENSE.txt`), igual que `tests/scripted_model.mjs`.
