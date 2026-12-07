# Gimnasio Demo: dos sitios cuyos asistentes se hablan

Demo para el Open Agentic Web Challenge. Todos los datos son inventados. El diseño visual es provisional.

| Sitio | Dirección | Asistentes | Qué hace |
|---|---|---|---|
| App del socio (`socio/`) | http://localhost:8101 | Concierge + Coach | Rutina y comida editables, medidas privadas con cálculo orientativo, clases del gym, reloj de la demo y avisos |
| Gimnasio (`gym/`) | http://127.0.0.1:8102 | Gym + Retención (+ Vigía, Decisor y Redactor) | Clases de 7 días con cupo, apartar y cancelar con confirmación, bandeja de recepción, lista de riesgo de abandono de la semana |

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
Gimnasio → «Panel del dueño». Un nivel por acción del asistente: **Apartar un lugar**, **Cancelar un apartado**, **Dejar un caso en recepción**, **Leer la bandeja de recepción**, **Enviar aviso de riesgo** (ver «Lista de riesgo con agentes»). Se guarda en el almacenamiento del gimnasio y vale para su chat y para la ventana que abre la app del socio.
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

## Lista de riesgo con agentes

Cada semana, tres asistentes del gimnasio preparan la lista de socios que podrían abandonar y **una persona de recepción decide**. Todos los socios son inventados (12, con fechas relativas a hoy y siempre iguales).

```
 Gimnasio (127.0.0.1:8102)                                         App del socio (localhost:8101)
 ┌──────────────────────────────────────────────────────┐
 │ VIGÍA  ── herramienta determinista (sin IA) ──┐      │
 │  riesgo 0-100 por socio, tope 15              │ JSON │
 │                                               ▼      │
 │ DECISOR ── llamar / escribir / esperar        │      │   «preferencias_contacto» (solo lectura,
 │  (1 línea de razón por socio) ────────────────┼──────┼──▶ sin datos del socio en la pregunta)
 │      ▲  solo 3 campos: avisos_activos,        │      │   permiso explícito de la persona
 │      └─ canal_preferido, horario_silencio ◀───┼──────┼── ◀ responde SOLO esos 3 campos
 │                                               ▼      │
 │ REDACTOR ── mensaje amable ─▶ filtro fijo ─▶ plantilla si no pasa
 │                                               ▼      │
 │ RECEPCIÓN (persona): tabla, edita, «Aprobar y enviar» / «Descartar» (con Deshacer)
 │                                               ▼      │
 │ bandeja de salida ── «Revisar avisos del gimnasio» ───────▶ aviso en la app del socio
 └──────────────────────────────────────────────────────┘
 Todo traspaso queda en la «Bitácora de conversación entre agentes» de la pantalla.
```

**Los agentes** viven en `gym/gym_demo.hocon` (Vigía, Decisor y Redactor cuelgan de Retención). La IA reparte el trabajo y escribe el borrador del mensaje; **los números y las reglas no los toca**: el riesgo, la decisión y el filtro son código (`gym/riesgo.js`, `gym/lista-riesgo.js`) y se prueban sin modelo.

**Riesgo (Vigía).** Compara las visitas de las últimas 2 semanas con el patrón de **ese mismo socio** en las semanas 3 a 8; suma señales de pago (vence pronto +10, pagó tarde +10, cobro fallido +20) y la «cancelación silenciosa» (sigue pagando bien y casi no viene, +15). Niveles: alto ≥ 80, medio ≥ 45, bajo ≥ 20; máximo 15 en la lista (con empates gana quien lleva más días sin venir, luego el id). Un socio nuevo (menos de 42 días) no tiene patrón propio y nunca pasa de 40; una membresía en pausa no entra.

**Decisor.** Llamar, escribir o esperar según el riesgo y el canal preferido del socio. Respeta: máximo 1 contacto por semana por socio, el horario de silencio del socio, el horario de llamadas del gimnasio (9:00 a 21:00) y, si el socio apagó sus avisos, no le escribe ni le llama y lo dice. Sin permiso o sin respuesta del sitio del socio no contacta a ciegas.

**Redactor.** Un mensaje amable, sin presión, sin descuentos, sin enlaces. Pasa por un filtro fijo (máx. 280 caracteres; sin enlaces; sin cifras que no estén en los hechos, o sea los días sin venir; sin consejos médicos; sin urgencia). Si no pasa, se usa la plantilla del gimnasio. Lo que edita una persona pasa por el mismo filtro.

### Cómo probarlo, paso a paso

1. Abre los dos sitios con `abrir-demo.bat` (el gimnasio debe abrirse con `--aliado http://localhost:8101` para poder hablar con el sitio del socio; el `.bat` ya lo hace). Deja las dos pestañas en el mismo navegador y permite ventanas emergentes.
2. Gimnasio → «Lista de riesgo de la semana» → **Generar la lista de esta semana**. Sale una tarjeta: «¿Dejar que el Decisor consulte al sitio del socio?».
   - **No consultar**: se genera la lista, pero el Decisor no contacta a nadie que use la app (no consulta a ciegas).
   - **Sí, consultar**: se abre unos segundos una ventana de la app del socio y el Decisor recibe solo tres campos.
3. Mira la tabla (riesgo, razones, decisión, mensaje) y la **Bitácora de conversación entre agentes**: Vigía → Decisor → sitio del socio → Decisor → Redactor, con los campos que viajaron en cada paso.
4. Edita un mensaje (si metes un descuento o un enlace, no se guarda). **Descartar** → **Deshacer**.
5. **Aprobar y enviar** (diálogo del gimnasio: «Sí, enviar»). El aviso queda en la bandeja de salida.
6. App del socio → «Avisos recibidos» → **Revisar avisos del gimnasio**: trae solo el texto aprobado.
7. Apaga «Avisos para volver» en la app del socio, genera la lista de nuevo (con permiso): el Decisor espera y lo dice. Con «Si me buscan, prefiero: una llamada» decide llamar.
8. Panel del dueño → **Enviar aviso de riesgo**: amarillo (por defecto) hace que el Redactor del chat pida confirmación; verde lo deja redactar solo; rojo hace que el asistente se niegue. En cualquier nivel, **enviar siempre lo hace una persona** con el botón: el asistente no tiene ninguna acción que envíe.
9. Con el chat del gimnasio: `Prepara la lista de riesgo de abandono de esta semana` (el modelo local es pequeño: el recorrido con botones es el confiable).

### Qué datos viajan

| De → a | Qué | Qué NO |
|---|---|---|
| Gimnasio → app del socio | Nada: la pregunta `preferencias_contacto` no lleva argumentos | Ningún dato del socio |
| App del socio → gimnasio | `avisos_activos`, `canal_preferido` (`aviso` o `llamada`), `horario_silencio` | Peso, grasa, medidas, comida, rutina, avisos recibidos |
| Gimnasio → app del socio (por el puente) | id y texto del aviso aprobado | Riesgo, razones, decisión, notas internas |
| Vigía → Decisor | id, nombre, riesgo, nivel, razones, días sin venir | Cualquier otro campo (si llega uno, se rechaza) |

Pruebas que lo garantizan: `socio/tests/contacto.test.mjs` (la acción devuelve exactamente tres campos aunque el almacén tenga de más) y `gym/tests/riesgo.test.mjs`.

### Dirección gimnasio → socio: cómo se hizo

Sí fue viable sin tocar `runtime/`: el sitio del socio comparte una sola acción de solo lectura (`socio/bridge/bridge-actions.js`, `callerOrigins: ["http://127.0.0.1:8102"]`) y el gimnasio la llama con `gym/puente-socio.js`, que habla el mismo protocolo que el runtime. Igual que con el espejo del gimnasio, el marco oculto de otro sitio tiene almacenamiento aparte: por eso, **después de que la persona permite**, una ventana corta de la app del socio (`socio/bridge/sync.html`) le copia solo esos tres campos (válidos por 2 minutos). Para que el gimnasio pueda enmarcar al socio, el servidor del gimnasio se abre con `--aliado http://localhost:8101`.

### Límites conocidos de esta función

- Solo hay una app de socio en la demo: el socio «S-01» es quien la usa; los demás socios no tienen app vinculada, así que solo se les puede llamar (y recepción hace la llamada; la demo no llama).
- «Enviar» deja el aviso en una bandeja de salida que la app del socio recoge cuando la persona pulsa «Revisar avisos del gimnasio» (no hay servidor que empuje avisos). El aviso respeta los avisos apagados y el horario de silencio del socio al recogerlo.
- El Decisor y el Redactor del chat dependen de que llama3.2:3b pase bien el JSON; si no lo hace, el Decisor usa la última lista del Vigía guardada. El recorrido con botones no usa IA. Esta función no se probó con el modelo real: las pruebas automáticas usan modelo de guion.
- El filtro del Redactor compara palabras y cifras; no entiende el sentido (por ejemplo, un número escrito con letras pasa).
- Contactos y bandeja de salida viven en el almacenamiento del navegador del gimnasio; el panel del dueño no tiene inicio de sesión (igual que el resto).
- La consulta al sitio del socio abre una ventana emergente: depende de que el navegador la permita.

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
py -3 herramientas/revisar_navegador.py guion   # sin IA: permisos, privacidad, apartar con botones y con chat, retención, recepción, confirmaciones, lista de riesgo
py -3 herramientas/revisar_navegador.py riesgo  # solo la lista de riesgo (el gimnasio debe abrirse con --aliado http://localhost:8101)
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

## Licencia

Código propio bajo licencia MIT (ver `LICENSE`). El runtime copiado en `*/runtime/` conserva su licencia Apache 2.0.
