"""Reproduce lo que vio Ángel: varias peticiones seguidas en el chat y la sincronización entre los dos sitios (IA real)."""
import json
import os
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

SOCIO, GYM = "http://localhost:8101/", "http://127.0.0.1:8102/"
PREGUNTAS = sys.argv[1:] or [
    "¿Qué clases hay mañana en el gimnasio y cuántos lugares quedan?",
    "Apártame un lugar en la clase de yoga de mañana",
    "¿Qué voy a cenar hoy?",
    "Cambia mi cena por pescado con verduras",
    "¿Qué ejercicios me tocan hoy?",
]


def libres(pag, selector):
    return pag.evaluate("s => [...document.querySelectorAll(s)].map(e => e.innerText.replace(/\\s+/g, ' ').trim()).filter(t => /Yoga|Fuerza/.test(t)).slice(0, 3)", selector)


with sync_playwright() as p:
    nav = p.chromium.launch()
    ctx = nav.new_context(viewport={"width": 1280, "height": 900})
    errores = []
    capturas = []
    def anota(ruta):
        capturas.append(json.loads(ruta.request.post_data)); (Path(__file__).resolve().parent.parent / "capturas" / "peticiones.json").write_text(json.dumps(capturas, ensure_ascii=False), encoding="utf-8")
        ruta.continue_()
    ctx.route("**/ia/v1/chat/completions", anota)
    ctx.on("page", lambda pg: pg.on("pageerror", lambda e: errores.append(f"{pg.url}: {e}")))
    gym = ctx.new_page(); gym.goto(GYM); gym.wait_for_timeout(1500)
    # Opcional: niveles del panel del dueño, p. ej. GYM_AUTONOMIA='{"apartar_clase":"rojo"}'
    if os.environ.get("GYM_AUTONOMIA"):
        gym.evaluate("n => localStorage.setItem('gimnasio-demo.autonomia', n)", os.environ["GYM_AUTONOMIA"]); gym.reload(); gym.wait_for_timeout(800)
    pag = ctx.new_page(); pag.on("console", lambda m: m.type == "error" and errores.append(m.text[:200]))
    pag.goto(SOCIO); pag.wait_for_selector("#assistant-status:has-text('listo')", timeout=30000)
    for q in PREGUNTAS:
        antes = pag.locator("#ns-msgs > *").count()
        t = time.time()
        pag.fill("#agent-app input.ns-input", q); pag.press("#agent-app input.ns-input", "Enter")
        pag.wait_for_timeout(800)
        while time.time() - t < 150:
            si = pag.locator(".permiso button.si:visible")
            if si.count():
                si.last.click(); print("   (permiso dado)")
            abrir = pag.locator("#assistant button:visible", has_text="Abrir Gimnasio")
            if abrir.count():
                print("   (pulsado «Abrir Gimnasio Demo»)"); abrir.last.click(); pag.wait_for_timeout(1500)
            for v in ctx.pages:
                if v not in (gym, pag) and not v.is_closed():
                    b = v.get_by_role("button", name=re.compile(r"^(Apartar|Confirmar|Dejar|Sí, cancelar)"))
                    if b.count():
                        print("   (ventana del gym:", v.locator("body").inner_text()[:160].replace("\n", " "), ")")
                        b.first.click()
            dlg = pag.locator("dialog[open] button:visible")
            if dlg.count():
                print("   (diálogo:", pag.locator("dialog[open]").first.inner_text()[:160].replace("\n", " "), ")")
                dlg.last.click()
            if pag.locator(".ns-inputbar[data-turn-active='false']").count():
                break
            pag.wait_for_timeout(700)
        nuevos = pag.locator("#ns-msgs > *").all_inner_texts()[antes:]
        print(f"\nP: {q}  [{time.time() - t:.0f} s]")
        for n in nuevos[1:]:
            print("   >", " ".join(n.split())[:420])
    print("\n== sincronización tras la conversación")
    pag.select_option("#clases-dia", index=0) if pag.locator("#clases-dia").count() else None
    pag.locator("button", has_text="Consultar al gimnasio").click(); pag.wait_for_timeout(2500)
    print("socio ve:", libres(pag, "#clases-gym li, .clases li, section li"))
    print("gym ve:  ", libres(gym, "li"))
    print("mis clases (socio):", pag.locator("#mis-clases").inner_text().replace("\n", " | "))
    print("== sincronización al revés: aparto Fuerza en la página del GYM y consulto desde el socio")
    gym.reload(); gym.wait_for_timeout(800)
    b = gym.locator('button[data-id="2026-11-30_1800"]')
    if b.count() and b.is_enabled():
        b.click(); gym.locator("dialog.confirmacion button", has_text="Apartar mi lugar").click(); gym.wait_for_timeout(600)
    print("gym:  ", [t for t in libres(gym, "li") if t.startswith("18:00")][:1])
    pag.bring_to_front(); pag.locator("button", has_text="Consultar al gimnasio").click(); pag.wait_for_timeout(8000)
    print("socio:", [t for t in libres(pag, "section li") if t.startswith("18:00")][:1])
    print("errores:", errores[:6])
    nav.close()
