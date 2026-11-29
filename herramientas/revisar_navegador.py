"""Revisión en navegador de los dos sitios. Requiere que ambos servidores estén abiertos.

  py -3 herramientas/revisar_navegador.py guion   (modelo de guion: no usa IA)
  py -3 herramientas/revisar_navegador.py real    (usa qwen3:4b en Ollama; puede tardar minutos)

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
    preguntar(pagina, "Apártame un lugar en la siguiente clase")
    pagina.wait_for_selector("dialog.confirmacion")
    revisar(True, "el asistente abre el mismo diálogo antes de apartar")
    pagina.click("dialog.confirmacion button:has-text('No apartar')")
    pagina.wait_for_selector("text=Resultado: cancelled")
    revisar(True, "negado desde el asistente: no se aparta")
    contexto.close()

    revisar(not errores, f"sin errores en consola: {errores[:5]}")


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


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    modo = sys.argv[1] if len(sys.argv) > 1 else "guion"
    CAPTURAS.mkdir(exist_ok=True)
    with sync_playwright() as p:
        navegador = p.chromium.launch()
        try:
            (modo_real if modo == "real" else modo_guion)(navegador)
        finally:
            navegador.close()
    print(f"Fallos: {len(fallos)}")
    sys.exit(1 if fallos else 0)
