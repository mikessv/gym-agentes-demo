# Gimnasio Demo: dos sitios cuyos asistentes se hablan

Primera vuelta para el Open Agentic Web Challenge. Todos los datos son inventados.

| Sitio | Dirección | Asistente | Qué hace |
|---|---|---|---|
| App del socio (`socio/`) | http://localhost:8101 | Concierge | Rutina de hoy, comida editable, medidas privadas |
| Gimnasio (`gym/`) | http://127.0.0.1:8102 | Gym | Clases de 7 días con cupo, apartar con confirmación |

## Cómo abrirlo

1. Abre Ollama (con el modelo `llama3.2:3b` ya descargado).
2. Doble clic en `abrir-demo.bat`. Abre dos ventanas con los servidores y las dos páginas.
3. En la ventana del socio espera «Modelo listo» y pregunta a Concierge:
   `¿Qué clases hay mañana en el gimnasio y cuántos lugares quedan?`
4. Para cerrar, cierra las dos ventanas.

Requiere Node.js 22 o posterior. No hay dependencias que instalar. Las páginas funcionan aunque Ollama esté cerrado.

## Cómo funciona

1. Concierge decide preguntarle al gimnasio y el sitio del socio muestra una tarjeta de permiso con el texto completo. Antes de «Permitir» no se pide nada al otro sitio.
2. Con permiso, el navegador carga la red de agentes publicada por el gimnasio y la ejecuta. Su única herramienta compartida es leer las clases (`gym/bridge/bridge-actions.js`).
3. La respuesta aparece en el chat y, paso a paso, en «Qué hicieron los asistentes».

Cada botón y cada acción de un asistente llaman a la misma función: `gym/gym.js` y `socio/socio.js`.

## Privacidad

- Peso y grasa no tienen ninguna acción: ningún asistente ni modelo los lee.
- Concierge sí puede leer la comida para contestar al socio. Antes de enviar una pregunta a otro sitio, `socio/privacidad.js` detiene las que mencionan peso, grasa o comida; no hay «permitir siempre».
- El sitio del socio no comparte ninguna acción con otros sitios.
- Límite del filtro: compara palabras y cifras. No reconoce, por ejemplo, un peso escrito con letras. La persona ve el texto completo antes de permitir.

## Modelo de IA

`herramientas/servidor.mjs` sirve cada sitio solo en esta computadora y pasa las llamadas a Ollama (`llama3.2:3b`). Solo atiende a las páginas del propio sitio y fija el modelo y el máximo de tokens. En esta PC una pregunta delegada tarda varios minutos, porque `llama3.2:3b` siempre razona antes de contestar. El runtime solo permite consultar a otro sitio durante los primeros 90 s de cada pregunta, contando lo que tarda el modelo en decidir y lo que tarde la persona en pulsar «Permitir». La tarjeta muestra los segundos que quedan; si se pasan, la bitácora lo dice y hay que volver a preguntar.

En la corrida de punta a punta en esta PC (29-nov-2026) la tarjeta salió a los 42 s y la respuesta completa llegó a los 202 s.

## Pruebas

```shell
node --test "gym/tests/*.test.mjs" "socio/tests/*.test.mjs" "herramientas/tests/*.test.mjs"
```

Con los dos servidores abiertos (requiere Playwright de Python):

```shell
py -3 herramientas/revisar_navegador.py guion   # sin IA, con un modelo de guion
py -3 herramientas/revisar_navegador.py real    # con llama3.2:3b
```

## Reconstruir las redes de agentes

Los `.network.json`, `bridge/action-bridge.html` y `.well-known/` se generan desde los `.hocon` y los manifiestos con el script de la guía:

```shell
node <agentify-website>/scripts/build_network.mjs socio/socio_concierge.hocon --manifest socio/agent-manifest.json
node <agentify-website>/scripts/build_network.mjs gym/gym_demo.hocon --manifest gym/agent-manifest.json
```

El aviso «No "cruse" block» es intencional: sin formularios generados el modelo local recibe menos texto.

## Pendiente

- Coach, notificaciones y avanzar días; asistencias, recepción y Retención.
- Versión en inglés: `textos.js`, `datos.js`, los `.hocon`, los manifiestos y quitar `idioma-runtime.js`.
- Antes de publicar: cambiar las direcciones locales por https, decidir quién paga el modelo y publicar el aviso de privacidad.
- Las clases que ve el socio salen del horario base: el puente no ve lo apartado en el navegador del gimnasio.
- Están ocultos los ajustes de modelo, el modo técnico y el mapa de agentes del runtime (en inglés).

## Origen

`*/runtime/` es una copia sin cambios del runtime de la guía `agentify-website` de [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache 2.0, ver `runtime/LICENSE.txt`), igual que `tests/scripted_model.mjs`.
