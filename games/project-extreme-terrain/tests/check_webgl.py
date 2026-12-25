from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1280,"height":720})
    pg.set_content("<canvas id='c'></canvas><script>const gl=document.getElementById('c').getContext('webgl2');document.title=gl?gl.getParameter(gl.VERSION):'no-webgl';</script>")
    print(pg.title())
    b.close()
