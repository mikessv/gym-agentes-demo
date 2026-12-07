"""Revisión en navegador de los dos sitios. Requiere que ambos servidores estén abiertos.

  py -3 herramientas/revisar_navegador.py guion   (modelo de guion: no usa IA)
  py -3 herramientas/revisar_navegador.py riesgo  (solo la lista de riesgo; el gym debe abrirse con --aliado http://localhost:8101)
  py -3 herramientas/revisar_navegador.py real    (usa llama3.2:3b en Ollama)

Las capturas quedan en capturas/.
"""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

SOCIO = "http://localhost:8101/"
GYM = "http://127.0.0.1:8102/"
CAPTURAS = Path(__file__).resolve().parent.parent / "capturas"
PREGUNTA = "¿Qué clases hay mañana en el gimnasio y cuántos lugares quedan?"
fallos = []


def revisar(condicion, texto):
    print(("  bien   " if condicion else "  FALLA  ") + texto, flush=True)
    if not condicion:
        fallos.append(texto)


def sse(delta, fin):
    trozo = {"model": "guion", "choices": [{"index": 0, "delta": delta, "finish_reason": fin}]}
    return f"data: {json.dumps(trozo)}\n\ndata: [DONE]\n\n"


def llamada(nombre, argumentos):
    return sse({"tool_calls": [{"index": 0, "id": "c1", "type": "function",
                                "function": {"name": nombre, "arguments": json.dumps(argumentos)}}]}, "tool_calls")


def guion(pregunta_al_gym):
    """Un modelo falso: decide por el agente y por si ya recibió un resultado de herramienta."""
    def responder(route):
        mensajes = route.request.post_data_json["messages"]
        sistema = mensajes[0]["content"]
        ultimo = mensajes[-1]
        if "You are Concierge" in sistema:
            if ultimo["role"] != "tool":
                cuerpo = llamada("gym_demo", {"request": pregunta_al_gym})
            elif ultimo["content"].startswith("The user declined"):
                cuerpo = sse({"content": "[guion] No consulté al gimnasio porque no se dio permiso."}, "stop")
            else:
                cuerpo = sse({"content": "[guion] El gimnasio respondió:\n" + json.loads(ultimo["content"])["text"]}, "stop")
        elif ultimo["role"] != "tool":
            if "Apártame" in ultimo["content"]:
                texto = route.request.frame.evaluate(
                    "async () => (await import('/app.js')).App.page.verClases().clases.find(c => c.lugares_libres > 0 && !c.apartada).id")
                cuerpo = llamada("website_apartar_clase", {"idClase": texto})
            else:
                cuerpo = llamada("website_ver_clases", {"dia": "mañana"})
        elif not ultimo["content"].startswith("{"):
            cuerpo = sse({"content": "[guion] " + ultimo["content"]}, "stop")
        else:
            recibo = json.loads(ultimo["content"])
            if "clases" in recibo.get("result", {}):
                filas = [f'- {c["dia"]} {c["hora"]} {c["nombre"]}: {c["lugares_libres"]} libres' for c in recibo["result"]["clases"]]
                cuerpo = sse({"content": "[guion]\n" + "\n".join(filas)}, "stop")
            else:
                cuerpo = sse({"content": f'[guion] Resultado: {recibo["status"]}'}, "stop")
        route.fulfill(status=200, content_type="text/event-stream", body=cuerpo)
    return responder


def abrir(navegador, url, errores, ancho=1280, alto=900):
    contexto = navegador.new_context(viewport={"width": ancho, "height": alto}, locale="es-MX")
    pagina = contexto.new_page()
    pedidos = []
    contexto.on("request", lambda r: pedidos.append((r.method, r.url)))
    pagina.on("console", lambda m: errores.append(m.text) if m.type == "error" else None)
    pagina.on("pageerror", lambda e: errores.append(str(e)))
    pagina.goto(url)
    pagina.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)
    return contexto, pagina, pedidos


def preguntar(pagina, texto):
    pagina.fill("#ns-input", texto)
    pagina.click("#ns-send")


def al_gym(pedidos):
    return [u for _, u in pedidos if u.startswith(GYM)]


def modo_guion(navegador):
    errores = []
    print("Apariencia")
    for nombre, url in (("socio", SOCIO), ("gym", GYM)):
        for tamano, ancho, alto in (("escritorio", 1280, 900), ("celular", 390, 844)):
            contexto, pagina, _ = abrir(navegador, url, errores, ancho, alto)
            sobra = pagina.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            revisar(sobra <= 0, f"{nombre} {tamano}: sin desplazamiento horizontal ({sobra}px)")
            pagina.screenshot(path=CAPTURAS / f"guion-{nombre}-{tamano}.png", full_page=True)
            contexto.close()

    print("Negar el permiso")
    contexto, pagina, pedidos = abrir(navegador, SOCIO, errores)
    contexto.route("**/ia/v1/chat/completions", guion(PREGUNTA))
    preguntar(pagina, PREGUNTA)
    pagina.wait_for_selector(".permiso button.no")
    time.sleep(1.5)
    revisar(not al_gym(pedidos), "con la tarjeta en pantalla no se ha pedido nada al gimnasio")
    pagina.locator("#assistant").screenshot(path=CAPTURAS / "guion-permiso.png")
    pagina.click(".permiso button.no")
    pagina.wait_for_selector("text=No consulté al gimnasio")
    revisar(not al_gym(pedidos), "tras negar, cero peticiones al gimnasio")
    revisar("No se contactó a Gimnasio Demo" in pagina.inner_text(".permiso"), "la tarjeta dice la verdad")
    pagina.locator("#assistant").screenshot(path=CAPTURAS / "guion-negado.png")
    contexto.close()

    print("Permitir")
    contexto, pagina, pedidos = abrir(navegador, SOCIO, errores)
    contexto.route("**/ia/v1/chat/completions", guion(PREGUNTA))
    preguntar(pagina, PREGUNTA)
    pagina.wait_for_selector(".permiso button.si")
    revisar(pagina.locator(".permiso button").count() == 2, "solo hay Permitir y No permitir")
    revisar("Responde en menos de" in pagina.inner_text(".permiso"), "la tarjeta avisa el plazo para responder")
    pagina.click(".permiso button.si")
    pagina.wait_for_selector("text=El gimnasio respondió", timeout=30000)
    urls = al_gym(pedidos)
    for parte in ("agent-manifest.json", "gym_demo.network.json", "bridge/action-bridge.html", "bridge/bridge-actions.js"):
        revisar(any(parte in u for u in urls), f"se cargó {parte} del gimnasio")
    bitacora = pagina.inner_text("#bitacora")
    revisar("Respuesta de Gimnasio Demo" in bitacora and "libres" in bitacora, "la respuesta del gimnasio se ve en la bitácora")
    revisar("consultó: las clases" in bitacora, "la bitácora muestra la lectura de clases en el gimnasio")
    revisar(not any(m == "POST" and u.startswith(GYM) for m, u in pedidos), "nada se envía por POST al gimnasio")
    pagina.locator("#assistant").screenshot(path=CAPTURAS / "guion-permitido.png")
    contexto.close()

    print("Filtro de privacidad")
    contexto, pagina, pedidos = abrir(navegador, SOCIO, errores, 390, 844)
    contexto.route("**/ia/v1/chat/completions", guion("Peso 68.5 kg y ceno yogur, ¿qué clase me toca?"))
    preguntar(pagina, PREGUNTA)
    pagina.wait_for_selector(".permiso.detenido")
    pagina.wait_for_selector("text=No consulté al gimnasio")
    revisar(not al_gym(pedidos), "la pregunta con datos privados no sale")
    revisar(pagina.locator(".permiso button").count() == 0, "no se puede autorizar una pregunta detenida")
    revisar(pagina.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "chat en celular sin desbordes")
    pagina.locator("#assistant").screenshot(path=CAPTURAS / "guion-privacidad.png")
    contexto.close()

    print("Gimnasio: botón y asistente")
    contexto, pagina, _ = abrir(navegador, GYM, errores)
    contexto.route("**/ia/v1/chat/completions", guion(""))
    boton = pagina.locator("#clases button:not([disabled])").first
    identificador = boton.get_attribute("data-id")
    boton.click()
    pagina.wait_for_selector("dialog.confirmacion")
    pagina.screenshot(path=CAPTURAS / "guion-gym-confirmacion.png")
    pagina.click("dialog.confirmacion button:has-text('No apartar')")
    revisar(pagina.locator(f'button[data-id="{identificador}"]').is_enabled(), "negar el diálogo no aparta")
    pagina.click(f'button[data-id="{identificador}"]')
    pagina.click("dialog.confirmacion button:has-text('Apartar mi lugar')")
    pagina.wait_for_selector("#aviso:has-text('Folio GD-')", timeout=5000)
    revisar(pagina.locator(f'button[data-id="{identificador}"]').is_disabled(), "confirmar aparta, muestra folio y bloquea el botón")
    pagina.click(f'button[data-cancelar="{identificador}"]')
    pagina.click("dialog.confirmacion button:has-text('No cancelar')")
    revisar(pagina.locator(f'button[data-id="{identificador}"]').is_disabled(), "negar la cancelación deja el apartado")
    pagina.click(f'button[data-cancelar="{identificador}"]')
    pagina.click("dialog.confirmacion button:has-text('Sí, cancelar mi lugar')")
    pagina.wait_for_selector("#aviso:has-text('Cancelaste')", timeout=5000)
    revisar(pagina.locator(f'button[data-id="{identificador}"]').is_enabled(), "cancelar en la página libera el lugar")
    revisar("no se puede cancelar" not in pagina.inner_text("body").lower(), "ya no dice que no se puede cancelar")
    pagina.click(f'button[data-id="{identificador}"]')
    pagina.click("dialog.confirmacion button:has-text('Apartar mi lugar')")
    preguntar(pagina, "Apártame un lugar en la siguiente clase")
    pagina.wait_for_selector("dialog.confirmacion")
    revisar(True, "el asistente abre el mismo diálogo antes de apartar")
    pagina.click("dialog.confirmacion button:has-text('No apartar')")
    pagina.wait_for_selector("text=Resultado: cancelled")
    revisar(True, "negado desde el asistente: no se aparta")
    contexto.close()

    revisar(not errores, f"sin errores en consola: {errores[:5]}")
    modo_riesgo(navegador)
    modo_cruzado(navegador)


def guion_apartar():
    """Modelo falso para apartar desde el chat del socio: Concierge pide al gym y el gym aparta."""
    def responder(route):
        mensajes = route.request.post_data_json["messages"]
        sistema = mensajes[0]["content"]
        ultimo = mensajes[-1]
        if "You are Concierge" in sistema:
            if ultimo["role"] != "tool":
                cuerpo = llamada("gym_demo", {"request": "Aparta un lugar en la última clase libre de mañana"})
            else:
                cuerpo = sse({"content": "[guion] Gimnasio Demo: " + ultimo["content"][:300]}, "stop")
        elif ultimo["role"] != "tool":
            cuerpo = llamada("website_ver_clases", {"dia": "mañana"})
        else:
            recibo = json.loads(ultimo["content"])
            resultado = recibo.get("result", {})
            if "clases" in resultado:
                libre = [c for c in resultado["clases"] if c["lugares_libres"] > 0][-1]  # la última: la primera suele estar ya apartada por el paso anterior
                cuerpo = llamada("website_apartar_clase", {"idClase": libre["id"]})
            else:
                cuerpo = sse({"content": "[guion] " + json.dumps(resultado, ensure_ascii=False)}, "stop")
        route.fulfill(status=200, content_type="text/event-stream", body=cuerpo)
    return responder


def guion_cancelar():
    """Modelo falso: Concierge pide al gym cancelar y el gym cancela la única clase apartada."""
    def responder(route):
        mensajes = route.request.post_data_json["messages"]
        sistema = mensajes[0]["content"]
        ultimo = mensajes[-1]
        if "You are Concierge" in sistema:
            if ultimo["role"] != "tool":
                cuerpo = llamada("gym_demo", {"request": "Cancela mi clase apartada"})
            else:
                cuerpo = sse({"content": "[guion] Gimnasio Demo: " + ultimo["content"][:300]}, "stop")
        elif ultimo["role"] != "tool":
            cuerpo = llamada("website_cancelar_clase", {})
        else:
            cuerpo = sse({"content": "[guion] " + ultimo["content"][:300]}, "stop")
        route.fulfill(status=200, content_type="text/event-stream", body=cuerpo)
    return responder


def libres_en_gym(gym, identificador):
    fila = gym.locator(f'button[data-id="{identificador}"]').locator("xpath=..")
    return fila.inner_text()


def modo_cruzado(navegador):
    """Los dos sitios en el mismo navegador, como los ve una persona."""
    errores = []
    contexto = navegador.new_context(viewport={"width": 1280, "height": 900}, locale="es-MX")
    contexto.on("page", lambda pg: pg.on("pageerror", lambda e: errores.append(str(e))))
    gym = contexto.new_page()
    gym.goto(GYM)
    socio = contexto.new_page()
    socio.on("console", lambda m: errores.append(m.text) if m.type == "error" else None)
    socio.goto(SOCIO)
    socio.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)

    print("Apartar desde el socio con botones")
    socio.select_option("#clases-dia", "semana")
    socio.click("#consultar-clases")
    socio.wait_for_selector("#clases-gym li button")
    revisar("Dato del gimnasio" in socio.inner_text("#aviso-clases"), "el socio ve las clases que devolvió el gimnasio")
    boton = socio.locator("#clases-gym li button:not([disabled])").first
    fila_antes = boton.locator("xpath=..").inner_text()
    with contexto.expect_page() as nueva:
        boton.click()
    ventana = nueva.value
    ventana.wait_for_selector("button:has-text('Apartar mi lugar')", timeout=15000)
    revisar("localhost:8101" in ventana.inner_text("body"), "la ventana del gimnasio dice qué sitio lo pidió")
    ventana.screenshot(path=CAPTURAS / "guion-ventana-gym.png")
    ventana.click("button:has-text('Cancelar')")
    socio.wait_for_selector("#aviso-clases:has-text('No se apartó')", timeout=15000)
    revisar(True, "cancelar en la ventana del gimnasio no aparta y el socio lo ve")
    boton = socio.locator("#clases-gym li button:not([disabled])").first
    with contexto.expect_page() as nueva:
        boton.click()
    ventana = nueva.value
    ventana.wait_for_selector("button:has-text('Apartar mi lugar')", timeout=15000)
    ventana.click("button:has-text('Apartar mi lugar')")
    socio.wait_for_selector("#aviso-clases:has-text('Folio GD-')", timeout=15000)
    aviso = socio.inner_text("#aviso-clases")
    revisar("quedan" in aviso, f"el socio ve folio y lugares que dijo el gimnasio: {aviso}")
    revisar("folio GD-" in socio.inner_text("#mis-clases"), "queda en «Mis clases apartadas»")
    socio.wait_for_timeout(1500)
    fila_despues = socio.locator("#clases-gym li", has_text="Apartada").first.inner_text()
    revisar(fila_antes != fila_despues, f"la lectura del gimnasio ya cuenta el apartado ({fila_antes!r} -> {fila_despues!r})")
    apartados = gym.evaluate("JSON.parse(localStorage.getItem('gimnasio-demo.apartados') || '[]')")
    revisar(len(apartados) == 1, f"la reserva quedó en el almacenamiento del gimnasio: {apartados}")
    revisar(gym.locator(f'button[data-id="{apartados[0]}"]').is_disabled(), "la página del gimnasio la muestra sin recargar")
    gym.screenshot(path=CAPTURAS / "guion-gym-tras-apartar.png", full_page=True)

    print("Apartar desde el chat (Concierge -> Gym)")
    contexto.route("**/ia/v1/chat/completions", guion_apartar())
    preguntar(socio, "Apártame un lugar mañana")
    socio.wait_for_selector(".permiso button.si")
    socio.click(".permiso button.si")
    socio.wait_for_selector(".ns-action-window button[data-d='open']", timeout=30000)
    revisar("Abrir" in socio.inner_text(".ns-action-window"), "el chat pide abrir la ventana del gimnasio, en español")
    with contexto.expect_page() as nueva:
        socio.click(".ns-action-window button[data-d='open']")
    ventana = nueva.value
    ventana.wait_for_selector("button:has-text('Apartar mi lugar')", timeout=15000)
    ventana.click("button:has-text('Apartar mi lugar')")
    socio.wait_for_selector("text=GD-", timeout=30000)
    socio.wait_for_selector(".ns-inputbar[data-turn-active='false']", timeout=30000)
    revisar(socio.locator("#mis-clases li").count() == 2, "el apartado del chat también queda en «Mis clases»")
    apartados = gym.evaluate("JSON.parse(localStorage.getItem('gimnasio-demo.apartados') || '[]')")
    revisar(len(apartados) == 2, f"el gimnasio tiene los dos apartados: {apartados}")
    bitacora = socio.inner_text("#bitacora")
    revisar("apartar una clase" in bitacora, "la bitácora muestra que el gimnasio apartó en su ventana")
    socio.locator("#assistant").screenshot(path=CAPTURAS / "guion-chat-apartar.png")

    print("Cancelar desde el socio con botones")
    mias_antes = socio.locator("#mis-clases li").count()
    with contexto.expect_page() as nueva:
        socio.locator("#mis-clases li").first.locator("button:has-text('Cancelar')").click()
    ventana = nueva.value
    ventana.wait_for_selector("button:has-text('Sí, cancelar mi lugar')", timeout=15000)
    revisar("libera" in ventana.inner_text("body"), "la ventana del gimnasio pide confirmar la cancelación")
    ventana.click("button:text-is('Cancelar')")
    socio.wait_for_selector("#aviso-clases:has-text('No se canceló')", timeout=15000)
    revisar(socio.locator("#mis-clases li").count() == mias_antes, "cerrar sin confirmar no cancela")
    with contexto.expect_page() as nueva:
        socio.locator("#mis-clases li").first.locator("button:has-text('Cancelar')").click()
    ventana = nueva.value
    ventana.wait_for_selector("button:has-text('Sí, cancelar mi lugar')", timeout=15000)
    ventana.click("button:has-text('Sí, cancelar mi lugar')")
    socio.wait_for_selector("#aviso-clases:has-text('Cancelado en el gimnasio')", timeout=15000)
    revisar(socio.locator("#mis-clases li").count() == mias_antes - 1, "la clase cancelada sale de «Mis clases»")
    apartados = gym.evaluate("JSON.parse(localStorage.getItem('gimnasio-demo.apartados') || '[]')")
    revisar(len(apartados) == 1, f"el gimnasio liberó el lugar: {apartados}")
    gym.wait_for_timeout(500)
    revisar(gym.locator("#clases button[data-cancelar]").count() == 1, "la página del gimnasio lo muestra sin recargar")

    print("Cancelar desde el chat (Concierge -> Gym)")
    contexto.unroute("**/ia/v1/chat/completions")
    contexto.route("**/ia/v1/chat/completions", guion_cancelar())
    preguntar(socio, "Cancela mi clase apartada")
    socio.wait_for_selector(".permiso button.si")
    socio.click(".permiso button.si")
    socio.wait_for_selector(".ns-action-window button[data-d='open']", timeout=30000)
    with contexto.expect_page() as nueva:
        socio.click(".ns-action-window button[data-d='open']")
    ventana = nueva.value
    ventana.wait_for_selector("button:has-text('Sí, cancelar mi lugar')", timeout=15000)
    ventana.click("button:has-text('Sí, cancelar mi lugar')")
    socio.wait_for_selector(".ns-inputbar[data-turn-active='false']", timeout=30000)
    socio.wait_for_timeout(500)
    apartados = gym.evaluate("JSON.parse(localStorage.getItem('gimnasio-demo.apartados') || '[]')")
    revisar(apartados == [], f"el chat canceló la última clase en el gimnasio: {apartados}")
    revisar(socio.locator("#mis-clases li.vacio").count() == 1, "y también salió de «Mis clases» del socio")
    revisar(gym.locator("#clases button[data-cancelar]").count() == 0, "la página del gimnasio ya no la muestra apartada")

    print("Panel del dueño: rojo y verde para apartar desde el chat")
    gym.select_option('#panel-autonomia select[data-accion="apartar_clase"]', "rojo")
    revisar("queda en Rojo" in gym.inner_text("#aviso-panel"), "el panel guarda el nivel rojo")
    contexto.unroute("**/ia/v1/chat/completions")
    contexto.route("**/ia/v1/chat/completions", guion_apartar())
    preguntar(socio, "Apártame un lugar mañana")
    socio.wait_for_selector(".permiso button.si")
    socio.click(".permiso button.si")
    socio.wait_for_selector(".ns-action-window button[data-d='open']", timeout=30000)
    # La ventana se cierra sola en cuanto la acción responde: se revisa el chat y el almacenamiento.
    socio.click(".ns-action-window button[data-d='open']")
    socio.wait_for_selector(".ns-inputbar[data-turn-active='false']", timeout=30000)
    revisar("solo una persona" in socio.inner_text("#ns-msgs"), "el chat explica que solo una persona puede apartar")
    apartados = gym.evaluate("JSON.parse(localStorage.getItem('gimnasio-demo.apartados') || '[]')")
    revisar(apartados == [], f"en rojo el asistente no apartó nada: {apartados}")
    socio.select_option("#clases-dia", "semana")
    socio.click("#consultar-clases")
    socio.wait_for_selector("#clases-gym li button:not([disabled])")
    with contexto.expect_page() as nueva:
        socio.locator("#clases-gym li button:not([disabled])").first.click()
    ventana = nueva.value
    ventana.wait_for_selector("button:has-text('Apartar mi lugar')", timeout=15000)
    revisar(True, "en rojo una persona con su botón sí puede apartar (confirma en la ventana)")
    ventana.click("button:text-is('Cancelar')")
    socio.wait_for_selector("#aviso-clases:has-text('No se apartó')", timeout=15000)
    gym.select_option('#panel-autonomia select[data-accion="apartar_clase"]', "verde")
    preguntar(socio, "Apártame un lugar mañana")
    socio.wait_for_selector(".permiso button.si")
    socio.click(".permiso button.si")
    socio.wait_for_selector(".ns-action-window button[data-d='open']", timeout=30000)
    socio.click(".ns-action-window button[data-d='open']")
    socio.wait_for_selector(".ns-inputbar[data-turn-active='false']", timeout=30000)
    socio.wait_for_timeout(500)
    apartados = gym.evaluate("JSON.parse(localStorage.getItem('gimnasio-demo.apartados') || '[]')")
    revisar(len(apartados) == 1, f"en verde el asistente apartó sin el clic de confirmar: {apartados}")
    revisar(socio.locator("#mis-clases li:not(.vacio)").count() == 1, "y quedó en «Mis clases» del socio")
    gym.select_option('#panel-autonomia select[data-accion="apartar_clase"]', "amarillo")

    print("Retención con el reloj simulado")
    avanzar = lambda: socio.click("#avanzar-dia")
    avanzar()
    revisar(socio.locator("#avisos li.vacio").count() == 1, "día 1 sin venir: sin aviso")
    socio.select_option("#demo-hora", "23")
    avanzar()
    revisar("horario de silencio" in socio.inner_text("#avisos"), "día 2 a las 23:00: el aviso se retiene por silencio")
    socio.select_option("#demo-hora", "10")
    revisar("Te extrañamos" in socio.inner_text("#avisos"), "al salir del silencio llega el primer aviso")
    avanzar()
    revisar("Segundo aviso" in socio.inner_text("#avisos"), "día 3: segundo aviso con propuesta")
    socio.click("#avisos button:has-text('Ver la clase propuesta')")
    socio.wait_for_selector("#propuesta:has-text('Propuesta del gimnasio')", timeout=15000)
    revisar(True, "la propuesta sale de las clases reales del gimnasio")
    avanzar()
    avanzar()
    socio.wait_for_selector("#llamada:not([hidden])")
    revisar("número ficticio" in socio.inner_text("#llamada"), "día 5: llamada simulada desde el número ficticio")
    socio.click("#llamada button:has-text('Contestar')")
    revisar("Soy una inteligencia artificial" in socio.inner_text("#llamada"), "al contestar, dice al inicio que es una IA")
    socio.screenshot(path=CAPTURAS / "guion-llamada.png", full_page=True)
    socio.click("#llamada button:has-text('Colgar')")
    revisar(socio.locator("#llamada[hidden]").count() == 1, "contestar no pasa a recepción")
    # Segunda vuelta: no contesta.
    socio.click("#fui-gym")
    for _ in range(5):
        avanzar()
    socio.wait_for_selector("#llamada:not([hidden])")
    with contexto.expect_page() as nueva:
        socio.click("#llamada button:has-text('No contestar')")
    ventana = nueva.value
    ventana.wait_for_selector("button:has-text('Dejar aviso en recepción')", timeout=15000)
    texto = ventana.inner_text("body")
    revisar("peso" in texto and "68" not in texto, "la ventana de recepción dice que no viaja peso ni comida")
    ventana.click("button:has-text('Dejar aviso en recepción')")
    socio.wait_for_selector("#aviso-demo:has-text('REC-')", timeout=15000)
    gym.wait_for_selector("#bandeja li:has-text('REC-')", timeout=5000)
    bandeja = gym.inner_text("#bandeja")
    revisar("pendiente" in bandeja and "5 días" in bandeja, f"recepción del gimnasio recibe el caso: {bandeja}")
    revisar("68" not in bandeja and "Avena" not in bandeja, "la bandeja no tiene peso ni comida")
    gym.screenshot(path=CAPTURAS / "guion-gym-recepcion.png", full_page=True)
    gym.click("#bandeja button:has-text('Marcar como atendido')")
    revisar("atendido" in gym.inner_text("#bandeja"), "una persona de recepción lo marca como atendido")

    print("Apagar avisos y recordatorios opcionales")
    socio.click("#fui-gym")
    socio.uncheck("#prefs input[name='avisosRegreso']")
    avanzar()
    avanzar()
    revisar("apagaste los avisos" in socio.inner_text("#avisos"), "con los avisos apagados no llega el del día 2")
    socio.select_option("#demo-hora", "15")
    revisar("¿Ya comiste?" not in socio.inner_text("#avisos"), "sin encenderlo no llega «¿Ya comiste?»")
    socio.check("#prefs input[name='recordarComida']")
    revisar("¿Ya comiste?" in socio.inner_text("#avisos"), "encendido, llega «¿Ya comiste?»")

    print("Rutina, comida y cálculo con botones")
    socio.click("#agregar-ejercicio")
    revisar("Ejercicio nuevo" in socio.inner_html("#rutina"), "se agrega un ejercicio")
    antes = socio.locator("#rutina li").count()
    socio.locator("#rutina li").last.locator("button:has-text('Quitar')").click()
    socio.click("dialog.confirmacion button:has-text('No')")
    socio.wait_for_timeout(500)
    revisar(socio.locator("#rutina li").count() == antes, "negar la confirmación no quita")
    socio.locator("#rutina li").last.locator("button:has-text('Quitar')").click()
    socio.click("dialog.confirmacion button:has-text('Sí, quitar')")
    socio.wait_for_timeout(500)
    revisar(socio.locator("#rutina li").count() == antes - 1, "confirmar quita el ejercicio")
    socio.click("#calcular")
    calculo = socio.inner_text("#calculo")
    revisar("kcal" in calculo and "No es consejo médico" in calculo, "el cálculo orientativo se muestra con su aviso")
    socio.screenshot(path=CAPTURAS / "guion-socio-completo.png", full_page=True)

    peticiones_gym = []
    revisar(not errores, f"sin errores en consola (cruzado): {errores[:5]}")
    contexto.close()


def guion_riesgo(mensajes_json):
    """Modelo falso de la cadena Gym → Retención → Vigía → Decisor → Redactor (sin IA). Devuelve el cuerpo SSE."""
    if True:
        mensajes = json.loads(mensajes_json)
        sistema = mensajes[0]["content"]
        ultimo = mensajes[-1]
        herramientas = [m for m in mensajes if m["role"] == "tool"]
        if ultimo["role"] == "tool" and ultimo["content"].startswith("The user declined"):
            cuerpo = sse({"content": "[guion] Nadie aceptó."}, "stop")
        elif "You are the assistant of" in sistema:
            cuerpo = llamada("retencion", {"request": "Prepara la lista de riesgo de esta semana"}) if not herramientas else sse({"content": "[guion] Listo, la lista está en recepción."}, "stop")
        elif "You are Retencion" in sistema:
            pasos = ["vigia", "decisor", "redactor"]
            cuerpo = llamada(pasos[len(herramientas)], {"request": "S-01 Socio de la demo" if len(herramientas) == 2 else "lista"}) if len(herramientas) < 3 else sse({"content": "[guion] Cadena completa."}, "stop")
        elif "You are Vigia" in sistema:
            cuerpo = llamada("website_calcular_riesgo", {}) if not herramientas else sse({"content": "[guion] Lista calculada."}, "stop")
        elif "You are Decisor" in sistema:
            cuerpo = llamada("website_decidir_contacto", {}) if not herramientas else sse({"content": "[guion] Decisiones listas."}, "stop")
        elif "You are Redactor" in sistema:
            cuerpo = llamada("website_redactar_aviso", {"id": "S-01", "borrador": "Hola, te extrañamos en el gimnasio. Tu lugar sigue aquí cuando quieras volver."}) if not herramientas else sse({"content": "[guion] Mensaje guardado."}, "stop")
        else:
            cuerpo = sse({"content": "[guion] ?"}, "stop")
        return cuerpo


FETCH_DE_GUION = """(() => {
  const original = window.fetch.bind(window);
  window.fetch = async (entrada, opciones) => {
    const url = typeof entrada === 'string' ? entrada : entrada.url;
    if (url.includes('/ia/v1/chat/completions')) {
      const cuerpo = JSON.parse(opciones.body);
      const texto = await window.guionRiesgo(JSON.stringify(cuerpo.messages));
      return new Response(texto, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
    return original(entrada, opciones);
  };
})();"""


def modo_riesgo(navegador):
    """Lista de riesgo de la semana: botones y cadena de agentes, con los dos sitios en el mismo navegador."""
    print("Lista de riesgo con agentes")
    errores = []
    contexto = navegador.new_context(viewport={"width": 1280, "height": 900}, locale="es-MX")
    contexto.on("page", lambda pg: pg.on("pageerror", lambda e: errores.append(str(e))))
    gym = contexto.new_page()
    # El modelo de guion se pone dentro de la página (fetch), no con route(): con route() el navegador de prueba rompe
    # el vínculo entre la página y las ventanas que abre, y esta prueba depende de ese vínculo.
    gym.expose_function("guionRiesgo", guion_riesgo)
    gym.add_init_script(FETCH_DE_GUION)
    # Solo la página del gimnasio vive a las 12:00 de un lunes: la hora de llamadas no depende de cuándo se corra la prueba.
    gym.add_init_script("{ const f = Date; const base = new f(2026, 11, 7, 12, 0).getTime(); const ini = f.now(); globalThis.Date = class extends f { constructor(...a) { super(...(a.length ? a : [base + f.now() - ini])); } static now() { return base + f.now() - ini; } }; }")
    gym.on("console", lambda m: errores.append(m.text) if m.type == "error" else None)
    gym.goto(GYM)
    gym.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)
    socio = contexto.new_page()
    socio.on("console", lambda m: errores.append(m.text) if m.type == "error" else None)
    socio.goto(SOCIO)
    socio.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)
    gym.bring_to_front()

    revisar(gym.locator("select[data-accion=enviar_aviso_riesgo]").input_value() == "amarillo", "el panel trae «Enviar aviso de riesgo» en amarillo")

    # Negar el permiso al sitio del socio: se genera la lista, pero sin contactar a nadie a ciegas.
    gym.click("#generar-riesgo")
    gym.wait_for_selector("dialog.confirmacion")
    revisar("localhost:8101" in gym.inner_text("dialog.confirmacion"), "el permiso dice a qué sitio va a preguntar")
    gym.click("dialog.confirmacion button:has-text('No consultar')")
    gym.wait_for_selector("#aviso-riesgo:has-text('Lista generada')")
    revisar(gym.locator("#tabla-riesgo tr[data-socio]").count() == 9, "la lista trae 9 socios con riesgo (de 12)")
    revisar("Sitio del socio" not in gym.inner_text("#bitacora-riesgo"), "sin permiso no hay traspaso con el sitio del socio")
    revisar("Apagó sus avisos" not in gym.inner_text("tr[data-socio=S-01]") and "sin permiso" in gym.inner_text("tr[data-socio=S-01]"), "sin permiso el Decisor espera")

    # Con permiso: pregunta al sitio del socio por una ventana corta.
    with contexto.expect_page() as ventana:
        gym.click("#generar-riesgo")
        gym.wait_for_selector("dialog.confirmacion")
        gym.click("dialog.confirmacion button:has-text('Sí, consultar')")
    ventana.value.wait_for_event("close", timeout=15000)
    gym.wait_for_selector("#aviso-riesgo:has-text('Lista generada')", timeout=30000)
    bitacora = gym.inner_text("#bitacora-riesgo")
    for par in ("Vigía → Decisor", "Decisor → Sitio del socio", "Sitio del socio → Decisor", "Decisor → Redactor", "Redactor → Recepción"):
        revisar(par in bitacora, f"la bitácora muestra «{par}»")
    revisar("campos: avisos_activos, canal_preferido, horario_silencio" in bitacora, "la bitácora dice que solo viajaron tres campos")
    fila = gym.locator("tr[data-socio=S-01]")
    revisar("Escribir" in fila.inner_text() and "Cancelación silenciosa" in fila.inner_text(), "S-01: el Decisor decide escribir y marca cancelación silenciosa")
    revisar("Llamar" in gym.inner_text("tr[data-socio=S-02]"), "S-02 (sin app): llamar")
    revisar("Esperar" in gym.inner_text("tr[data-socio=S-12]") and "1 contacto por semana" in gym.inner_text("tr[data-socio=S-12]"), "S-12: espera por el límite semanal")
    gym.screenshot(path=CAPTURAS / "guion-riesgo-lista.png", full_page=True)

    # Editar con el filtro, descartar y deshacer.
    area = fila.locator("textarea")
    area.fill("Solo hoy 40% de descuento")
    area.dispatch_event("change")
    revisar("no pasa el filtro" in gym.inner_text("#aviso-riesgo"), "un mensaje con descuento no se guarda")
    area.fill("Hola, tu lugar sigue aquí cuando quieras volver.")
    area.dispatch_event("change")
    gym.locator("tr[data-socio=S-02] button:has-text('Descartar')").click()
    revisar(gym.locator("tr[data-socio=S-02] button:has-text('Deshacer')").count() == 1, "descartar deja el botón Deshacer")
    gym.locator("tr[data-socio=S-02] button:has-text('Deshacer')").click()
    revisar(gym.locator("tr[data-socio=S-02] button:has-text('Aprobar la llamada')").count() == 1, "deshacer devuelve el caso a la lista")

    # Enviar: confirma la persona, en el diálogo del gimnasio.
    fila.locator("button:has-text('Aprobar y enviar')").click()
    gym.wait_for_selector("dialog.confirmacion")
    gym.click("dialog.confirmacion button:has-text('No enviar')")
    revisar(fila.locator("button:has-text('Aprobar y enviar')").count() == 1, "«No enviar» no cambia nada")
    fila.locator("button:has-text('Aprobar y enviar')").click()
    gym.wait_for_selector("dialog.confirmacion")
    gym.click("dialog.confirmacion button:has-text('Sí, enviar')")
    gym.wait_for_selector("tr[data-socio=S-01]:has-text('Enviado a la app del socio')")

    # La app del socio recoge el aviso por el puente.
    socio.bring_to_front()
    with contexto.expect_page() as ventana:
        socio.click("#revisar-avisos-gym")
    ventana.value.wait_for_event("close", timeout=15000)
    socio.wait_for_selector("#aviso-demo:has-text('aviso nuevo')", timeout=30000)
    revisar("Hola, tu lugar sigue aquí cuando quieras volver." in socio.inner_text("#avisos"), "el socio ve el aviso aprobado, con el texto editado")
    socio.screenshot(path=CAPTURAS / "guion-riesgo-socio.png", full_page=True)

    # El socio apaga sus avisos: el Decisor lo respeta y lo dice.
    socio.uncheck("input[name=avisosRegreso]")
    gym.evaluate("localStorage.removeItem('gimnasio-demo.riesgo')")
    gym.reload()
    gym.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)
    with contexto.expect_page() as ventana:
        gym.click("#generar-riesgo")
        gym.wait_for_selector("dialog.confirmacion")
        gym.click("dialog.confirmacion button:has-text('Sí, consultar')")
    ventana.value.wait_for_event("close", timeout=15000)
    gym.wait_for_selector("#aviso-riesgo:has-text('Lista generada')", timeout=30000)
    texto = gym.inner_text("tr[data-socio=S-01]")
    revisar("Apagó sus avisos" in texto and "Esperar" in texto and gym.locator("tr[data-socio=S-01] button:has-text('Aprobar')").count() == 0, "con los avisos apagados el Decisor espera y lo dice")
    socio.check("input[name=avisosRegreso]")

    # Cadena de agentes por el chat (modelo de guion), en amarillo y luego en rojo.
    gym.evaluate("localStorage.removeItem('gimnasio-demo.riesgo')")
    gym.reload()
    gym.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)
    preguntar(gym, "Prepara la lista de riesgo de abandono de esta semana")
    gym.wait_for_selector("dialog.confirmacion", timeout=30000)
    revisar("localhost:8101" in gym.inner_text("dialog.confirmacion"), "por el chat, el Decisor también pide permiso para consultar al socio")
    gym.click("dialog.confirmacion button:has-text('No consultar')")
    gym.wait_for_selector("dialog.confirmacion", timeout=30000)
    revisar("redacte" in gym.inner_text("dialog.confirmacion"), "en amarillo el Redactor pide confirmación")
    gym.click("dialog.confirmacion button:has-text('Sí, que lo redacte')")
    gym.wait_for_selector("#ns-msgs :text('Cadena completa'), #ns-msgs :text('Listo, la lista')", timeout=30000)
    revisar(gym.locator("#tabla-riesgo tr[data-socio]").count() == 9, "la cadena de agentes llenó la lista")
    revisar("Vigía → Decisor" in gym.inner_text("#bitacora-riesgo"), "la bitácora también registra la cadena del chat")
    gym.evaluate("localStorage.removeItem('gimnasio-demo.riesgo')")
    gym.reload()
    gym.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)
    gym.select_option("select[data-accion=enviar_aviso_riesgo]", "rojo")
    preguntar(gym, "Prepara la lista de riesgo de abandono de esta semana, por favor")
    gym.wait_for_selector("#ns-msgs :text('Cadena completa'), #ns-msgs :text('Listo, la lista')", timeout=30000)
    revisar(gym.locator("dialog.confirmacion").count() == 0, "en rojo no hay diálogos")
    revisar(gym.locator("#tabla-riesgo tr[data-socio]").count() == 0, "en rojo el asistente no prepara nada")
    gym.click("#generar-riesgo")
    gym.wait_for_selector("dialog.confirmacion")
    gym.click("dialog.confirmacion button:has-text('No consultar')")
    gym.wait_for_selector("#aviso-riesgo:has-text('Lista generada')")
    revisar(gym.locator("#tabla-riesgo tr[data-socio]").count() == 9, "en rojo una persona sí puede generar la lista con el botón")
    gym.select_option("select[data-accion=enviar_aviso_riesgo]", "amarillo")
    gym.screenshot(path=CAPTURAS / "guion-riesgo-final.png", full_page=True)
    revisar(not errores, f"sin errores en consola (riesgo): {errores[:5]}")
    contexto.close()


def modo_real(navegador):
    errores, tiempos = [], []
    contexto, pagina, pedidos = abrir(navegador, SOCIO, errores, 1280, 1000)
    contexto.on("response", lambda r: tiempos.append((round(time.time() - inicio, 1), r.status, r.url)) if "/ia/" in r.url else None)
    inicio = time.time()
    preguntar(pagina, PREGUNTA)
    estado = "sin-delegar"
    try:
        limite = time.time() + 600
        while not pagina.locator(".permiso").count() and pagina.locator(".ns-inputbar[data-turn-active='true']").count():
            if time.time() > limite:
                raise TimeoutError("sin tarjeta de permiso en 10 minutos")
            pagina.wait_for_timeout(1000)
        print(f"A los {time.time() - inicio:.0f} s:", flush=True)
        if pagina.locator(".permiso button.si").count():
            pagina.locator("#assistant").screenshot(path=CAPTURAS / "real-1-permiso.png")
            revisar(not al_gym(pedidos), "nada pedido al gimnasio antes del permiso")
            pagina.click(".permiso button.si")
            estado = "permitido"
        elif pagina.locator(".permiso.detenido").count():
            estado = "detenido por el filtro"
        pagina.wait_for_selector(".ns-inputbar[data-turn-active='false']", timeout=900000)
    except Exception as error:  # se reporta tal cual
        print("La corrida no terminó:", str(error)[:300])
    duracion = time.time() - inicio
    pagina.wait_for_timeout(1500)
    pagina.screenshot(path=CAPTURAS / "real-2-resultado.png", full_page=True)
    pagina.locator("#assistant").screenshot(path=CAPTURAS / "real-3-asistente.png")
    chat = pagina.inner_text("#ns-msgs")
    bitacora = pagina.inner_text("#bitacora")
    print(f"Estado: {estado}. Duración total: {duracion:.0f} s")
    print("Respuestas del modelo (segundos, estado):", [(t, s) for t, s, _ in tiempos])
    print("Peticiones al gimnasio:", len(al_gym(pedidos)))
    print("----- CHAT -----\n" + chat)
    print("----- BITÁCORA -----\n" + bitacora)
    print("Errores de consola:", errores[:8])
    (CAPTURAS / "real-texto.txt").write_text(
        f"Estado: {estado}\nDuración: {duracion:.0f} s\n\nCHAT\n{chat}\n\nBITÁCORA\n{bitacora}\n", encoding="utf-8")
    contexto.close()


def modo_riesgo_real(navegador):
    """La cadena Vigía → Decisor → Redactor por el chat del gimnasio con llama3.2:3b de verdad (sin guion)."""
    print("Lista de riesgo por el chat, modelo real")
    errores = []
    contexto = navegador.new_context(viewport={"width": 1280, "height": 900}, locale="es-MX")
    gym = contexto.new_page()
    gym.on("console", lambda m: errores.append(m.text) if m.type == "error" else None)
    gym.goto(GYM)
    gym.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)
    socio = contexto.new_page()
    socio.goto(SOCIO)
    socio.wait_for_selector("#assistant-status:has-text('Asistente listo')", timeout=30000)
    gym.bring_to_front()
    inicio = time.time()
    preguntar(gym, "Prepara la lista de riesgo de abandono de esta semana")
    permisos = []
    limite = time.time() + 900
    while time.time() < limite:
        if gym.locator("dialog.confirmacion").count():
            texto = gym.inner_text("dialog.confirmacion")
            permisos.append(texto[:120].replace(chr(10), " "))
            botones = gym.locator("dialog.confirmacion button")
            gym.click("dialog.confirmacion button:has-text('Sí')" if gym.locator("dialog.confirmacion button:has-text('Sí')").count() else "dialog.confirmacion button >> nth=0")
        if gym.locator(".ns-inputbar[data-turn-active='false']").count() and time.time() - inicio > 5:
            break
        gym.wait_for_timeout(1000)
    duracion = time.time() - inicio
    filas = gym.locator("#tabla-riesgo tr[data-socio]").count()
    bitacora = gym.inner_text("#bitacora-riesgo") if gym.locator("#bitacora-riesgo").count() else ""
    chat = gym.inner_text("#ns-msgs")
    print(f"Duración: {duracion:.0f} s. Permisos pedidos: {permisos}")
    print(f"Filas en la lista: {filas}")
    print("----- CHAT -----" + chr(10) + chat[-1500:])
    print("----- BITÁCORA -----" + chr(10) + bitacora[-800:])
    print("Errores de consola:", errores[:6])
    gym.screenshot(path=CAPTURAS / "riesgo-real.png", full_page=True)
    contexto.close()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    modo = sys.argv[1] if len(sys.argv) > 1 else "guion"
    CAPTURAS.mkdir(exist_ok=True)
    with sync_playwright() as p:
        navegador = p.chromium.launch()
        try:
            {"real": modo_real, "riesgo": modo_riesgo, "riesgo-real": modo_riesgo_real}.get(modo, modo_guion)(navegador)
        finally:
            navegador.close()
    print(f"Fallos: {len(fallos)}")
    sys.exit(1 if fallos else 0)
