"""Start the web app locally. No pip packages required."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
import webbrowser
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent


class AppHandler(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(404, 'Not found')
        return None

    def public_path(self):
        path = unquote(urlsplit(self.path).path)
        if path in ('/', '/index.html', '/manifest.webmanifest', '/sw.js'):
            return True
        target = (ROOT / path.lstrip('/')).resolve()
        assets = (ROOT / 'assets').resolve()
        return target.is_relative_to(assets) and target.is_file() and target.suffix in ('.js', '.css', '.svg', '.png')

    def do_GET(self):
        if not self.public_path():
            self.send_error(404, 'Not found')
            return
        super().do_GET()

    def do_HEAD(self):
        if not self.public_path():
            self.send_error(404, 'Not found')
            return
        super().do_HEAD()

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description='Расписание школы — локальный веб-сервер')
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('Порт должен быть от 1 до 65535.')
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), partial(AppHandler, directory=str(ROOT)))
    except OSError as error:
        print('Не удалось запустить приложение:', error)
        print('Если порт занят, используйте: python start_web.py --port 8001')
        return 1
    url = f'http://127.0.0.1:{args.port}/'
    print('Расписание школы: ' + url, flush=True)
    print('Оставьте это окно открытым. Для остановки нажмите Ctrl+C.', flush=True)
    if not args.no_browser:
        threading.Timer(.3, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
